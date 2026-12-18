import { createBufferPolygon, computeGeoBbox, computeGeoCentroid } from './geo-math';
import type { GeoFeature, GeoFeatureCollection } from './geo-math';
import { getNaturalEarthCountriesGeoJson } from './natural-earth';

const REGION_ALIASES: Record<string, string> = {
  us: 'United States of America',
  usa: 'United States of America',
  'united states': 'United States of America',
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  gbr: 'United Kingdom',
  greatbritain: 'United Kingdom',
  in: 'India',
  ind: 'India',
  cn: 'China',
  chn: 'China',
  de: 'Germany',
  deu: 'Germany',
  fr: 'France',
  fra: 'France',
  jp: 'Japan',
  jpn: 'Japan',
  br: 'Brazil',
  bra: 'Brazil',
  ca: 'Canada',
  can: 'Canada',
  au: 'Australia',
  aus: 'Australia',
  ru: 'Russia',
  rus: 'Russia',
  kr: 'South Korea',
  kor: 'South Korea',
  'korea south': 'South Korea',
  ae: 'United Arab Emirates',
  uae: 'United Arab Emirates',
  sa: 'Saudi Arabia',
  sau: 'Saudi Arabia',
  za: 'South Africa',
  zaf: 'South Africa',
  ng: 'Nigeria',
  nga: 'Nigeria',
  eg: 'Egypt',
  egy: 'Egypt',
  id: 'Indonesia',
  idn: 'Indonesia',
  mx: 'Mexico',
  mex: 'Mexico',
  it: 'Italy',
  ita: 'Italy',
  es: 'Spain',
  esp: 'Spain',
  sg: 'Singapore',
  sgp: 'Singapore',
  il: 'Israel',
  isr: 'Israel',
  tr: 'Turkey',
  tur: 'Turkey',
  turkiye: 'Turkey',
  ua: 'Ukraine',
  ukr: 'Ukraine',
  pl: 'Poland',
  pol: 'Poland',
  nl: 'Netherlands',
  nld: 'Netherlands',
  se: 'Sweden',
  swe: 'Sweden',
  ch: 'Switzerland',
  che: 'Switzerland',
  no: 'Norway',
  nor: 'Norway',
};

function normalizeRegionToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/[.']/g, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
}

function parseCsvRows(csv: string): Array<Record<string, unknown>> {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]);
  const rows: Array<Record<string, unknown>> = [];
  for (let r = 1; r < lines.length; r += 1) {
    const vals = splitCsvLine(lines[r]);
    const row: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const raw = vals[c] ?? '';
      const num = Number(raw);
      row[headers[c]] = raw !== '' && Number.isFinite(num) ? num : raw;
    }
    rows.push(row);
  }
  return rows;
}

export interface TabularGeoJoinInput {
  rows?: Array<Record<string, unknown>>;
  csv?: string;
  regionKey?: string;
  valueKey?: string;
  latKey?: string;
  lngKey?: string;
  propertyName?: string;
  pointBufferKm?: number;
  colorPalette?: string[];
}

export interface TabularGeoJoinResult {
  geojson: GeoFeatureCollection;
  propertyName: string;
  matchedCount: number;
  unmatchedRegions: string[];
  minValue: number;
  maxValue: number;
  suggestedColorScale: string[];
  suggestedCamera: {
    longitude: number;
    latitude: number;
    zoom: number;
  };
  bbox: [number, number, number, number] | null;
}

/**
 * Joins raw tabular datasets (`[{ region: "India", score: 82 }]` or CSV text) against
 * bundled Natural Earth administrative country boundaries (or creates geospatial
 * coordinate circles when `latKey`/`lngKey` are provided), returning a ready-to-render
 * GeoJSON FeatureCollection plus choropleth colorScale & camera suggestions.
 */
export function joinTabularToGeoJson(input: TabularGeoJoinInput): TabularGeoJoinResult {
  const rawRows =
    Array.isArray(input.rows) && input.rows.length > 0
      ? input.rows
      : input.csv
        ? parseCsvRows(input.csv)
        : [];

  const propertyName = input.propertyName || input.valueKey || 'value';
  const regionKey =
    input.regionKey ||
    Object.keys(rawRows[0] ?? {}).find((k) =>
      /^(region|country|state|name|location|code|iso)$/i.test(k)
    ) ||
    'region';
  const valueKey =
    input.valueKey ||
    Object.keys(rawRows[0] ?? {}).find(
      (k) => k !== regionKey && k !== input.latKey && k !== input.lngKey
    ) ||
    'value';
  const latKey =
    input.latKey || Object.keys(rawRows[0] ?? {}).find((k) => /^(lat|latitude)$/i.test(k));
  const lngKey =
    input.lngKey || Object.keys(rawRows[0] ?? {}).find((k) => /^(lng|lon|longitude)$/i.test(k));

  const countries = getNaturalEarthCountriesGeoJson();
  const byName = new Map<string, GeoFeature>();
  for (const f of countries.features) {
    const cname = f.properties?.name;
    if (typeof cname === 'string') {
      byName.set(normalizeRegionToken(cname), f);
    }
    if (f.id !== undefined) {
      byName.set(String(f.id).toLowerCase(), f);
    }
  }

  const joinedFeatures: GeoFeature[] = [];
  const unmatchedRegions: string[] = [];
  let minValue = Number.POSITIVE_INFINITY;
  let maxValue = Number.NEGATIVE_INFINITY;

  for (const row of rawRows) {
    const rawRegion = String(row[regionKey] ?? '').trim();
    const numVal = Number(row[valueKey]);
    const numericValue = Number.isFinite(numVal) ? numVal : 0;

    let matchedFeature: GeoFeature | undefined;
    if (rawRegion) {
      const normalized = normalizeRegionToken(rawRegion);
      const aliased = REGION_ALIASES[normalized] ?? REGION_ALIASES[normalized.replace(/\s+/g, '')];
      matchedFeature =
        byName.get(normalized) ?? (aliased ? byName.get(normalizeRegionToken(aliased)) : undefined);
    }

    if (matchedFeature) {
      const clone: GeoFeature = structuredClone(matchedFeature);
      clone.properties = {
        ...row,
        ...(clone.properties ?? {}),
        name: String(clone.properties?.name ?? rawRegion),
        [propertyName]: numericValue,
      };
      joinedFeatures.push(clone);
      if (numericValue < minValue) minValue = numericValue;
      if (numericValue > maxValue) maxValue = numericValue;
      continue;
    }

    if (latKey && lngKey) {
      const lat = Number(row[latKey]);
      const lng = Number(row[lngKey]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const poly = createBufferPolygon([lng, lat], input.pointBufferKm ?? 80, 16);
        joinedFeatures.push({
          type: 'Feature',
          properties: {
            ...row,
            name: rawRegion || `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
            [propertyName]: numericValue,
          },
          geometry: poly.geometry,
        });
        if (numericValue < minValue) minValue = numericValue;
        if (numericValue > maxValue) maxValue = numericValue;
        continue;
      }
    }

    if (rawRegion) unmatchedRegions.push(rawRegion);
  }

  if (!Number.isFinite(minValue)) minValue = 0;
  if (!Number.isFinite(maxValue)) maxValue = 100;

  const geojson: GeoFeatureCollection = {
    type: 'FeatureCollection',
    features: joinedFeatures,
  };
  const bbox = computeGeoBbox(geojson);
  const centroid = computeGeoCentroid(geojson);
  const palette =
    input.colorPalette && input.colorPalette.length >= 2
      ? input.colorPalette
      : ['#0ea5e9', '#f59e0b', '#dc2626'];
  const spanLng = bbox ? Math.abs(bbox[2] - bbox[0]) : 180;
  const suggestedZoom =
    spanLng > 150 ? 1.5 : spanLng > 80 ? 2.4 : spanLng > 30 ? 3.8 : spanLng > 8 ? 5.2 : 7.0;

  return {
    geojson,
    propertyName,
    matchedCount: joinedFeatures.length,
    unmatchedRegions,
    minValue,
    maxValue,
    suggestedColorScale: palette,
    suggestedCamera: {
      longitude: centroid ? Number(centroid[0].toFixed(2)) : 15,
      latitude: centroid ? Number(centroid[1].toFixed(2)) : 20,
      zoom: suggestedZoom,
    },
    bbox,
  };
}
