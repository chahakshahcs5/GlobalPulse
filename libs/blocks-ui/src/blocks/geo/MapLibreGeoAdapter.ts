import type {
  LayerSpecification,
  Map as MapLibreMap,
  Marker,
  StyleSpecification,
} from 'maplibre-gl';
import type { LayersList } from '@deck.gl/core';
import type { MapboxOverlay } from '@deck.gl/mapbox';
import type { TerraDraw } from 'terra-draw';
import {
  TERRAIN_SOURCE,
  buildNaturalEarthFallbackStyle,
  buildRasterStyle,
  resolveBasemap,
  type GeoAnnotation,
  type GeoCameraOptions,
  type GeoLayer,
  type GeoProjectionMode,
  type GeoSceneDefinition,
  type GeoVisualization,
} from '@ai-news/media';
import { configureMapLibreWorker } from './maplibre-worker';

export type GeoDrawToolMode = 'off' | 'point' | 'linestring' | 'polygon' | 'circle' | 'select';

export interface MapLibreGeoAdapterOptions {
  container: HTMLElement;
  style?: string;
  projection?: GeoProjectionMode;
  flat2d?: boolean;
  camera?: GeoCameraOptions;
  terrainExaggeration?: number;
  buildings3d?: boolean;
  interactive?: boolean;
  showControls?: boolean;
  /** Disable fade transitions and bound network tile wait when capturing headless exports. */
  staticFrame?: boolean;
  onReady?: () => void;
  onFallback?: (reason: string) => void;
  onClickLngLat?: (coords: [number, number]) => void;
  onDrawChange?: (geojson: { type: 'FeatureCollection'; features: unknown[] }) => void;
}

const MANAGED_LAYER_PREFIX = 'geo-layer-';
const HIGHLIGHT_SOURCE_ID = 'geo-highlight-source';
const HIGHLIGHT_FILL_ID = 'geo-highlight-fill';
const HIGHLIGHT_LINE_ID = 'geo-highlight-line';
const BUILDINGS_LAYER_ID = 'geo-3d-buildings';

let pmtilesProtocolRegistered = false;

function hexToRgbaTuple(hex: string | undefined, alpha = 215): [number, number, number, number] {
  if (!hex || !hex.startsWith('#')) return [56, 189, 248, alpha];
  const clean = hex.slice(1);
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b, alpha];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b, alpha];
  }
  return [56, 189, 248, alpha];
}

export class MapLibreGeoAdapter implements GeoVisualization {
  private map: MapLibreMap | null = null;
  private engine: typeof import('maplibre-gl') | null = null;
  private deckOverlay: MapboxOverlay | null = null;
  private terraDraw: TerraDraw | null = null;
  private ready = false;
  private destroyed = false;
  private fallbackStyleApplied = false;
  private pendingLayers = new Map<string, GeoLayer>();
  private managedLayerIds = new Set<string>();
  private markers: Marker[] = [];
  private markersData: Array<{
    coordinates: [number, number];
    title: string;
    description?: string;
    color?: string;
    severity?: string;
  }> = [];
  private annotationsData: GeoAnnotation[] = [];
  private highlightRegionData: GeoSceneDefinition['highlightRegion'] | undefined;
  private pendingCamera: { options: GeoCameraOptions; mode: 'set' | 'fly' } | null = null;
  private loadTimers: number[] = [];
  private routesData: Array<{
    id: string;
    name?: string;
    coordinates: [number, number][];
    color?: string;
  }> = [];
  private currentProjection: 'mercator' | 'globe';
  private flat2d: boolean;
  private terrainExaggeration: number;
  private buildings3d: boolean;
  private initPromise: Promise<void>;

  constructor(private readonly options: MapLibreGeoAdapterOptions) {
    this.flat2d = Boolean(options.flat2d);
    this.currentProjection = !this.flat2d && options.projection === 'globe' ? 'globe' : 'mercator';
    this.terrainExaggeration = this.flat2d ? 0 : (options.terrainExaggeration ?? 0);
    this.buildings3d = this.flat2d ? false : Boolean(options.buildings3d);
    this.initPromise = this.initialize();
  }

  private async initialize(): Promise<void> {
    let engine: typeof import('maplibre-gl');
    try {
      engine = await import('maplibre-gl');
    } catch {
      this.options.onFallback?.('MapLibre GL could not be loaded.');
      return;
    }
    if (this.destroyed) return;
    this.engine = engine;
    configureMapLibreWorker(engine);

    if (!pmtilesProtocolRegistered) {
      try {
        const { Protocol } = await import('pmtiles');
        const pmtilesProtocol = new Protocol();
        engine.addProtocol('pmtiles', pmtilesProtocol.tile);
        pmtilesProtocolRegistered = true;
      } catch {
        // PMTiles protocol optional when vector tiles use HTTPS
      }
    }

    const hasWebGl = (() => {
      try {
        const probe = document.createElement('canvas');
        return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
      } catch {
        return false;
      }
    })();
    if (!hasWebGl) {
      this.options.onFallback?.('WebGL context is unavailable for MapLibre.');
      return;
    }

    const basemap = resolveBasemap(this.options.style);
    const style = (basemap.styleUrl ?? buildRasterStyle(basemap)) as string | StyleSpecification;
    const cam = this.options.camera ?? { longitude: 15, latitude: 20, zoom: 2.2 };

    let map: MapLibreMap;
    const isLight = this.options.style === 'light' || this.options.style === 'bright';
    const initialStyle = this.options.staticFrame
      ? (buildNaturalEarthFallbackStyle(isLight ? 'light' : 'dark') as StyleSpecification)
      : style;
    try {
      map = new engine.Map({
        container: this.options.container,
        style: initialStyle,
        center: [cam.longitude, cam.latitude],
        zoom: cam.zoom ?? 2.2,
        pitch: this.flat2d ? 0 : (cam.pitch ?? 0),
        bearing: this.flat2d ? 0 : (cam.bearing ?? 0),
        fadeDuration: this.options.staticFrame ? 0 : 300,
        interactive: this.options.interactive ?? true,
        dragRotate: !this.flat2d && (this.options.interactive ?? true),
        touchPitch: !this.flat2d && (this.options.interactive ?? true),
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      });
    } catch {
      this.options.onFallback?.('Failed to initialize MapLibre canvas.');
      return;
    }

    this.map = map;

    map.on('click', (ev) => {
      this.options.onClickLngLat?.([ev.lngLat.lng, ev.lngLat.lat]);
    });

    await new Promise<void>((resolve) => {
      let resolved = false;
      let controlsAdded = false;
      let fallbackTriggered = false;

      const clearTimers = () => {
        for (const t of this.loadTimers) {
          window.clearTimeout(t);
        }
        this.loadTimers = [];
      };

      const finishResolve = () => {
        if (resolved) return;
        resolved = true;
        clearTimers();
        resolve();
      };

      const syncAllOverlays = async () => {
        this.applyAtmosphereSky();
        this.applyProjection(this.currentProjection);
        this.applyTerrain(this.terrainExaggeration);
        this.applyBuildings3d(this.buildings3d);

        await this.attachDeckOverlay();
        if (this.options.interactive !== false && !this.options.staticFrame) {
          await this.attachTerraDraw();
        }

        for (const layer of this.pendingLayers.values()) {
          this.renderMapLibreLayer(layer);
        }
        await this.syncDeckLayers();
        this.syncRoutesLayer();
        if (this.highlightRegionData !== undefined) {
          this.setHighlightRegion(this.highlightRegionData);
        }
        if (this.markersData.length > 0 || this.annotationsData.length > 0) {
          this.setMarkersAndAnnotations(this.markersData, this.annotationsData);
        }
      };

      const handleLoad = async () => {
        if (this.destroyed) {
          finishResolve();
          return;
        }
        const firstLoad = !this.ready;
        this.ready = true;
        clearTimers();
        if (this.options.showControls !== false && !controlsAdded) {
          controlsAdded = true;
          map.addControl(new engine.NavigationControl({ visualizePitch: true }), 'top-right');
          map.addControl(new engine.ScaleControl({ unit: 'metric' }), 'bottom-left');
        }

        await syncAllOverlays();

        if (this.pendingCamera) {
          const pending = this.pendingCamera;
          this.pendingCamera = null;
          if (pending.mode === 'fly') this.flyTo(pending.options);
          else this.setCamera(pending.options);
        }

        if (firstLoad) {
          this.options.onReady?.();
        }
        finishResolve();
      };

      const applyOfflineFallback = (reason: string) => {
        if (this.destroyed || this.fallbackStyleApplied) {
          if (!this.ready && !fallbackTriggered) {
            fallbackTriggered = true;
            finishResolve();
            this.options.onFallback?.(reason);
          }
          return;
        }
        this.fallbackStyleApplied = true;
        const lightTheme = this.options.style === 'light' || this.options.style === 'bright';
        try {
          map.setStyle(
            buildNaturalEarthFallbackStyle(lightTheme ? 'light' : 'dark') as StyleSpecification
          );
          map.once('style.load', () => {
            void handleLoad();
          });
        } catch {
          fallbackTriggered = true;
          finishResolve();
          this.options.onFallback?.(reason);
        }
      };

      map.on('error', (event) => {
        if (this.destroyed || this.ready) return;
        const err = (event as { error?: { message?: string } }).error;
        const msg = err?.message ?? '';
        if (/style|json|glyphs|sprite|failed to fetch|network|cors|worker|abort/i.test(msg)) {
          applyOfflineFallback(msg || 'Map style failed');
        }
      });

      map.on('load', () => {
        void handleLoad();
      });

      if (!this.options.staticFrame) {
        this.loadTimers.push(
          window.setTimeout(() => {
            if (!this.destroyed && !this.ready) {
              applyOfflineFallback('Map style timed out.');
            }
          }, 6000),
          window.setTimeout(() => {
            if (!this.destroyed && !this.ready && !fallbackTriggered) {
              fallbackTriggered = true;
              finishResolve();
              this.options.onFallback?.('Map took too long to load.');
            }
          }, 10000)
        );
      }
    });
  }

  private async attachDeckOverlay(): Promise<void> {
    if (!this.map || this.deckOverlay) return;
    try {
      const { MapboxOverlay } = await import('@deck.gl/mapbox');
      const overlay = new MapboxOverlay({
        interleaved: false,
        layers: [],
      });
      this.map.addControl(overlay as unknown as import('maplibre-gl').IControl);
      this.deckOverlay = overlay;
    } catch {
      // Deck.gl overlay optional in stripped environments
    }
  }

  private async attachTerraDraw(): Promise<void> {
    if (!this.map || this.terraDraw) return;
    try {
      const td = await import('terra-draw');
      const { TerraDrawMapLibreGLAdapter } = await import('terra-draw-maplibre-gl-adapter');
      const draw = new td.TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map: this.map }),
        modes: [
          new td.TerraDrawSelectMode({
            flags: {
              point: { feature: { draggable: true } },
              linestring: {
                feature: {
                  draggable: true,
                  coordinates: { midpoints: true, draggable: true, deletable: true },
                },
              },
              polygon: {
                feature: {
                  draggable: true,
                  coordinates: { midpoints: true, draggable: true, deletable: true },
                },
              },
              circle: { feature: { draggable: true } },
            },
          }),
          new td.TerraDrawPointMode(),
          new td.TerraDrawLineStringMode(),
          new td.TerraDrawPolygonMode(),
          new td.TerraDrawCircleMode(),
        ],
      });
      draw.on('finish', () => {
        this.emitDrawnSnapshot();
      });
      draw.on('change', () => {
        this.emitDrawnSnapshot();
      });
      this.terraDraw = draw;
    } catch {
      // TerraDraw initialized lazily when supported
    }
  }

  private emitDrawnSnapshot(): void {
    if (!this.terraDraw || !this.options.onDrawChange) return;
    try {
      const features = this.terraDraw.getSnapshot();
      this.options.onDrawChange({ type: 'FeatureCollection', features });
    } catch {
      // Snapshot read before start
    }
  }

  setDrawMode(mode: GeoDrawToolMode): void {
    if (!this.terraDraw) return;
    try {
      if (mode === 'off') {
        this.terraDraw.stop();
      } else {
        if (!this.terraDraw.enabled) {
          this.terraDraw.start();
        }
        this.terraDraw.setMode(mode);
      }
    } catch {
      // Ignore draw mode switch if map destroyed
    }
  }

  clearDrawnFeatures(): void {
    if (!this.terraDraw) return;
    try {
      this.terraDraw.clear();
      this.emitDrawnSnapshot();
    } catch {
      // Ignore if stopped
    }
  }

  getDrawnGeoJson(): { type: 'FeatureCollection'; features: unknown[] } {
    if (!this.terraDraw) return { type: 'FeatureCollection', features: [] };
    try {
      return { type: 'FeatureCollection', features: this.terraDraw.getSnapshot() };
    } catch {
      return { type: 'FeatureCollection', features: [] };
    }
  }

  async loadData(data: unknown): Promise<void> {
    await this.initPromise;
    if (this.destroyed || !data || typeof data !== 'object') return;
    const payload = data as {
      layers?: GeoLayer[];
      routes?: Array<{
        id: string;
        name?: string;
        coordinates: [number, number][];
        color?: string;
      }>;
      markers?: Array<{
        coordinates: [number, number];
        title: string;
        description?: string;
        color?: string;
        severity?: string;
      }>;
      annotations?: GeoAnnotation[];
      highlightRegion?: GeoSceneDefinition['highlightRegion'];
    };

    if (Array.isArray(payload.layers)) {
      for (const layer of payload.layers) {
        this.addLayer(layer);
      }
    }
    if (Array.isArray(payload.routes)) {
      this.routesData = payload.routes;
      if (this.ready) this.syncRoutesLayer();
    }
    if (payload.markers || payload.annotations) {
      this.markersData = payload.markers ?? [];
      this.annotationsData = payload.annotations ?? [];
      this.setMarkersAndAnnotations(this.markersData, this.annotationsData);
    }
    if (payload.highlightRegion !== undefined) {
      this.highlightRegionData = payload.highlightRegion;
      this.setHighlightRegion(payload.highlightRegion);
    }
  }

  setCamera(options: GeoCameraOptions): void {
    const requestedProj = options.projection === 'globe' ? 'globe' : 'mercator';
    if (!this.flat2d && requestedProj !== this.currentProjection) {
      this.applyProjection(requestedProj);
    }
    if (!this.map || !this.ready) {
      this.pendingCamera = { options, mode: 'set' };
      return;
    }
    this.map.jumpTo({
      center: [options.longitude, options.latitude],
      zoom: options.zoom ?? this.map.getZoom(),
      pitch: this.flat2d ? 0 : (options.pitch ?? this.map.getPitch()),
      bearing: this.flat2d ? 0 : (options.bearing ?? this.map.getBearing()),
    });
  }

  flyTo(options: GeoCameraOptions): void {
    const requestedProj = options.projection === 'globe' ? 'globe' : 'mercator';
    if (!this.flat2d && requestedProj !== this.currentProjection) {
      this.applyProjection(requestedProj);
    }
    if (!this.map || !this.ready) {
      this.pendingCamera = { options, mode: 'fly' };
      return;
    }
    const method =
      options.transition === 'jump' ? 'jumpTo' : options.transition === 'ease' ? 'easeTo' : 'flyTo';
    this.map[method]({
      center: [options.longitude, options.latitude],
      zoom: options.zoom ?? this.map.getZoom(),
      pitch: this.flat2d ? 0 : (options.pitch ?? 0),
      bearing: this.flat2d ? 0 : (options.bearing ?? 0),
      duration: options.transition === 'jump' ? 0 : (options.durationMs ?? 1800),
      essential: true,
    });
  }

  setProjectionMode(projection: GeoProjectionMode): void {
    this.applyProjection(!this.flat2d && projection === 'globe' ? 'globe' : 'mercator');
  }

  setFlat2DMode(enabled: boolean): void {
    this.flat2d = enabled;
    if (!this.map) return;
    if (enabled) {
      this.applyProjection('mercator');
      this.applyTerrain(0);
      this.applyBuildings3d(false);
      this.map.setPitch(0);
      this.map.setBearing(0);
      this.map.dragRotate.disable();
      this.map.touchPitch.disable();
    } else if (this.options.interactive !== false) {
      this.map.dragRotate.enable();
      this.map.touchPitch.enable();
    }
  }

  setTerrainExaggeration(exaggeration: number): void {
    this.applyTerrain(exaggeration);
  }

  setBuildings3d(enabled: boolean): void {
    this.applyBuildings3d(enabled);
  }

  addLayer(layer: GeoLayer): void {
    this.pendingLayers.set(layer.id, layer);
    if (this.ready) {
      this.renderMapLibreLayer(layer);
      void this.syncDeckLayers();
    }
  }

  removeLayer(id: string): void {
    this.pendingLayers.delete(id);
    if (!this.map) return;
    const layerId = `${MANAGED_LAYER_PREFIX}${id}`;
    const sourceId = `${layerId}-source`;
    try {
      if (this.map.getLayer(layerId)) this.map.removeLayer(layerId);
      if (this.map.getSource(sourceId)) this.map.removeSource(sourceId);
      this.managedLayerIds.delete(id);
    } catch {
      // Ignore missing layers
    }
    void this.syncDeckLayers();
  }

  setLayerVisibility(id: string, visible: boolean): void {
    const existing = this.pendingLayers.get(id);
    if (existing) existing.visible = visible;
    if (!this.map) return;
    const layerId = `${MANAGED_LAYER_PREFIX}${id}`;
    try {
      if (this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
      }
    } catch {
      // Ignore missing
    }
    void this.syncDeckLayers();
  }

  setHighlightRegion(region?: GeoSceneDefinition['highlightRegion']): void {
    if (!this.ready || !this.map) return;
    const fc = region?.geojson ?? { type: 'FeatureCollection', features: [] };
    const fillColor = region?.fillColor ?? '#3b82f6';
    const strokeColor = region?.strokeColor ?? '#60a5fa';

    try {
      const existing = this.map.getSource(HIGHLIGHT_SOURCE_ID) as
        { setData?: (d: unknown) => void } | undefined;
      if (existing?.setData) {
        existing.setData(fc);
        if (this.map.getLayer(HIGHLIGHT_FILL_ID)) {
          this.map.setPaintProperty(HIGHLIGHT_FILL_ID, 'fill-color', fillColor);
        }
        if (this.map.getLayer(HIGHLIGHT_LINE_ID)) {
          this.map.setPaintProperty(HIGHLIGHT_LINE_ID, 'line-color', strokeColor);
        }
        return;
      }
      this.map.addSource(HIGHLIGHT_SOURCE_ID, { type: 'geojson', data: fc as never });
      this.map.addLayer({
        id: HIGHLIGHT_FILL_ID,
        type: 'fill',
        source: HIGHLIGHT_SOURCE_ID,
        paint: { 'fill-color': fillColor, 'fill-opacity': 0.28 },
      });
      this.map.addLayer({
        id: HIGHLIGHT_LINE_ID,
        type: 'line',
        source: HIGHLIGHT_SOURCE_ID,
        paint: { 'line-color': strokeColor, 'line-width': 2.5 },
      });
    } catch {
      // Ignore non-critical highlight failures
    }
  }

  setMarkersAndAnnotations(
    markers: Array<{
      coordinates: [number, number];
      title: string;
      description?: string;
      color?: string;
      severity?: string;
    }>,
    annotations: GeoAnnotation[]
  ): void {
    if (!this.map || !this.engine) return;
    for (const m of this.markers) m.remove();
    this.markers = [];

    for (const m of markers) {
      const color =
        m.color ??
        (m.severity === 'high' || m.severity === 'critical'
          ? '#ef4444'
          : m.severity === 'medium'
            ? '#f59e0b'
            : '#3b82f6');
      const el = document.createElement('div');
      el.style.cssText = [
        'width:14px',
        'height:14px',
        'border-radius:9999px',
        `background:${color}`,
        'border:2px solid #ffffff',
        'box-shadow:0 0 12px rgba(56,189,248,0.55)',
        'cursor:pointer',
      ].join(';');
      const popup = new this.engine.Popup({ offset: 12, closeButton: false }).setText(
        m.description ? `${m.title}: ${m.description}` : m.title
      );
      this.markers.push(
        new this.engine.Marker({ element: el })
          .setLngLat(m.coordinates)
          .setPopup(popup)
          .addTo(this.map)
      );
    }

    for (const ann of annotations) {
      const badge = document.createElement('div');
      badge.style.cssText = [
        'padding:3px 8px',
        'border-radius:6px',
        'background:rgba(15,23,42,0.9)',
        `border:1px solid ${ann.color ?? '#38bdf8'}`,
        'color:#f8fafc',
        'font-size:11px',
        'font-weight:700',
        'white-space:nowrap',
        'box-shadow:0 4px 10px rgba(0,0,0,0.35)',
      ].join(';');
      badge.textContent = ann.value ? `${ann.label}: ${ann.value}` : ann.label;
      this.markers.push(
        new this.engine.Marker({ element: badge, anchor: 'bottom' })
          .setLngLat(ann.coordinates)
          .addTo(this.map)
      );
    }
  }

  setTime(time: Date | number): void {
    const phase = typeof time === 'number' ? time : time.getTime();
    if (!this.ready || !this.map) return;
    for (const layer of this.pendingLayers.values()) {
      if (layer.type === 'weather') {
        const layerId = `${MANAGED_LAYER_PREFIX}${layer.id}`;
        if (this.map.getLayer(layerId)) {
          const pulse = 0.45 + 0.35 * Math.abs(Math.sin(phase * 0.7));
          this.map.setPaintProperty(layerId, 'circle-opacity', pulse);
        }
      }
    }
  }

  async exportImage(): Promise<Blob> {
    if (!this.map) {
      throw new Error('MapLibre map is not initialized');
    }
    const baseCanvas = this.map.getCanvas();
    const composite = document.createElement('canvas');
    composite.width = baseCanvas.width;
    composite.height = baseCanvas.height;
    const ctx = composite.getContext('2d');
    if (ctx) {
      const canvases = Array.from(this.options.container.querySelectorAll('canvas'));
      for (const c of canvases) {
        try {
          ctx.drawImage(c, 0, 0, composite.width, composite.height);
        } catch {
          // Skip tainted canvas if external CORS restrictions apply
        }
      }
      return new Promise<Blob>((resolve, reject) => {
        composite.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to capture composited MapLibre/DeckGL image'));
        }, 'image/png');
      });
    }
    return new Promise<Blob>((resolve, reject) => {
      baseCanvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to capture PNG from MapLibre canvas'));
      }, 'image/png');
    });
  }

  destroy(): void {
    this.destroyed = true;
    this.ready = false;
    for (const t of this.loadTimers) {
      window.clearTimeout(t);
    }
    this.loadTimers = [];
    this.pendingCamera = null;
    for (const m of this.markers) m.remove();
    this.markers = [];
    if (this.terraDraw) {
      try {
        this.terraDraw.stop();
      } catch {
        // Ignore if not started
      }
      this.terraDraw = null;
    }
    if (this.deckOverlay && this.map) {
      try {
        this.map.removeControl(this.deckOverlay as unknown as import('maplibre-gl').IControl);
      } catch {
        // Ignore
      }
      this.deckOverlay = null;
    }
    this.managedLayerIds.clear();
    this.pendingLayers.clear();
    this.map?.remove();
    this.map = null;
    this.engine = null;
  }

  private applyAtmosphereSky(): void {
    if (!this.map) return;
    try {
      const isLight = this.options.style === 'light' || this.options.style === 'bright';
      this.map.setSky({
        'sky-color': isLight ? '#bae6fd' : '#08142b',
        'horizon-color': isLight ? '#f0f9ff' : '#1e3a8a',
        'fog-color': isLight ? '#e0f2fe' : '#0f172a',
        'horizon-fog-blend': 0.55,
        'sky-horizon-blend': 0.5,
      });
    } catch {
      // Sky properties skipped if style omits support
    }
  }

  private applyProjection(projection: 'mercator' | 'globe'): void {
    this.currentProjection = projection;
    if (!this.ready || !this.map) return;
    try {
      this.map.setProjection({ type: projection });
    } catch {
      // Fallback safely if current basemap disables globe
    }
  }

  private applyTerrain(exaggeration: number): void {
    this.terrainExaggeration = exaggeration;
    if (!this.ready || !this.map || this.options.staticFrame) return;
    try {
      if (exaggeration > 0) {
        if (!this.map.getSource('geo-terrain')) {
          this.map.addSource('geo-terrain', TERRAIN_SOURCE as never);
        }
        this.map.setTerrain({ source: 'geo-terrain', exaggeration });
      } else if (this.map.getTerrain()) {
        this.map.setTerrain(null);
      }
    } catch {
      // Ignore if terrain DEM tiles are unreachable
    }
  }

  private applyBuildings3d(enabled: boolean): void {
    this.buildings3d = enabled;
    if (!this.ready || !this.map) return;
    try {
      if (this.map.getLayer(BUILDINGS_LAYER_ID)) {
        this.map.setLayoutProperty(BUILDINGS_LAYER_ID, 'visibility', enabled ? 'visible' : 'none');
        return;
      }
      if (!enabled) return;
      const style = this.map.getStyle();
      const sources = style?.sources ?? {};
      const vectorEntry =
        Object.entries(sources).find(
          ([key, src]) =>
            src &&
            typeof src === 'object' &&
            (src as { type?: string }).type === 'vector' &&
            /openmaptiles|basemap|openfreemap/i.test(key)
        ) ??
        Object.entries(sources).find(
          ([, src]) => (src as { type?: string } | undefined)?.type === 'vector'
        );
      if (!vectorEntry) return;
      const [sourceId] = vectorEntry;
      this.map.addLayer({
        id: BUILDINGS_LAYER_ID,
        source: sourceId,
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 12,
        paint: {
          'fill-extrusion-color': '#334155',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.78,
        },
      });
    } catch {
      // Basemap does not ship vector buildings
    }
  }

  private async syncDeckLayers(): Promise<void> {
    if (!this.deckOverlay) return;
    try {
      const { ArcLayer, GeoJsonLayer } = await import('@deck.gl/layers');
      const { HeatmapLayer } = await import('@deck.gl/aggregation-layers');

      type ArcItem = {
        from: [number, number];
        to: [number, number];
        label?: string;
        value?: number;
        color?: string;
      };
      type HeatPoint = {
        geometry: { coordinates: [number, number] };
        properties?: Record<string, unknown>;
      };

      const deckLayers: LayersList = [];

      for (const layer of this.pendingLayers.values()) {
        if (layer.visible === false) continue;

        if (layer.type === 'arc' && Array.isArray(layer.arcs)) {
          deckLayers.push(
            new ArcLayer<ArcItem>({
              id: `deck-${layer.id}`,
              data: layer.arcs,
              getSourcePosition: (d) => d.from,
              getTargetPosition: (d) => d.to,
              getSourceColor: (d) => hexToRgbaTuple(d.color ?? layer.color, 235),
              getTargetColor: [245, 158, 11, 235],
              getWidth: 3.5,
              greatCircle: true,
              getHeight: 0.45,
            })
          );
        } else if (layer.type === 'fill-extrusion' && layer.geojson) {
          const prop = layer.property;
          const heightMax = layer.extrusionHeight ?? 25000;
          deckLayers.push(
            new GeoJsonLayer<Record<string, unknown>>({
              id: `deck-${layer.id}`,
              data: layer.geojson as never,
              extruded: true,
              filled: true,
              wireframe: true,
              getElevation: (f) => {
                const props = (f.properties ?? {}) as Record<string, unknown>;
                const v = Number(prop ? (props[prop] ?? 100) : 100);
                return Number.isFinite(v) ? Math.max(500, (v / 1000) * heightMax) : heightMax * 0.4;
              },
              getFillColor: hexToRgbaTuple(
                layer.color ?? layer.colorScale?.[layer.colorScale.length - 1],
                185
              ),
              getLineColor: [255, 255, 255, 180],
            })
          );
        } else if (layer.type === 'heatmap' && layer.geojson) {
          const features =
            (
              layer.geojson as {
                features?: Array<{
                  geometry?: { coordinates?: unknown };
                  properties?: Record<string, unknown>;
                }>;
              }
            ).features ?? [];
          const points = features.filter(
            (f): f is HeatPoint =>
              Array.isArray(f.geometry?.coordinates) &&
              typeof f.geometry?.coordinates[0] === 'number'
          );
          if (points.length > 0) {
            const prop = layer.property;
            deckLayers.push(
              new HeatmapLayer<HeatPoint>({
                id: `deck-${layer.id}`,
                data: points,
                getPosition: (d) => d.geometry.coordinates,
                getWeight: (d) => Number(prop ? (d.properties?.[prop] ?? 1) : 1),
                radiusPixels: 42,
              })
            );
          }
        }
      }

      this.deckOverlay.setProps({ layers: deckLayers });
    } catch {
      // Deck.gl layers remain cleanly disabled on error
    }
  }

  private syncRoutesLayer(): void {
    if (!this.map) return;
    const fc = {
      type: 'FeatureCollection',
      features: this.routesData.map((r) => ({
        type: 'Feature',
        properties: { id: r.id, name: r.name ?? '', color: r.color ?? '#f59e0b' },
        geometry: { type: 'LineString', coordinates: r.coordinates },
      })),
    };
    try {
      const existing = this.map.getSource('geo-routes-source') as
        { setData?: (d: unknown) => void } | undefined;
      if (existing?.setData) {
        existing.setData(fc);
        return;
      }
      this.map.addSource('geo-routes-source', { type: 'geojson', data: fc as never });
      this.map.addLayer({
        id: 'geo-routes-layer',
        type: 'line',
        source: 'geo-routes-source',
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#f59e0b'],
          'line-width': 3.5,
          'line-dasharray': [2, 1.4],
          'line-opacity': 0.94,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });
    } catch {
      // Ignore cleanup states
    }
  }

  private renderMapLibreLayer(layer: GeoLayer): void {
    if (!this.map || layer.type === 'arc') return;
    const layerId = `${MANAGED_LAYER_PREFIX}${layer.id}`;
    const sourceId = `${layerId}-source`;
    const isVisible = layer.visible !== false;
    const fc = (layer.geojson ?? { type: 'FeatureCollection', features: [] }) as Record<
      string,
      unknown
    >;

    try {
      const existing = this.map.getSource(sourceId) as
        { setData?: (d: unknown) => void } | undefined;
      if (existing?.setData) {
        existing.setData(fc);
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', isVisible ? 'visible' : 'none');
        }
        return;
      }

      this.map.addSource(sourceId, { type: 'geojson', data: fc as never });
      const spec = buildMapLibreLayerSpec(layerId, sourceId, layer);
      this.map.addLayer(spec);
      if (!isVisible && this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, 'visibility', 'none');
      }
      this.managedLayerIds.add(layer.id);
    } catch {
      // Skip malformed layers
    }
  }
}

function buildMapLibreLayerSpec(
  layerId: string,
  sourceId: string,
  layer: GeoLayer
): LayerSpecification {
  const baseColor = layer.color ?? layer.colorScale?.[layer.colorScale.length - 1] ?? '#3b82f6';
  const lowColor = layer.colorScale?.[0] ?? '#bfdbfe';
  const opacity = layer.opacity ?? 0.65;
  const prop = layer.property;

  if (layer.type === 'line') {
    return {
      id: layerId,
      type: 'line',
      source: sourceId,
      paint: { 'line-color': baseColor, 'line-width': 2.8, 'line-opacity': opacity },
      layout: { 'line-cap': 'round', 'line-join': 'round' },
    };
  }

  if (layer.type === 'heatmap') {
    return {
      id: layerId,
      type: 'heatmap',
      source: sourceId,
      paint: { 'heatmap-radius': 24, 'heatmap-opacity': 0.5 },
    };
  }

  if (layer.type === 'fill-extrusion') {
    const scaleHeight = layer.extrusionHeight ?? 25000;
    const heightExpr = prop
      ? (['*', ['to-number', ['coalesce', ['get', prop], 1]], scaleHeight / 1000] as never)
      : scaleHeight;
    return {
      id: layerId,
      type: 'fill-extrusion',
      source: sourceId,
      paint: {
        'fill-extrusion-color': prop
          ? ([
              'interpolate',
              ['linear'],
              ['to-number', ['coalesce', ['get', prop], 0]],
              0,
              lowColor,
              1000,
              baseColor,
            ] as never)
          : baseColor,
        'fill-extrusion-height': heightExpr,
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.7,
      },
    };
  }

  if (layer.type === 'weather' || layer.type === 'circle') {
    return {
      id: layerId,
      type: 'circle',
      source: sourceId,
      paint: {
        'circle-radius': layer.type === 'weather' ? 24 : 8,
        'circle-blur': layer.type === 'weather' ? 0.65 : 0.1,
        'circle-color': baseColor,
        'circle-opacity': opacity,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': layer.type === 'weather' ? 0 : 1.5,
      },
    };
  }

  if (layer.type === 'labels') {
    return {
      id: layerId,
      type: 'symbol',
      source: sourceId,
      layout: {
        'text-field': ['coalesce', ['get', prop ?? 'name'], ['get', 'label'], ''],
        'text-size': 12,
      },
      paint: {
        'text-color': '#f8fafc',
        'text-halo-color': '#0f172a',
        'text-halo-width': 1.4,
      },
    };
  }

  return {
    id: layerId,
    type: 'fill',
    source: sourceId,
    paint: {
      'fill-color': prop
        ? ([
            'interpolate',
            ['linear'],
            ['to-number', ['coalesce', ['get', prop], 0]],
            0,
            lowColor,
            100,
            baseColor,
          ] as never)
        : baseColor,
      'fill-opacity': opacity,
      'fill-outline-color': '#ffffff',
    },
  };
}
