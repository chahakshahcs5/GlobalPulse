import {
  buildGreatCircleArc,
  computeGeoCentroid,
  getNaturalEarthCountriesGeoJson,
  getNaturalEarthLandGeoJson,
  normalizeFeatureCollection,
  type GeoAnnotation,
  type GeoCameraOptions,
  type GeoFeatureCollection,
  type GeoLayer,
  type GeoSceneDefinition,
  type GeoVisualization,
} from '@ai-news/media';

export interface ThreeGlobeGeoAdapterOptions {
  canvas: HTMLCanvasElement;
  theme?: 'dark' | 'light';
  /** Rendering mode: spherical 3D Earth globe or rayshader-style terrain cutaway diorama block. */
  mode?: 'globe' | 'diorama';
  /** Vertical relief exaggeration factor when `mode === 'diorama'`. */
  terrainExaggeration?: number;
  camera?: GeoCameraOptions;
  height?: number;
  autoRotate?: boolean;
  /** Render demand-driven static frames without a continuous 60fps animation loop (used for PNG/PDF exports). */
  staticFrame?: boolean;
  onReady?: () => void;
  onError?: (reason: string) => void;
}

const GLOBE_RADIUS = 2.0;

/**
 * Convert geographic `[longitude, latitude]` in degrees into 3D spherical coordinates
 * aligned directly with Three.js SphereGeometry UV orientation.
 */
export function lngLatToCartesian(
  lng: number,
  lat: number,
  radius = GLOBE_RADIUS
): [number, number, number] {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return [x, y, z];
}

function drawRingOnEquirectCanvas(
  ctx: CanvasRenderingContext2D,
  ring: [number, number][],
  width: number,
  height: number
): void {
  if (ring.length < 2) return;
  for (let i = 0; i < ring.length; i += 1) {
    const [lng, lat] = ring[i];
    const x = ((lng + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      const prevLng = ring[i - 1][0];
      // Avoid horizontal wrap-around streaks at the +-180 antimeridian
      if (Math.abs(lng - prevLng) > 180) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
  }
}

const DIORAMA_WIDTH = 4.4;
const DIORAMA_DEPTH = 3.2;
const DIORAMA_BASE_Y = -0.46;

function normalizeLng(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

function sampleLandMask(
  lng: number,
  lat: number,
  bumpPixels: Uint8ClampedArray,
  texW: number,
  texH: number
): number {
  const nl = normalizeLng(lng);
  const cl = Math.max(-89, Math.min(89, lat));
  const px = Math.max(0, Math.min(texW - 1, Math.floor(((nl + 180) / 360) * texW)));
  const py = Math.max(0, Math.min(texH - 1, Math.floor(((90 - cl) / 180) * texH)));
  let total = 0;
  let hits = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const sx = Math.max(0, Math.min(texW - 1, px + dx));
      const sy = Math.max(0, Math.min(texH - 1, py + dy));
      total += bumpPixels[(sy * texW + sx) * 4] > 72 ? 1 : 0;
      hits += 1;
    }
  }
  return hits > 0 ? total / hits : 0;
}

function computeTerrainReliefY(
  lng: number,
  lat: number,
  bumpPixels: Uint8ClampedArray,
  texW: number,
  texH: number,
  exaggeration: number
): { y: number; landFactor: number } {
  const landFactor = sampleLandMask(lng, lat, bumpPixels, texW, texH);
  if (landFactor <= 0.08) {
    return { y: -0.02, landFactor: 0 };
  }
  const ex = Math.max(0.4, Math.min(5, exaggeration));
  // Deterministic tectonic/orogenic multi-octave terrain synthesis + major mountain range uplift
  const f1 = Math.sin(lng * 0.19) * Math.cos(lat * 0.24);
  const f2 = Math.sin(lng * 0.53 + 1.1) * Math.sin(lat * 0.61 - 0.4) * 0.48;
  const f3 = Math.cos(lng * 1.15 - lat * 0.9) * 0.22;
  const ridge = Math.abs(f1 + f2 + f3);

  // Uplift belts: Himalaya/Tibet, Andes, Rockies, Alps/Zagros
  const himalaya = Math.exp(-(((lng - 86) / 16) ** 2 + ((lat - 32) / 6.5) ** 2)) * 1.15;
  const andes = Math.exp(-(((lng + 69) / 6) ** 2 + ((lat + 16) / 22) ** 2)) * 0.85;
  const rockies = Math.exp(-(((lng + 112) / 10) ** 2 + ((lat - 44) / 12) ** 2)) * 0.65;
  const alps = Math.exp(-(((lng - 12) / 10) ** 2 + ((lat - 46) / 4.5) ** 2)) * 0.55;

  const normalized = Math.min(1, 0.18 + ridge * 0.48 + himalaya + andes + rockies + alps);
  const y = 0.03 + landFactor * normalized * 0.42 * ex;
  return { y, landFactor };
}

function hypsometricColor(
  y: number,
  landFactor: number,
  isDark: boolean
): [number, number, number] {
  if (landFactor <= 0.08) {
    return isDark ? [0.06, 0.17, 0.34] : [0.16, 0.45, 0.68];
  }
  const t = Math.max(0, Math.min(1, y / 0.75));
  if (t < 0.24) {
    // Lowland / alluvial plains
    return isDark ? [0.14, 0.39, 0.31] : [0.29, 0.56, 0.39];
  }
  if (t < 0.55) {
    // Warm plateau & foothills
    return isDark ? [0.46, 0.44, 0.27] : [0.76, 0.66, 0.42];
  }
  if (t < 0.82) {
    // High highland ridge
    return isDark ? [0.64, 0.45, 0.32] : [0.68, 0.47, 0.34];
  }
  // Alpine summit snow cap
  return isDark ? [0.85, 0.9, 0.96] : [0.95, 0.97, 0.99];
}

const cachedPlanetCanvases = new Map<
  'dark' | 'light',
  {
    albedoCanvas: HTMLCanvasElement;
    bumpCanvas: HTMLCanvasElement;
    specularCanvas: HTMLCanvasElement;
    bumpPixels: Uint8ClampedArray;
    texW: number;
    texH: number;
  }
>();

function buildEarthPlanetTextures(
  THREE: typeof import('three'),
  isDark: boolean
): {
  albedoTexture: import('three').CanvasTexture;
  bumpTexture: import('three').CanvasTexture;
  specularTexture: import('three').CanvasTexture;
  bumpPixels: Uint8ClampedArray;
  texW: number;
  texH: number;
} {
  const modeKey = isDark ? 'dark' : 'light';
  let canvases = cachedPlanetCanvases.get(modeKey);

  if (!canvases) {
    const texW = 1024;
    const texH = 512;

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = texW;
    albedoCanvas.height = texH;
    const ctx = albedoCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = texW;
    bumpCanvas.height = texH;
    const bCtx = bumpCanvas.getContext('2d')!;

    const specCanvas = document.createElement('canvas');
    specCanvas.width = texW;
    specCanvas.height = texH;
    const sCtx = specCanvas.getContext('2d')!;

    // Bathymetric ocean base
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, texH);
    if (isDark) {
      oceanGrad.addColorStop(0, '#07172e');
      oceanGrad.addColorStop(0.25, '#071d3d');
      oceanGrad.addColorStop(0.5, '#0a254d');
      oceanGrad.addColorStop(0.75, '#071d3d');
      oceanGrad.addColorStop(1, '#0c1f3a');
    } else {
      oceanGrad.addColorStop(0, '#93c5fd');
      oceanGrad.addColorStop(0.2, '#0284c7');
      oceanGrad.addColorStop(0.5, '#0369a1');
      oceanGrad.addColorStop(0.8, '#0284c7');
      oceanGrad.addColorStop(1, '#bae6fd');
    }
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, texW, texH);

    // Specular & Bump baselines (water reflective / zero land height)
    sCtx.fillStyle = '#607d9b';
    sCtx.fillRect(0, 0, texW, texH);
    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, 0, texW, texH);

    // Rasterize real Natural Earth continents with latitude biome tinting
    const landFc: GeoFeatureCollection = getNaturalEarthLandGeoJson();
    const countriesFc: GeoFeatureCollection = getNaturalEarthCountriesGeoJson();

    const traceCollection = (targetCtx: CanvasRenderingContext2D, fc: GeoFeatureCollection) => {
      targetCtx.beginPath();
      for (const feat of fc.features) {
        const geom = feat.geometry;
        if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
          for (const ring of geom.coordinates as [number, number][][]) {
            drawRingOnEquirectCanvas(targetCtx, ring, texW, texH);
          }
        } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
          for (const poly of geom.coordinates as [number, number][][][]) {
            for (const ring of poly) {
              drawRingOnEquirectCanvas(targetCtx, ring, texW, texH);
            }
          }
        }
      }
    };

    // Biome gradient across latitude (ice poles, temperate greens, desert subtropics, rainforest tropics)
    const biomeGrad = ctx.createLinearGradient(0, 0, 0, texH);
    if (isDark) {
      biomeGrad.addColorStop(0, '#475569');
      biomeGrad.addColorStop(0.14, '#1b312d');
      biomeGrad.addColorStop(0.32, '#28362a');
      biomeGrad.addColorStop(0.45, '#193b2e');
      biomeGrad.addColorStop(0.55, '#193b2e');
      biomeGrad.addColorStop(0.68, '#28362a');
      biomeGrad.addColorStop(0.86, '#263834');
      biomeGrad.addColorStop(1, '#94a3b8');
    } else {
      biomeGrad.addColorStop(0, '#f1f5f9');
      biomeGrad.addColorStop(0.15, '#4d7c5b');
      biomeGrad.addColorStop(0.33, '#a89f78');
      biomeGrad.addColorStop(0.48, '#2e6f40');
      biomeGrad.addColorStop(0.55, '#3b7a4b');
      biomeGrad.addColorStop(0.7, '#a89f78');
      biomeGrad.addColorStop(0.88, '#6b8e78');
      biomeGrad.addColorStop(1, '#f8fafc');
    }

    traceCollection(ctx, landFc);
    ctx.fillStyle = biomeGrad;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.5)' : 'rgba(15, 23, 42, 0.45)';
    ctx.stroke();

    // Sovereign borders across continents
    traceCollection(ctx, countriesFc);
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(30, 41, 59, 0.28)';
    ctx.stroke();

    // Subtle terrain relief bump + matte specular cutout on land
    traceCollection(bCtx, landFc);
    bCtx.fillStyle = '#9e9e9e';
    bCtx.fill();
    bCtx.lineWidth = 2.5;
    bCtx.strokeStyle = '#606060';
    bCtx.stroke();

    traceCollection(sCtx, landFc);
    sCtx.fillStyle = '#0e0e0e';
    sCtx.fill();

    const bumpPixels = bCtx.getImageData(0, 0, texW, texH).data;
    canvases = { albedoCanvas, bumpCanvas, specularCanvas: specCanvas, bumpPixels, texW, texH };
    cachedPlanetCanvases.set(modeKey, canvases);
  }

  const albedoTexture = new THREE.CanvasTexture(canvases.albedoCanvas);
  albedoTexture.colorSpace = THREE.SRGBColorSpace;
  albedoTexture.anisotropy = 4;

  const bumpTexture = new THREE.CanvasTexture(canvases.bumpCanvas);
  const specularTexture = new THREE.CanvasTexture(canvases.specularCanvas);

  return {
    albedoTexture,
    bumpTexture,
    specularTexture,
    bumpPixels: canvases.bumpPixels,
    texW: canvases.texW,
    texH: canvases.texH,
  };
}

interface ArcTraveler {
  curve: import('three').CatmullRomCurve3;
  mesh: import('three').Mesh;
  speed: number;
  offset: number;
}

export class ThreeGlobeGeoAdapter implements GeoVisualization {
  private destroyed = false;
  private rafId: number | null = null;
  private cleanupFn: (() => void) | null = null;
  private rendererRef: import('three').WebGLRenderer | null = null;
  private sceneRef: import('three').Scene | null = null;
  private cameraRef: import('three').PerspectiveCamera | null = null;
  private targetCameraPos: [number, number, number] | null = null;
  private layersGroup: import('three').Group | null = null;
  private highlightGroup: import('three').Group | null = null;
  private dioramaGroup: import('three').Group | null = null;
  private globeVisuals: import('three').Object3D[] = [];
  private arcTravelers: ArcTraveler[] = [];
  private layersMap = new Map<string, GeoLayer>();
  private routesList: Array<{ id: string; coordinates: [number, number][]; color?: string }> = [];
  private markersList: Array<{ coordinates: [number, number]; color?: string; severity?: string }> =
    [];
  private annotationsList: GeoAnnotation[] = [];
  private highlightRegionData: GeoSceneDefinition['highlightRegion'] | undefined;
  private currentMode: 'globe' | 'diorama';
  private focusCamera: GeoCameraOptions;
  private terrainExaggeration: number;
  private planetBumpPixels: Uint8ClampedArray | null = null;
  private planetTexW = 1024;
  private planetTexH = 512;
  private autoRotate: boolean;
  private timePhase = 0;
  private readyPromise: Promise<void>;

  constructor(private readonly options: ThreeGlobeGeoAdapterOptions) {
    this.currentMode = options.mode === 'diorama' ? 'diorama' : 'globe';
    this.focusCamera = options.camera ?? { longitude: 65, latitude: 20, zoom: 2.2 };
    this.terrainExaggeration = options.terrainExaggeration ?? 1.4;
    this.autoRotate = Boolean(options.autoRotate);
    this.readyPromise = this.initialize();
  }

  private async initialize(): Promise<void> {
    const { canvas, theme = 'dark', height = 460 } = this.options;
    let THREE: typeof import('three');
    let OrbitControls: typeof import('three/examples/jsm/controls/OrbitControls.js').OrbitControls;

    try {
      THREE = await import('three');
      const controlsMod = await import('three/examples/jsm/controls/OrbitControls.js');
      OrbitControls = controlsMod.OrbitControls;
    } catch {
      this.options.onError?.('Three.js WebGL modules could not be loaded.');
      return;
    }
    if (this.destroyed) return;

    let renderer: import('three').WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      this.options.onError?.('WebGL context could not be created for 3D Globe.');
      return;
    }

    this.rendererRef = renderer;
    const isDark = theme !== 'light';
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(canvas.clientWidth || 800, height, false);
    renderer.setClearColor(isDark ? 0x040711 : 0xeff6ff, 1);

    const scene = new THREE.Scene();
    this.sceneRef = scene;
    const aspect = (canvas.clientWidth || 800) / Math.max(1, height);
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 100);
    this.cameraRef = camera;

    const initCam = this.options.camera ?? { longitude: 65, latitude: 20, zoom: 2.2 };
    const [cx, cy, cz] = this.computeCameraPosition(initCam);
    camera.position.set(cx, cy, cz);
    camera.lookAt(0, 0, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 12;

    // Multi-point planetary illumination
    scene.add(new THREE.AmbientLight(0xdbeafe, isDark ? 0.85 : 1.05));
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.55);
    sunLight.position.set(7, 5, 6);
    scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-6, -3, -5);
    scene.add(rimLight);

    // High-resolution shaded Natural Earth planet textures + bump mask
    const { albedoTexture, bumpTexture, specularTexture, bumpPixels, texW, texH } =
      buildEarthPlanetTextures(THREE, isDark);
    this.planetBumpPixels = bumpPixels;
    this.planetTexW = texW;
    this.planetTexH = texH;

    const showGlobe = this.currentMode !== 'diorama';

    const sphereGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
    const sphereMat = new THREE.MeshPhongMaterial({
      map: albedoTexture,
      bumpMap: bumpTexture,
      bumpScale: 0.04,
      specularMap: specularTexture,
      specular: new THREE.Color(isDark ? 0x3b82f6 : 0xe0f2fe),
      shininess: 24,
    });
    const globeMesh = new THREE.Mesh(sphereGeo, sphereMat);
    globeMesh.visible = showGlobe;
    scene.add(globeMesh);

    // Faint Graticule Shell
    const gridGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 0.005, 24, 14);
    const wire = new THREE.WireframeGeometry(gridGeo);
    const wireLines = new THREE.LineSegments(
      wire,
      new THREE.LineBasicMaterial({
        color: isDark ? 0x38bdf8 : 0x2563eb,
        transparent: true,
        opacity: isDark ? 0.08 : 0.1,
      })
    );
    wireLines.visible = showGlobe;
    scene.add(wireLines);

    // Outer Atmospheric Fresnel Limb Glow
    const haloGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 0.14, 40, 40);
    const haloMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x38bdf8 : 0x60a5fa,
      transparent: true,
      opacity: isDark ? 0.13 : 0.1,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.visible = showGlobe;
    scene.add(haloMesh);

    this.globeVisuals = [globeMesh, wireLines, haloMesh];

    // Starfield backdrop in dark orbital view
    let starsGeo: import('three').BufferGeometry | null = null;
    let starsMat: import('three').PointsMaterial | null = null;
    if (isDark) {
      const starPositions = new Float32Array(700 * 3);
      for (let i = 0; i < 700; i += 1) {
        const theta = ((i * 137.508) % 360) * (Math.PI / 180);
        const phi = Math.acos(1 - (2 * (i + 0.5)) / 700);
        const r = 16 + (i % 7) * 1.4;
        starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        starPositions[i * 3 + 1] = r * Math.cos(phi);
        starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      }
      starsGeo = new THREE.BufferGeometry();
      starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      starsMat = new THREE.PointsMaterial({
        color: 0x93c5fd,
        size: 0.09,
        transparent: true,
        opacity: 0.65,
      });
      const starsPoints = new THREE.Points(starsGeo, starsMat);
      starsPoints.visible = showGlobe;
      scene.add(starsPoints);
      this.globeVisuals.push(starsPoints);
    }

    const dioramaGroup = new THREE.Group();
    dioramaGroup.visible = !showGlobe;
    this.dioramaGroup = dioramaGroup;
    scene.add(dioramaGroup);
    if (!showGlobe) {
      this.rebuildDioramaSlab(THREE);
    }

    const layersGroup = new THREE.Group();
    const highlightGroup = new THREE.Group();
    this.layersGroup = layersGroup;
    this.highlightGroup = highlightGroup;
    scene.add(layersGroup);
    scene.add(highlightGroup);

    this.rebuildDataMeshes(THREE);

    const onResize = () => {
      if (this.destroyed) return;
      const w = canvas.clientWidth || 800;
      camera.aspect = w / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.setSize(w, height, false);
    };
    window.addEventListener('resize', onResize);

    const renderOnce = () => {
      if (this.destroyed || !this.rendererRef || !this.sceneRef || !this.cameraRef) return;
      controls.update();
      this.rendererRef.render(this.sceneRef, this.cameraRef);
    };

    if (this.options.staticFrame) {
      renderOnce();
    } else {
      const animate = () => {
        if (this.destroyed) return;
        this.rafId = requestAnimationFrame(animate);
        this.timePhase += 0.008;

        if (this.targetCameraPos) {
          const target = new THREE.Vector3(...this.targetCameraPos);
          camera.position.lerp(target, 0.09);
          if (camera.position.distanceTo(target) < 0.02) {
            this.targetCameraPos = null;
          }
        } else if (this.autoRotate) {
          camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.0018);
        }

        for (const traveler of this.arcTravelers) {
          const u = (this.timePhase * traveler.speed + traveler.offset) % 1;
          traveler.curve.getPointAt(u, traveler.mesh.position);
        }

        controls.update();
        renderer.render(scene, camera);
      };
      animate();
    }

    this.cleanupFn = () => {
      window.removeEventListener('resize', onResize);
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      controls.dispose();
      renderer.dispose();
      albedoTexture.dispose();
      bumpTexture.dispose();
      specularTexture.dispose();
      sphereGeo.dispose();
      sphereMat.dispose();
      gridGeo.dispose();
      wire.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      starsGeo?.dispose();
      starsMat?.dispose();
    };

    this.options.onReady?.();
  }

  async loadData(data: unknown): Promise<void> {
    await this.readyPromise;
    if (this.destroyed || !data || typeof data !== 'object') return;
    const payload = data as {
      layers?: GeoLayer[];
      routes?: Array<{ id: string; coordinates: [number, number][]; color?: string }>;
      markers?: Array<{ coordinates: [number, number]; color?: string; severity?: string }>;
      annotations?: GeoAnnotation[];
      highlightRegion?: GeoSceneDefinition['highlightRegion'];
    };
    if (Array.isArray(payload.layers)) {
      this.layersMap.clear();
      for (const layer of payload.layers) {
        this.layersMap.set(layer.id, layer);
      }
    }
    if (Array.isArray(payload.routes)) this.routesList = payload.routes;
    if (Array.isArray(payload.markers)) this.markersList = payload.markers;
    if (Array.isArray(payload.annotations)) this.annotationsList = payload.annotations;
    if (payload.highlightRegion !== undefined) this.highlightRegionData = payload.highlightRegion;

    const THREE = await import('three');
    if (!this.destroyed) {
      this.rebuildDataMeshes(THREE);
      if (this.options.staticFrame && this.rendererRef && this.sceneRef && this.cameraRef) {
        this.rendererRef.render(this.sceneRef, this.cameraRef);
      }
    }
  }

  setCamera(options: GeoCameraOptions): void {
    this.targetCameraPos = null;
    const prevFocus = this.focusCamera;
    this.focusCamera = options;
    if (!this.cameraRef) return;
    if (
      this.currentMode === 'diorama' &&
      (Math.abs(prevFocus.longitude - options.longitude) > 0.25 ||
        Math.abs(prevFocus.latitude - options.latitude) > 0.25 ||
        Math.abs((prevFocus.zoom ?? 4) - (options.zoom ?? 4)) > 0.4)
    ) {
      void import('three').then((THREE) => {
        if (!this.destroyed) {
          this.rebuildDioramaSlab(THREE);
          this.rebuildDataMeshes(THREE);
        }
      });
    }
    const pos = this.computeCameraPosition(options);
    this.cameraRef.position.set(pos[0], pos[1], pos[2]);
    this.cameraRef.lookAt(0, this.currentMode === 'diorama' ? 0.05 : 0, 0);
  }

  flyTo(options: GeoCameraOptions): void {
    const prevFocus = this.focusCamera;
    this.focusCamera = options;
    if (
      this.currentMode === 'diorama' &&
      (Math.abs(prevFocus.longitude - options.longitude) > 0.25 ||
        Math.abs(prevFocus.latitude - options.latitude) > 0.25 ||
        Math.abs((prevFocus.zoom ?? 4) - (options.zoom ?? 4)) > 0.4)
    ) {
      void import('three').then((THREE) => {
        if (!this.destroyed) {
          this.rebuildDioramaSlab(THREE);
          this.rebuildDataMeshes(THREE);
        }
      });
    }
    this.targetCameraPos = this.computeCameraPosition(options);
  }

  setMode(mode: 'globe' | 'diorama', exaggeration?: number): void {
    this.currentMode = mode;
    if (typeof exaggeration === 'number') {
      this.terrainExaggeration = exaggeration;
    }
    const showGlobe = mode !== 'diorama';
    for (const obj of this.globeVisuals) {
      obj.visible = showGlobe;
    }
    if (this.dioramaGroup) {
      this.dioramaGroup.visible = !showGlobe;
    }
    void import('three').then((THREE) => {
      if (this.destroyed) return;
      if (!showGlobe) this.rebuildDioramaSlab(THREE);
      this.rebuildDataMeshes(THREE);
      if (this.cameraRef) {
        const pos = this.computeCameraPosition(this.focusCamera);
        this.cameraRef.position.set(pos[0], pos[1], pos[2]);
        this.cameraRef.lookAt(0, showGlobe ? 0 : 0.05, 0);
      }
      if (this.options.staticFrame && this.rendererRef && this.sceneRef && this.cameraRef) {
        this.rendererRef.render(this.sceneRef, this.cameraRef);
      }
    });
  }

  addLayer(layer: GeoLayer): void {
    this.layersMap.set(layer.id, layer);
    void import('three').then((THREE) => {
      if (!this.destroyed) this.rebuildDataMeshes(THREE);
    });
  }

  removeLayer(id: string): void {
    this.layersMap.delete(id);
    void import('three').then((THREE) => {
      if (!this.destroyed) this.rebuildDataMeshes(THREE);
    });
  }

  setLayerVisibility(id: string, visible: boolean): void {
    const layer = this.layersMap.get(id);
    if (!layer) return;
    layer.visible = visible;
    void import('three').then((THREE) => {
      if (!this.destroyed) this.rebuildDataMeshes(THREE);
    });
  }

  setHighlightRegion(region?: GeoSceneDefinition['highlightRegion']): void {
    this.highlightRegionData = region;
    void import('three').then((THREE) => {
      if (!this.destroyed) {
        this.rebuildDataMeshes(THREE);
        if (this.options.staticFrame && this.rendererRef && this.sceneRef && this.cameraRef) {
          this.rendererRef.render(this.sceneRef, this.cameraRef);
        }
      }
    });
  }

  setTime(time: Date | number): void {
    this.timePhase = typeof time === 'number' ? time : time.getTime() * 0.001;
  }

  setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
  }

  async exportImage(): Promise<Blob> {
    if (!this.rendererRef) {
      throw new Error('Three.js WebGLRenderer is not ready');
    }
    const canvas = this.rendererRef.domElement;
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to capture PNG from Three.js canvas'));
      }, 'image/png');
    });
  }

  async exportGlb(): Promise<Blob> {
    await this.readyPromise;
    if (!this.sceneRef) {
      throw new Error('Three.js scene is not ready for GLB export');
    }
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();
    const glbBuffer = await exporter.parseAsync(this.sceneRef, {
      binary: true,
      onlyVisible: true,
    });
    if (glbBuffer instanceof ArrayBuffer) {
      return new Blob([glbBuffer], { type: 'model/gltf-binary' });
    }
    return new Blob([JSON.stringify(glbBuffer)], { type: 'model/gltf+json' });
  }

  destroy(): void {
    this.destroyed = true;
    this.arcTravelers = [];
    this.globeVisuals = [];
    this.cleanupFn?.();
    this.cleanupFn = null;
    this.rendererRef = null;
    this.sceneRef = null;
    this.cameraRef = null;
    this.layersGroup = null;
    this.highlightGroup = null;
    this.dioramaGroup = null;
  }

  private getDioramaSpan(): {
    centerLng: number;
    centerLat: number;
    lngSpan: number;
    latSpan: number;
  } {
    const zoom = this.focusCamera.zoom ?? 4.5;
    const lngSpan = Math.max(4, Math.min(140, 140 / Math.pow(2, Math.max(0, zoom - 1.5) * 0.65)));
    const latSpan = Math.min(90, lngSpan * (DIORAMA_DEPTH / DIORAMA_WIDTH));
    return {
      centerLng: this.focusCamera.longitude ?? 78,
      centerLat: this.focusCamera.latitude ?? 22,
      lngSpan,
      latSpan,
    };
  }

  private dioramaToWorld(lng: number, lat: number, heightOffset = 0): [number, number, number] {
    const { centerLng, centerLat, lngSpan, latSpan } = this.getDioramaSpan();
    const x = (normalizeLng(lng - centerLng) / (lngSpan / 2)) * (DIORAMA_WIDTH / 2);
    const z = -((lat - centerLat) / (latSpan / 2)) * (DIORAMA_DEPTH / 2);
    const surf = this.planetBumpPixels
      ? computeTerrainReliefY(
          lng,
          lat,
          this.planetBumpPixels,
          this.planetTexW,
          this.planetTexH,
          this.terrainExaggeration
        ).y
      : 0.04;
    return [x, surf + heightOffset, z];
  }

  private rebuildDioramaSlab(THREE: typeof import('three')): void {
    if (!this.dioramaGroup || !this.planetBumpPixels) return;
    this.clearGroup(this.dioramaGroup);

    const { centerLng, centerLat, lngSpan, latSpan } = this.getDioramaSpan();
    const isDark = this.options.theme !== 'light';
    const segX = 64;
    const segZ = 48;

    const topGeo = new THREE.PlaneGeometry(DIORAMA_WIDTH, DIORAMA_DEPTH, segX, segZ);
    topGeo.rotateX(-Math.PI / 2);
    const pos = topGeo.attributes.position as import('three').BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const lng = centerLng + (vx / (DIORAMA_WIDTH / 2)) * (lngSpan / 2);
      const lat = centerLat - (vz / (DIORAMA_DEPTH / 2)) * (latSpan / 2);
      const { y, landFactor } = computeTerrainReliefY(
        lng,
        lat,
        this.planetBumpPixels,
        this.planetTexW,
        this.planetTexH,
        this.terrainExaggeration
      );
      pos.setY(i, y);
      const [r, g, b] = hypsometricColor(y, landFactor, isDark);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    topGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    topGeo.computeVertexNormals();

    const topMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.08,
    });
    this.dioramaGroup.add(new THREE.Mesh(topGeo, topMat));

    // Helper to build each geological cutaway side skirt matching top edge heights
    const buildSkirt = (pointsTop: Array<[number, number, number]>) => {
      const count = pointsTop.length;
      const verts: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i < count; i += 1) {
        const [x, y, z] = pointsTop[i];
        verts.push(x, y, z, x, DIORAMA_BASE_Y, z);
        if (i < count - 1) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
        }
      }
      const skirtGeo = new THREE.BufferGeometry();
      skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      skirtGeo.setIndex(indices);
      skirtGeo.computeVertexNormals();
      const skirtMat = new THREE.MeshStandardMaterial({
        color: isDark ? 0x1e293b : 0x475569,
        roughness: 0.9,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      this.dioramaGroup!.add(new THREE.Mesh(skirtGeo, skirtMat));
    };

    const cols = segX + 1;
    const rows = segZ + 1;
    const getPt = (col: number, row: number): [number, number, number] => {
      const idx = row * cols + col;
      return [pos.getX(idx), pos.getY(idx), pos.getZ(idx)];
    };

    // North edge (row = 0), South edge (row = segZ), West edge (col = 0), East edge (col = segX)
    const northPts: Array<[number, number, number]> = [];
    const southPts: Array<[number, number, number]> = [];
    for (let c = 0; c < cols; c += 1) {
      northPts.push(getPt(c, 0));
      southPts.push(getPt(c, segZ));
    }
    const westPts: Array<[number, number, number]> = [];
    const eastPts: Array<[number, number, number]> = [];
    for (let r = 0; r < rows; r += 1) {
      westPts.push(getPt(0, r));
      eastPts.push(getPt(segX, r));
    }
    buildSkirt(northPts);
    buildSkirt(southPts);
    buildSkirt(westPts);
    buildSkirt(eastPts);

    // Bedrock bottom plate closing the cutaway block for clean GLB geometry
    const bottomGeo = new THREE.PlaneGeometry(DIORAMA_WIDTH, DIORAMA_DEPTH);
    bottomGeo.rotateX(Math.PI / 2);
    const bottomMesh = new THREE.Mesh(
      bottomGeo,
      new THREE.MeshStandardMaterial({ color: isDark ? 0x090f1d : 0x1e293b, roughness: 0.95 })
    );
    bottomMesh.position.y = DIORAMA_BASE_Y;
    this.dioramaGroup.add(bottomMesh);
  }

  private computeCameraPosition(options: GeoCameraOptions): [number, number, number] {
    if (this.currentMode === 'diorama') {
      const bearingRad = ((options.bearing ?? -34) * Math.PI) / 180;
      const pitchDeg = Math.max(25, Math.min(72, options.pitch ?? 54));
      const pitchRad = ((90 - pitchDeg) * Math.PI) / 180;
      const dist = 5.1;
      const horiz = Math.cos(pitchRad) * dist;
      const heightY = Math.sin(pitchRad) * dist + 0.45;
      return [Math.sin(bearingRad) * horiz, heightY, Math.cos(bearingRad) * horiz];
    }
    const zoom = options.zoom ?? 2.2;
    const distance = Math.max(2.75, Math.min(8.5, 6.2 - zoom * 0.45));
    return lngLatToCartesian(options.longitude, options.latitude, distance);
  }

  private rebuildDataMeshes(THREE: typeof import('three')): void {
    if (!this.layersGroup || !this.highlightGroup) return;
    this.clearGroup(this.layersGroup);
    this.clearGroup(this.highlightGroup);
    this.arcTravelers = [];

    for (const layer of this.layersMap.values()) {
      if (layer.visible === false) continue;

      if (layer.type === 'arc' && Array.isArray(layer.arcs)) {
        layer.arcs.forEach((arc, idx) => {
          this.add3DArc(
            THREE,
            this.layersGroup!,
            arc.from,
            arc.to,
            arc.color ?? layer.color ?? '#38bdf8',
            idx * 0.27
          );
        });
      }

      if (layer.geojson) {
        const fc = normalizeFeatureCollection(layer.geojson);
        for (const feat of fc.features) {
          if (
            layer.type === 'fill-extrusion' ||
            layer.type === 'circle' ||
            layer.type === 'weather'
          ) {
            const center = computeGeoCentroid({ type: 'FeatureCollection', features: [feat] }) ?? [
              0, 0,
            ];
            const val = Number(feat.properties?.[layer.property ?? ''] ?? 100);
            const barLen = Math.max(0.08, Math.min(0.65, val / 1600));
            this.add3DColumn(
              THREE,
              this.layersGroup,
              center,
              barLen,
              layer.color ?? layer.colorScale?.[layer.colorScale.length - 1] ?? '#38bdf8'
            );
          } else {
            this.addGeoOutline(
              THREE,
              this.layersGroup,
              feat.geometry.coordinates,
              layer.color ?? '#60a5fa'
            );
          }
        }
      }
    }

    for (const route of this.routesList) {
      if (route.coordinates.length < 2) continue;
      for (let i = 0; i < route.coordinates.length - 1; i++) {
        this.add3DArc(
          THREE,
          this.layersGroup,
          route.coordinates[i],
          route.coordinates[i + 1],
          route.color ?? '#f59e0b',
          i * 0.2
        );
      }
    }

    if (this.highlightRegionData?.geojson) {
      const fc = normalizeFeatureCollection(this.highlightRegionData.geojson);
      for (const feat of fc.features) {
        this.addGeoOutline(
          THREE,
          this.highlightGroup,
          feat.geometry.coordinates,
          this.highlightRegionData.strokeColor ?? '#38bdf8'
        );
      }
    }

    for (const marker of this.markersList) {
      const color =
        marker.color ??
        (marker.severity === 'high' || marker.severity === 'critical'
          ? '#ef4444'
          : marker.severity === 'medium'
            ? '#f59e0b'
            : '#38bdf8');
      this.add3DColumn(THREE, this.layersGroup, marker.coordinates, 0.18, color);
    }
    for (const ann of this.annotationsList) {
      this.add3DColumn(THREE, this.layersGroup, ann.coordinates, 0.24, ann.color ?? '#a855f7');
    }
  }

  private add3DArc(
    THREE: typeof import('three'),
    group: import('three').Group,
    from: [number, number],
    to: [number, number],
    colorHex: string,
    phaseOffset = 0
  ): void {
    const samples = buildGreatCircleArc(from, to, 40);
    const points3D =
      this.currentMode === 'diorama'
        ? samples.map(([lng, lat], idx) => {
            const t = idx / Math.max(1, samples.length - 1);
            const elevation = Math.sin(t * Math.PI) * 0.55;
            const [wx, wy, wz] = this.dioramaToWorld(lng, lat, 0.03 + elevation);
            return new THREE.Vector3(
              Math.max(-DIORAMA_WIDTH / 2, Math.min(DIORAMA_WIDTH / 2, wx)),
              wy,
              Math.max(-DIORAMA_DEPTH / 2, Math.min(DIORAMA_DEPTH / 2, wz))
            );
          })
        : samples.map(([lng, lat], idx) => {
            const t = idx / Math.max(1, samples.length - 1);
            const elevation = Math.sin(t * Math.PI) * 0.4;
            return new THREE.Vector3(
              ...lngLatToCartesian(lng, lat, GLOBE_RADIUS + 0.018 + elevation)
            );
          });
    const curve = new THREE.CatmullRomCurve3(points3D);
    const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.014, 6, false);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78 });
    group.add(new THREE.Mesh(tubeGeo, mat));

    // Glowing animated packet moving along great-circle arc
    const pulseMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    curve.getPointAt(phaseOffset % 1, pulseMesh.position);
    group.add(pulseMesh);
    this.arcTravelers.push({ curve, mesh: pulseMesh, speed: 0.22, offset: phaseOffset });
  }

  private add3DColumn(
    THREE: typeof import('three'),
    group: import('three').Group,
    coords: [number, number],
    height: number,
    colorHex: string
  ): void {
    const mat = new THREE.MeshPhongMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.35,
    });
    if (this.currentMode === 'diorama') {
      const [wx, wy, wz] = this.dioramaToWorld(coords[0], coords[1], 0);
      if (Math.abs(wx) > DIORAMA_WIDTH * 0.56 || Math.abs(wz) > DIORAMA_DEPTH * 0.56) return;
      const colHeight = Math.max(0.14, height * 1.45);
      const geo = new THREE.CylinderGeometry(0.035, 0.045, colHeight, 12);
      geo.translate(0, colHeight / 2, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wx, wy, wz);
      group.add(mesh);
      return;
    }
    const geo = new THREE.CylinderGeometry(0.018, 0.028, height, 10);
    geo.translate(0, height / 2, 0);
    const mesh = new THREE.Mesh(geo, mat);
    const pos = new THREE.Vector3(...lngLatToCartesian(coords[0], coords[1], GLOBE_RADIUS));
    mesh.position.copy(pos);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos.clone().normalize());
    group.add(mesh);
  }

  private addGeoOutline(
    THREE: typeof import('three'),
    group: import('three').Group,
    coordinates: unknown,
    colorHex: string
  ): void {
    const rings: [number, number][][] = [];
    if (Array.isArray(coordinates) && coordinates.length > 0 && Array.isArray(coordinates[0])) {
      const first = coordinates[0];
      if (typeof first[0] === 'number') {
        rings.push(coordinates as [number, number][]);
      } else if (Array.isArray(first[0])) {
        rings.push(first as [number, number][]);
      }
    }
    const mat = new THREE.LineBasicMaterial({ color: colorHex });
    for (const ring of rings) {
      if (ring.length < 2) continue;
      const pts =
        this.currentMode === 'diorama'
          ? ring.map(([lng, lat]) => {
              const [wx, wy, wz] = this.dioramaToWorld(lng, lat, 0.025);
              return new THREE.Vector3(
                Math.max(-DIORAMA_WIDTH / 2, Math.min(DIORAMA_WIDTH / 2, wx)),
                wy,
                Math.max(-DIORAMA_DEPTH / 2, Math.min(DIORAMA_DEPTH / 2, wz))
              );
            })
          : ring.map(
              ([lng, lat]) =>
                new THREE.Vector3(...lngLatToCartesian(lng, lat, GLOBE_RADIUS + 0.016))
            );
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }
  }

  private clearGroup(group: import('three').Group): void {
    while (group.children.length > 0) {
      const child = group.children[0] as import('three').Mesh;
      group.remove(child);
      child.geometry?.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  }
}
