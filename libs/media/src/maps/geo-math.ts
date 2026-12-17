import * as d3 from 'd3';

export type LngLat = [number, number];

export interface GeoFeature {
  type: 'Feature';
  id?: string | number;
  properties?: Record<string, unknown> | null;
  geometry: {
    type: string;
    coordinates: unknown;
  };
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

export interface GeoMetricsSummary {
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  totalLengthKm: number;
  totalAreaSqKm: number;
  bbox: [number, number, number, number] | null;
  centroid: LngLat | null;
}

const EARTH_RADIUS_KM = 6371.0088;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Great-circle Haversine distance in kilometers between two [lng, lat] points. */
export function distanceKm(a: LngLat, b: LngLat): number {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLat = lat2 - lat1;
  const dLon = toRad(b[0] - a[0]);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total great-circle length in kilometers of an ordered coordinate path. */
export function routeLengthKm(coordinates: LngLat[]): number {
  if (coordinates.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coordinates.length; i += 1) {
    total += distanceKm(coordinates[i - 1], coordinates[i]);
  }
  return Number(total.toFixed(3));
}

/** Initial compass bearing in degrees [0, 360) from point A to point B. */
export function bearingDegrees(a: LngLat, b: LngLat): number {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLon = toRad(b[0] - a[0]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Compute geodesic great-circle arc points between two [lng, lat] coordinates
 * using spherical linear interpolation (`d3.geoInterpolate`), suitable for flight
 * corridors, migration flows, and trade routes.
 */
export function buildGreatCircleArc(from: LngLat, to: LngLat, segments = 32): LngLat[] {
  const count = Math.max(2, Math.min(128, Math.floor(segments)));
  const interp = d3.geoInterpolate(from, to);
  const points: LngLat[] = [];
  for (let i = 0; i <= count; i += 1) {
    const pt = interp(i / count);
    points.push([Number(pt[0].toFixed(5)), Number(pt[1].toFixed(5))]);
  }
  return points;
}

/** Generate a geodesic circular buffer polygon around `[lng, lat]` at `radiusKm`. */
export function createBufferPolygon(center: LngLat, radiusKm: number, steps = 48): GeoFeature {
  const angularRadius = Math.max(0.01, radiusKm) / EARTH_RADIUS_KM;
  const lat1 = toRad(center[1]);
  const lon1 = toRad(center[0]);
  const ring: LngLat[] = [];
  const count = Math.max(12, Math.min(128, steps));

  for (let i = 0; i <= count; i += 1) {
    const brng = (2 * Math.PI * i) / count;
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angularRadius) +
        Math.cos(lat1) * Math.sin(angularRadius) * Math.cos(brng)
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(angularRadius) * Math.cos(lat1),
        Math.cos(angularRadius) - Math.sin(lat1) * Math.sin(lat2)
      );
    const normalizedLon = ((toDeg(lon2) + 540) % 360) - 180;
    ring.push([Number(normalizedLon.toFixed(5)), Number(toDeg(lat2).toFixed(5))]);
  }

  return {
    type: 'Feature',
    properties: { radiusKm, center },
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}

/** Normalize GeoJSON Polygon/MultiPolygon/FeatureCollection/Feature into a FeatureCollection. */
export function normalizeFeatureCollection(geojson: unknown): GeoFeatureCollection {
  if (!geojson || typeof geojson !== 'object') {
    return { type: 'FeatureCollection', features: [] };
  }
  const obj = geojson as Record<string, unknown>;
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    return {
      type: 'FeatureCollection',
      features: obj.features.filter((f): f is GeoFeature =>
        Boolean(f && typeof f === 'object' && (f as GeoFeature).geometry)
      ),
    };
  }
  if (obj.type === 'Feature' && obj.geometry) {
    return { type: 'FeatureCollection', features: [obj as unknown as GeoFeature] };
  }
  if (typeof obj.type === 'string' && obj.coordinates !== undefined) {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: obj.type, coordinates: obj.coordinates },
        },
      ],
    };
  }
  return { type: 'FeatureCollection', features: [] };
}

/** Spherical polygon area in square kilometers using `d3.geoArea`. */
export function polygonAreaSqKm(geojson: unknown): number {
  const fc = normalizeFeatureCollection(geojson);
  if (fc.features.length === 0) return 0;

  let steradians = 0;
  for (const feature of fc.features) {
    const type = feature.geometry?.type;
    if (type !== 'Polygon' && type !== 'MultiPolygon') continue;
    const rawArea = d3.geoArea(feature as unknown as d3.GeoPermissibleObjects);
    if (Number.isFinite(rawArea)) {
      // Handle CW vs CCW GeoJSON winding order cleanly so polygons never exceed hemisphere unexpectedly
      const normalized = rawArea > 2 * Math.PI ? 4 * Math.PI - rawArea : rawArea;
      steradians += Math.max(0, normalized);
    }
  }
  return Number((steradians * EARTH_RADIUS_KM * EARTH_RADIUS_KM).toFixed(2));
}

function collectAllCoordinates(geojson: unknown): LngLat[] {
  const fc = normalizeFeatureCollection(geojson);
  const coords: LngLat[] = [];
  const collect = (node: unknown) => {
    if (!Array.isArray(node)) return;
    if (
      node.length >= 2 &&
      typeof node[0] === 'number' &&
      typeof node[1] === 'number' &&
      Number.isFinite(node[0]) &&
      Number.isFinite(node[1])
    ) {
      coords.push([node[0], node[1]]);
      return;
    }
    for (const child of node) collect(child);
  };
  for (const feature of fc.features) {
    collect(feature.geometry?.coordinates);
  }
  return coords;
}

/** Compute bounding box `[minLng, minLat, maxLng, maxLat]` from any GeoJSON or coordinate list. */
export function computeGeoBbox(geojson: unknown): [number, number, number, number] | null {
  const coords = collectAllCoordinates(geojson);
  if (coords.length === 0) return null;

  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  for (const [lng, lat] of coords) {
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

/** Compute centroid `[lng, lat]` of a GeoJSON geometry or collection. */
export function computeGeoCentroid(geojson: unknown): LngLat | null {
  const fc = normalizeFeatureCollection(geojson);
  if (fc.features.length === 0) return null;
  const pt = d3.geoCentroid(fc as unknown as d3.GeoPermissibleObjects);
  if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
    const box = computeGeoBbox(fc);
    return box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : null;
  }
  return [Number(pt[0].toFixed(5)), Number(pt[1].toFixed(5))];
}

/** Ray-casting point-in-polygon check for `[lng, lat]` inside a single ring. */
export function pointInRing(point: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Compute a convex hull polygon (GeoJSON Feature) from coordinates or any GeoJSON input. */
export function convexHullFeature(input: LngLat[] | unknown): GeoFeature | null {
  const points: LngLat[] = Array.isArray(input)
    ? (input as LngLat[])
    : collectAllCoordinates(input);
  if (points.length < 3) return null;
  const hull = d3.polygonHull(points);
  if (!hull || hull.length < 3) return null;
  const ring = [...hull, hull[0]];
  return {
    type: 'Feature',
    properties: { kind: 'convex_hull', pointCount: points.length },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

/** Summarize feature counts, length, area, bounding box, and centroid for any GeoJSON. */
export function analyzeGeoJson(geojson: unknown): GeoMetricsSummary {
  const fc = normalizeFeatureCollection(geojson);
  let pointCount = 0;
  let lineCount = 0;
  let polygonCount = 0;
  let totalLengthKm = 0;

  for (const feature of fc.features) {
    const geom = feature.geometry;
    if (!geom) continue;
    if (geom.type === 'Point') pointCount += 1;
    else if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates)) {
      pointCount += geom.coordinates.length;
    } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
      lineCount += 1;
      totalLengthKm += routeLengthKm(geom.coordinates as LngLat[]);
    } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
      lineCount += geom.coordinates.length;
      for (const line of geom.coordinates as LngLat[][]) {
        totalLengthKm += routeLengthKm(line);
      }
    } else if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      polygonCount += 1;
    }
  }

  return {
    featureCount: fc.features.length,
    pointCount,
    lineCount,
    polygonCount,
    totalLengthKm: Number(totalLengthKm.toFixed(3)),
    totalAreaSqKm: polygonAreaSqKm(fc),
    bbox: computeGeoBbox(fc),
    centroid: computeGeoCentroid(fc),
  };
}
