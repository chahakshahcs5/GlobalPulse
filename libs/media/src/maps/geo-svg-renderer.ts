import * as d3 from 'd3';
import { escapeXml } from '@ai-news/shared';
import { getNaturalEarthCountriesGeoJson, getNaturalEarthLandGeoJson } from './natural-earth';
import {
  buildGreatCircleArc,
  computeGeoBbox,
  computeGeoCentroid,
  distanceKm,
  normalizeFeatureCollection,
  type GeoFeature,
  type GeoFeatureCollection,
  type LngLat,
} from './geo-math';
import type {
  GeoAnnotation,
  GeoLayer,
  GeoProjectionMode,
  GeoSceneDefinition,
  GeoStatOverlay,
} from './geo-visualization';

export interface GeoSvgRenderInput {
  title?: string;
  subtitle?: string;
  style?: string;
  projection?: GeoProjectionMode;
  camera?: {
    longitude: number;
    latitude: number;
    zoom?: number;
    pitch?: number;
    bearing?: number;
  };
  layers?: GeoLayer[];
  markers?: Array<{
    coordinates: LngLat;
    title: string;
    description?: string;
    color?: string;
    severity?: string;
  }>;
  routes?: Array<{
    id: string;
    name?: string;
    coordinates: LngLat[];
    color?: string;
  }>;
  highlightRegion?: GeoSceneDefinition['highlightRegion'];
  annotations?: GeoAnnotation[];
  statsOverlay?: GeoStatOverlay[];
  sceneTitle?: string;
  sceneNarration?: string;
  timestamp?: string;
  coordBadge?: string;
  layerBadges?: string[];
  comparisonLabel?: string;
  sceneIndex?: number;
  sceneCount?: number;
  legend?: {
    title?: string;
    unit?: string;
    showScaleBar?: boolean;
    showNorthArrow?: boolean;
  };
}

export interface GeoSvgRenderOptions {
  width?: number;
  height?: number;
  theme?: 'dark' | 'light';
}

/**
 * Returns real Natural Earth 110m landmass GeoJSON polygons (`land-110m.json`).
 */
export function getWorldContinentsGeoJson(): GeoFeatureCollection {
  return getNaturalEarthLandGeoJson();
}

function orientRingList(rings: unknown[]): unknown[] {
  return rings.map((ring) => (Array.isArray(ring) ? [...ring].reverse() : ring));
}

/**
 * Ensures GeoJSON Polygons/MultiPolygons follow d3-geo spherical winding so
 * RFC 7946 CCW polygons fill their interior rather than the whole globe complement.
 */
function orientFeatureForD3(feature: GeoFeature): GeoFeature {
  if (feature.geometry.type !== 'Polygon' && feature.geometry.type !== 'MultiPolygon') {
    return feature;
  }
  const area = d3.geoArea(feature as unknown as d3.GeoPermissibleObjects);
  if (!Number.isFinite(area) || area <= 2 * Math.PI) return feature;

  if (feature.geometry.type === 'Polygon' && Array.isArray(feature.geometry.coordinates)) {
    return {
      ...feature,
      geometry: {
        type: 'Polygon',
        coordinates: orientRingList(feature.geometry.coordinates),
      },
    };
  }
  if (feature.geometry.type === 'MultiPolygon' && Array.isArray(feature.geometry.coordinates)) {
    return {
      ...feature,
      geometry: {
        type: 'MultiPolygon',
        coordinates: feature.geometry.coordinates.map((poly) =>
          Array.isArray(poly) ? orientRingList(poly) : poly
        ),
      },
    };
  }
  return feature;
}

function resolveColorFromScale(
  scale: string[] | undefined,
  value: number,
  min: number,
  max: number
): string {
  const colors = scale && scale.length > 0 ? scale : ['#38bdf8', '#2563eb'];
  if (colors.length === 1 || max <= min) return colors[0];
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const idx = t * (colors.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(colors.length - 1, lo + 1);
  if (lo === hi) return colors[lo];
  const interp = d3.interpolateRgb(colors[lo], colors[hi]);
  return interp(idx - lo);
}

function extractNumericRange(
  fc: GeoFeatureCollection,
  property?: string
): { min: number; max: number } {
  if (!property) return { min: 0, max: 1 };
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const f of fc.features) {
    const val = Number(f.properties?.[property]);
    if (!Number.isFinite(val)) continue;
    min = Math.min(min, val);
    max = Math.max(max, val);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  return { min, max: max === min ? min + 1 : max };
}

function createProjection(
  mode: GeoProjectionMode,
  width: number,
  height: number,
  camera: { longitude: number; latitude: number; zoom?: number },
  allFeatures: GeoFeatureCollection
): d3.GeoProjection {
  const zoom = camera.zoom ?? 2.2;
  if (mode === 'globe') {
    const radiusScale = Math.min(width, height) * 0.41 * Math.max(1, Math.min(4, zoom / 2.2));
    return d3
      .geoOrthographic()
      .translate([width / 2, height / 2])
      .scale(radiusScale)
      .rotate([-camera.longitude, -camera.latitude, 0])
      .clipAngle(90);
  }

  if (mode === 'natural_earth' || mode === 'equal_earth' || mode === 'equirectangular') {
    const worldScale =
      mode === 'equirectangular' ? width / (2 * Math.PI) : Math.min(width / 5.2, height / 2.65);
    const factory =
      mode === 'equal_earth'
        ? d3.geoEqualEarth()
        : mode === 'equirectangular'
          ? d3.geoEquirectangular()
          : d3.geoNaturalEarth1();

    if (zoom <= 2.4 && allFeatures.features.length === 0) {
      return factory.translate([width / 2, height / 2]).scale(worldScale);
    }

    const zoomFactor = zoom > 2.4 ? Math.pow(2, Math.min(8, zoom - 2.0) * 0.65) : 1;
    const proj2d = factory.translate([width / 2, height / 2]).scale(worldScale * zoomFactor);
    if (zoom > 2.4) {
      proj2d.rotate([-camera.longitude, 0, 0]).center([0, camera.latitude]);
    } else if (allFeatures.features.length > 0) {
      const box = computeGeoBbox(allFeatures);
      if (box && (box[2] - box[0] < 120 || box[3] - box[1] < 80)) {
        proj2d.fitExtent(
          [
            [48, 56],
            [width - 48, height - 56],
          ],
          {
            type: 'FeatureCollection',
            features: allFeatures.features.map(orientFeatureForD3),
          } as unknown as d3.GeoPermissibleObjects
        );
      }
    }
    return proj2d;
  }

  // Match standard 256px Web Mercator zoom scale aligned to viewport width
  const baseScale =
    (128 / Math.PI) * Math.pow(2, Math.max(0.8, Math.min(13, zoom))) * (width / 960);
  const proj = d3
    .geoMercator()
    .center([camera.longitude, camera.latitude])
    .translate([width / 2, height / 2])
    .scale(baseScale);

  // If user didn't pass strong zoom and provided custom polygons/routes, fit gently when zoomed out
  if (zoom <= 2 && allFeatures.features.length > 0) {
    const box = computeGeoBbox(allFeatures);
    if (box && (box[2] - box[0] < 120 || box[3] - box[1] < 80)) {
      proj.fitExtent(
        [
          [48, 56],
          [width - 48, height - 56],
        ],
        {
          type: 'FeatureCollection',
          features: allFeatures.features.map(orientFeatureForD3),
        } as unknown as d3.GeoPermissibleObjects
      );
    }
  }
  return proj;
}

export class GeoSvgRenderer {
  static render(input: GeoSvgRenderInput, options: GeoSvgRenderOptions = {}): string {
    const width = options.width ?? 860;
    const height = options.height ?? 480;
    const isDark = options.theme !== 'light' && input.style !== 'light' && input.style !== 'bright';
    const isSatellite = input.style === 'satellite';
    const mode = input.projection ?? 'mercator';

    const bgTop = isSatellite ? '#040a17' : isDark ? '#060a14' : '#e2e8f0';
    const bgBottom = isSatellite ? '#07142b' : isDark ? '#0f172a' : '#f8fafc';
    const oceanFill = isSatellite ? '#082040' : isDark ? '#0b162c' : '#dbeafe';
    const landFill = isSatellite ? '#1f362d' : isDark ? '#1e293b' : '#cbd5e1';
    const landStroke = isSatellite ? '#38bdf8' : isDark ? '#475569' : '#64748b';
    const borderStroke = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(51,65,85,0.25)';
    const gridStroke = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
    const textColor = isDark ? '#f8fafc' : '#0f172a';
    const mutedColor = isDark ? '#94a3b8' : '#475569';
    const cardBg = isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
    const cardBorder = isDark ? 'rgba(148,163,184,0.2)' : 'rgba(15,23,42,0.12)';

    const camera = input.camera ?? {
      longitude: input.markers?.[0]?.coordinates[0] ?? 15,
      latitude: input.markers?.[0]?.coordinates[1] ?? 20,
      zoom: 2.2,
    };

    const customFeatures: GeoFeature[] = [];
    for (const layer of input.layers ?? []) {
      if (layer.visible === false) continue;
      if (layer.geojson) {
        customFeatures.push(...normalizeFeatureCollection(layer.geojson).features);
      }
    }
    if (input.highlightRegion?.geojson) {
      customFeatures.push(...normalizeFeatureCollection(input.highlightRegion.geojson).features);
    }

    const projection = createProjection(mode, width, height, camera, {
      type: 'FeatureCollection',
      features: customFeatures,
    });
    const pathGen = d3.geoPath(projection);
    const worlds = getNaturalEarthLandGeoJson();
    const countries = getNaturalEarthCountriesGeoJson();

    const defs: string[] = [
      `<linearGradient id="geoBg" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${bgTop}" /><stop offset="100%" stop-color="${bgBottom}" /></linearGradient>`,
      `<radialGradient id="globeSphere" cx="38%" cy="32%" r="68%"><stop offset="0%" stop-color="${isDark ? '#1c3b6f' : '#eff6ff'}" /><stop offset="68%" stop-color="${oceanFill}" /><stop offset="100%" stop-color="${isDark ? '#040812' : '#93c5fd'}" /></radialGradient>`,
      `<linearGradient id="landGrad" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${landFill}" /><stop offset="100%" stop-color="${isDark ? '#162235' : '#e2e8f0'}" /></linearGradient>`,
      `<radialGradient id="heatGlow"><stop offset="0%" stop-color="#ef4444" stop-opacity="0.72" /><stop offset="55%" stop-color="#f59e0b" stop-opacity="0.35" /><stop offset="100%" stop-color="#f59e0b" stop-opacity="0" /></radialGradient>`,
      `<filter id="geoSoftGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
      `<marker id="geoArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38bdf8" /></marker>`,
    ];

    const backdropParts: string[] = [
      `<rect width="${width}" height="${height}" fill="url(#geoBg)" />`,
    ];
    if (mode === 'globe') {
      const spherePath = pathGen({ type: 'Sphere' } as d3.GeoPermissibleObjects);
      if (spherePath) {
        backdropParts.push(
          `<path d="${spherePath}" fill="url(#globeSphere)" stroke="${isDark ? 'rgba(56,189,248,0.45)' : 'rgba(37,99,235,0.35)'}" stroke-width="2" />`
        );
      }
    }

    const graticuleParts: string[] = [];
    const graticulePath = pathGen(d3.geoGraticule10());
    if (graticulePath) {
      graticuleParts.push(
        `<path d="${graticulePath}" fill="none" stroke="${gridStroke}" stroke-width="0.7" />`
      );
    }

    const landParts: string[] = [];
    for (const land of worlds.features) {
      const d = pathGen(land as unknown as d3.GeoPermissibleObjects);
      if (d) {
        landParts.push(
          `<path d="${d}" fill="url(#landGrad)" stroke="${landStroke}" stroke-width="0.9" stroke-linejoin="round" />`
        );
      }
    }

    const boundaryParts: string[] = [];
    for (const country of countries.features) {
      const d = pathGen(country as unknown as d3.GeoPermissibleObjects);
      if (d) {
        boundaryParts.push(
          `<path d="${d}" fill="none" stroke="${borderStroke}" stroke-width="0.55" stroke-linejoin="round" />`
        );
      }
    }

    const dataParts: string[] = [];
    const routeArrowParts: string[] = [];
    let legendSpec: {
      title: string;
      colors: string[];
      min: number;
      max: number;
      unit?: string;
    } | null = null;

    // Active GeoJSON & Arc layers
    for (const layer of input.layers ?? []) {
      if (layer.visible === false) continue;

      if (layer.type === 'arc' && Array.isArray(layer.arcs)) {
        for (const arc of layer.arcs) {
          const coords = buildGreatCircleArc(arc.from, arc.to, 36);
          const lineFeature: GeoFeature = {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: coords },
          };
          const d = pathGen(lineFeature as unknown as d3.GeoPermissibleObjects);
          const stroke = arc.color || layer.color || '#38bdf8';
          if (d) {
            routeArrowParts.push(
              `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-opacity="0.9" stroke-dasharray="6,3" />`
            );
          }
          const fromPt = projection(arc.from);
          const toPt = projection(arc.to);
          if (fromPt) {
            routeArrowParts.push(
              `<circle cx="${fromPt[0]}" cy="${fromPt[1]}" r="4" fill="${stroke}" />`
            );
          }
          if (toPt) {
            routeArrowParts.push(
              `<circle cx="${toPt[0]}" cy="${toPt[1]}" r="5.5" fill="${stroke}" stroke="#ffffff" stroke-width="1.5" />`
            );
          }
        }
        continue;
      }

      if (!layer.geojson) continue;
      const fc = normalizeFeatureCollection(layer.geojson);
      const { min, max } = extractNumericRange(fc, layer.property);

      if (!legendSpec && (layer.colorScale?.length ?? 0) >= 2 && layer.property) {
        legendSpec = {
          title: layer.legendLabel || layer.name || layer.property,
          colors: layer.colorScale!,
          min,
          max,
          unit: layer.unit || input.legend?.unit,
        };
      }

      for (const feature of fc.features) {
        const val = layer.property ? Number(feature.properties?.[layer.property] ?? min) : min;
        const featName = String(
          feature.properties?.name ??
            feature.properties?.title ??
            feature.properties?.id ??
            layer.name ??
            layer.id
        );
        const featValueStr =
          layer.property && Number.isFinite(val)
            ? `${val}${layer.unit ? ` ${layer.unit}` : ''}`
            : '';
        const hoverAttrs = `data-geo-name="${escapeXml(featName)}"${
          featValueStr ? ` data-geo-value="${escapeXml(featValueStr)}"` : ''
        }`;
        const color =
          layer.color ||
          resolveColorFromScale(layer.colorScale, Number.isFinite(val) ? val : min, min, max);

        if (layer.type === 'heatmap' && feature.geometry.type === 'Point') {
          const pt = projection(feature.geometry.coordinates as LngLat);
          if (!pt) continue;
          const t = max > min ? (val - min) / (max - min) : 0.6;
          const radius = 16 + t * 28;
          dataParts.push(
            `<circle ${hoverAttrs} cx="${pt[0]}" cy="${pt[1]}" r="${radius}" fill="url(#heatGlow)" />`
          );
          continue;
        }

        if (layer.type === 'circle' && feature.geometry.type === 'Point') {
          const pt = projection(feature.geometry.coordinates as LngLat);
          if (!pt) continue;
          const t = max > min ? (val - min) / (max - min) : 0.5;
          const radius = 5 + t * 13;
          dataParts.push(
            `<circle ${hoverAttrs} cx="${pt[0]}" cy="${pt[1]}" r="${radius}" fill="${color}" fill-opacity="${layer.opacity ?? 0.88}" stroke="#ffffff" stroke-width="1.5" />`
          );
          continue;
        }

        if (layer.type === 'weather' && feature.geometry.type === 'Point') {
          const pt = projection(feature.geometry.coordinates as LngLat);
          if (!pt) continue;
          const radius = 22;
          dataParts.push(
            `<circle ${hoverAttrs} cx="${pt[0]}" cy="${pt[1]}" r="${radius}" fill="${color}" fill-opacity="0.24" stroke="${color}" stroke-width="1.2" stroke-dasharray="4,3" />`
          );
          continue;
        }

        const d = pathGen(orientFeatureForD3(feature) as unknown as d3.GeoPermissibleObjects);
        if (!d) continue;

        if (layer.type === 'line') {
          dataParts.push(
            `<path ${hoverAttrs} d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-opacity="${layer.opacity ?? 0.92}" />`
          );
        } else if (layer.type === 'fill-extrusion') {
          dataParts.push(
            `<path ${hoverAttrs} d="${d}" fill="${color}" fill-opacity="${layer.opacity ?? 0.55}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.2" />`
          );
          // Isometric 3D column glyph projecting above district centroid
          const centroid = computeGeoCentroid({ type: 'FeatureCollection', features: [feature] });
          const cPt = centroid ? projection(centroid) : null;
          if (cPt && Number.isFinite(cPt[0]) && Number.isFinite(cPt[1])) {
            const t = max > min ? (val - min) / (max - min) : 0.6;
            const colH = 14 + t * 42;
            dataParts.push(
              `<rect ${hoverAttrs} x="${cPt[0] - 6}" y="${cPt[1] - colH}" width="12" height="${colH}" rx="2" fill="${color}" fill-opacity="0.92" stroke="#ffffff" stroke-width="1" />`
            );
          }
        } else {
          dataParts.push(
            `<path ${hoverAttrs} d="${d}" fill="${color}" fill-opacity="${layer.opacity ?? 0.65}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.2" />`
          );
        }
      }
    }

    // Routes
    const routePalette = ['#f59e0b', '#ec4899', '#06b6d4', '#a855f7', '#10b981'];
    (input.routes ?? []).forEach((route, idx) => {
      if (!route.coordinates || route.coordinates.length < 2) return;
      const line: GeoFeature = {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: route.coordinates },
      };
      const d = pathGen(line as unknown as d3.GeoPermissibleObjects);
      const stroke = route.color || routePalette[idx % routePalette.length];
      if (d) {
        routeArrowParts.push(
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-dasharray="7,4" />`
        );
      }
    });

    // Highlighted region
    if (input.highlightRegion?.geojson) {
      const fc = normalizeFeatureCollection(input.highlightRegion.geojson);
      const fill = input.highlightRegion.fillColor || '#3b82f6';
      const stroke = input.highlightRegion.strokeColor || '#60a5fa';
      for (const f of fc.features) {
        const d = pathGen(orientFeatureForD3(f) as unknown as d3.GeoPermissibleObjects);
        if (d) {
          dataParts.push(
            `<path d="${d}" fill="${fill}" fill-opacity="0.32" stroke="${stroke}" stroke-width="2.4" />`
          );
        }
      }
    }

    // Editorial pointer arrows attached to annotations (`arrowTo`)
    const pinParts: string[] = [];
    for (const ann of input.annotations ?? []) {
      if (!ann.arrowTo) continue;
      const fromPt = projection(ann.coordinates);
      const toPt = projection(ann.arrowTo);
      if (!fromPt || !toPt) continue;
      const midX = (fromPt[0] + toPt[0]) / 2;
      const midY = Math.min(fromPt[1], toPt[1]) - 22;
      const stroke = ann.color || '#38bdf8';
      routeArrowParts.push(
        `<path d="M ${fromPt[0]} ${fromPt[1]} Q ${midX} ${midY} ${toPt[0]} ${toPt[1]}" fill="none" stroke="${stroke}" stroke-width="1.8" marker-end="url(#geoArrow)" />`
      );
    }

    // Markers & Annotations
    const combinedPins = [
      ...(input.markers ?? []).map((m) => ({
        coordinates: m.coordinates,
        label: m.title,
        color:
          m.color ||
          (m.severity === 'high' || m.severity === 'critical'
            ? '#ef4444'
            : m.severity === 'medium'
              ? '#f59e0b'
              : '#3b82f6'),
        value: undefined as string | undefined,
      })),
      ...(input.annotations ?? []).map((a) => ({
        coordinates: a.coordinates,
        label: a.label,
        color: a.color || '#38bdf8',
        value: a.value,
      })),
    ];

    for (const pin of combinedPins) {
      const pt = projection(pin.coordinates);
      if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (pt[0] < -20 || pt[0] > width + 20 || pt[1] < -20 || pt[1] > height + 20) continue;

      const labelText = pin.value ? `${pin.label}: ${pin.value}` : pin.label;
      const boxWidth = Math.min(220, Math.max(68, labelText.length * 6.8 + 18));
      const toLeft = pt[0] > width - boxWidth - 24;
      const boxX = toLeft ? pt[0] - boxWidth - 10 : pt[0] + 10;

      pinParts.push(
        `<circle cx="${pt[0]}" cy="${pt[1]}" r="11" fill="${pin.color}" fill-opacity="0.22" />`
      );
      pinParts.push(
        `<circle cx="${pt[0]}" cy="${pt[1]}" r="5" fill="${pin.color}" stroke="#ffffff" stroke-width="1.5" data-geo-name="${escapeXml(pin.label)}"${pin.value ? ` data-geo-value="${escapeXml(pin.value)}"` : ''} />`
      );
      pinParts.push(
        `<rect x="${boxX}" y="${pt[1] - 12}" width="${boxWidth}" height="22" rx="6" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
      );
      pinParts.push(
        `<text x="${boxX + 9}" y="${pt[1] + 3}" font-size="11" font-weight="700" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(labelText)}</text>`
      );
    }

    const hudParts: string[] = [];

    // Scene / Title HUD
    if (input.sceneTitle || input.title || input.coordBadge) {
      const heading = input.timestamp
        ? `[${input.timestamp}] ${input.sceneTitle || input.title}`
        : input.sceneTitle || input.title || 'Geospatial Scene';
      const sub = input.sceneNarration || input.subtitle || input.coordBadge || '';
      const hudWidth = Math.min(
        width - 140,
        Math.max(240, Math.max(heading.length, sub.length) * 6.6 + 28)
      );
      const hudHeight = sub ? 54 : 34;
      hudParts.push(
        `<rect x="14" y="14" width="${hudWidth}" height="${hudHeight}" rx="10" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
      );
      hudParts.push(
        `<text x="26" y="34" font-size="13" font-weight="800" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(heading)}</text>`
      );
      if (sub) {
        hudParts.push(
          `<text x="26" y="53" font-size="11" fill="${mutedColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(sub.slice(0, 92))}</text>`
        );
      }
    }

    if (input.layerBadges && input.layerBadges.length > 0) {
      input.layerBadges.slice(0, 5).forEach((badge, idx) => {
        const bx = width - 168;
        const by = 52 + idx * 24;
        hudParts.push(
          `<rect x="${bx}" y="${by}" width="154" height="20" rx="5" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
        );
        hudParts.push(
          `<text x="${bx + 9}" y="${by + 14}" font-size="10" font-weight="600" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(badge)}</text>`
        );
      });
    }

    if (input.comparisonLabel) {
      const w = Math.min(width - 40, Math.max(120, input.comparisonLabel.length * 6.5 + 22));
      hudParts.push(
        `<rect x="14" y="${height - 42}" width="${w}" height="24" rx="6" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
      );
      hudParts.push(
        `<text x="24" y="${height - 26}" font-size="10.5" font-weight="600" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(input.comparisonLabel)}</text>`
      );
    }

    // Stats overlay KPI pills at bottom-left
    if (input.statsOverlay && input.statsOverlay.length > 0) {
      let xCursor = 14;
      for (const stat of input.statsOverlay.slice(0, 4)) {
        const text = `${stat.label}: ${stat.value}${stat.delta ? ` (${stat.delta})` : ''}`;
        const pillW = Math.max(100, text.length * 6.6 + 22);
        if (xCursor + pillW > width - 220) break;
        hudParts.push(
          `<rect x="${xCursor}" y="${height - 42}" width="${pillW}" height="28" rx="8" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
        );
        hudParts.push(
          `<text x="${xCursor + 11}" y="${height - 24}" font-size="11" font-weight="700" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(text)}</text>`
        );
        xCursor += pillW + 8;
      }
    }

    // Color Legend Ramp Card (bottom-right)
    const legendParts: string[] = [];
    if (legendSpec) {
      const gradStops = legendSpec.colors
        .map(
          (c, idx) =>
            `<stop offset="${Math.round((idx / (legendSpec!.colors.length - 1)) * 100)}%" stop-color="${escapeXml(c)}" />`
        )
        .join('');
      defs.push(
        `<linearGradient id="geoLegendGrad" x1="0%" y1="0%" x2="100%" y2="0%">${gradStops}</linearGradient>`
      );
      const lw = 196;
      const lx = width - lw - 14;
      const ly = height - 66;
      const unitSuffix = legendSpec.unit ? ` ${legendSpec.unit}` : '';
      const lTitle = input.legend?.title || legendSpec.title;
      legendParts.push(
        `<rect x="${lx}" y="${ly}" width="${lw}" height="52" rx="8" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
      );
      legendParts.push(
        `<text x="${lx + 10}" y="${ly + 16}" font-size="10" font-weight="700" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${escapeXml(lTitle.slice(0, 28))}</text>`
      );
      legendParts.push(
        `<rect x="${lx + 10}" y="${ly + 23}" width="${lw - 20}" height="8" rx="3" fill="url(#geoLegendGrad)" />`
      );
      legendParts.push(
        `<text x="${lx + 10}" y="${ly + 43}" font-size="9.5" fill="${mutedColor}" font-family="system-ui, -apple-system, sans-serif">${legendSpec.min.toLocaleString()}${escapeXml(unitSuffix)}</text>`
      );
      legendParts.push(
        `<text x="${lx + lw - 10}" y="${ly + 43}" text-anchor="end" font-size="9.5" fill="${mutedColor}" font-family="system-ui, -apple-system, sans-serif">${legendSpec.max.toLocaleString()}${escapeXml(unitSuffix)}</text>`
      );
    }

    // Dynamic Metric Scale Bar + North Arrow
    if (input.legend?.showScaleBar !== false && mode !== 'globe') {
      const centerPx = projection([camera.longitude, camera.latitude]);
      const eastPx = projection([Math.min(179, camera.longitude + 1), camera.latitude]);
      if (centerPx && eastPx) {
        const pxPerDeg = Math.hypot(eastPx[0] - centerPx[0], eastPx[1] - centerPx[1]);
        const kmPerDeg = distanceKm(
          [camera.longitude, camera.latitude],
          [Math.min(179, camera.longitude + 1), camera.latitude]
        );
        if (pxPerDeg > 0.5 && kmPerDeg > 0) {
          const pxPerKm = pxPerDeg / kmPerDeg;
          const targetKm =
            [5, 10, 25, 50, 100, 250, 500, 1000].find(
              (k) => k * pxPerKm >= 46 && k * pxPerKm <= 140
            ) ?? 100;
          const barW = Math.min(130, Math.max(36, Math.round(targetKm * pxPerKm)));
          const sx = width - barW - (legendSpec ? 224 : 18);
          const sy = height - 24;
          legendParts.push(
            `<rect x="${sx - 8}" y="${sy - 16}" width="${barW + 16}" height="26" rx="6" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
          );
          legendParts.push(
            `<path d="M ${sx} ${sy} L ${sx} ${sy + 4} L ${sx + barW} ${sy + 4} L ${sx + barW} ${sy}" fill="none" stroke="${textColor}" stroke-width="1.8" />`
          );
          legendParts.push(
            `<text x="${sx + barW / 2}" y="${sy - 3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${targetKm} km</text>`
          );
        }
      }
    }

    if (input.legend?.showNorthArrow !== false) {
      const nx = width - 30;
      const ny = typeof input.sceneCount === 'number' && input.sceneCount > 1 ? 62 : 30;
      legendParts.push(
        `<g transform="translate(${nx}, ${ny})"><circle r="13" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" /><polygon points="0,-8 4,3 0,1 -4,3" fill="#38bdf8" /><text y="9.5" text-anchor="middle" font-size="7" font-weight="800" fill="${textColor}" font-family="system-ui, sans-serif">N</text></g>`
      );
    }

    // Scene indicator badge at top-right
    if (
      typeof input.sceneIndex === 'number' &&
      typeof input.sceneCount === 'number' &&
      input.sceneCount > 1
    ) {
      const badgeText = `Scene ${input.sceneIndex + 1} / ${input.sceneCount}`;
      hudParts.push(
        `<rect x="${width - 114}" y="14" width="100" height="26" rx="8" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1" />`
      );
      hudParts.push(
        `<text x="${width - 64}" y="31" text-anchor="middle" font-size="11" font-weight="700" fill="${textColor}" font-family="system-ui, -apple-system, sans-serif">${badgeText}</text>`
      );
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" data-projection="${escapeXml(mode)}" style="background-color:${bgBottom};border-radius:12px;overflow:hidden;" role="img" aria-label="${escapeXml(input.title || input.sceneTitle || 'Geospatial Visualization')}">
      <defs>${defs.join('')}</defs>
      <g id="layer-backdrop">${backdropParts.join('\n')}</g>
      <g id="layer-graticule">${graticuleParts.join('\n')}</g>
      <g id="layer-landmass">${landParts.join('\n')}</g>
      <g id="layer-boundaries">${boundaryParts.join('\n')}</g>
      <g id="layer-data">${dataParts.join('\n')}</g>
      <g id="layer-routes-and-arrows">${routeArrowParts.join('\n')}</g>
      <g id="layer-markers-and-annotations">${pinParts.join('\n')}</g>
      <g id="layer-legend-and-scale">${legendParts.join('\n')}</g>
      <g id="layer-hud">${hudParts.join('\n')}</g>
    </svg>`;
  }
}
