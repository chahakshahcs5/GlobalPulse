import { feature } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-110m.json';
import landAtlas from 'world-atlas/land-110m.json';
import type { GeoFeature, GeoFeatureCollection } from './geo-math';

type TopoInput = Parameters<typeof feature>[0];
type TopoObject = Parameters<typeof feature>[1];

let cachedLand: GeoFeatureCollection | null = null;
let cachedCountries: GeoFeatureCollection | null = null;

/**
 * High-precision Natural Earth 110m world land polygons (coastlines, continents, islands).
 */
export function getNaturalEarthLandGeoJson(): GeoFeatureCollection {
  if (cachedLand) return cachedLand;
  const topo = landAtlas as unknown as TopoInput & { objects: Record<string, TopoObject> };
  const landObj = topo.objects.land;
  const fc = feature(topo, landObj) as unknown as { features?: GeoFeature[] };
  cachedLand = {
    type: 'FeatureCollection',
    features: Array.isArray(fc.features) ? fc.features.filter((f) => Boolean(f?.geometry)) : [],
  };
  return cachedLand;
}

/**
 * Natural Earth 110m sovereign country boundaries with names and numeric IDs.
 */
export function getNaturalEarthCountriesGeoJson(): GeoFeatureCollection {
  if (cachedCountries) return cachedCountries;
  const topo = countriesAtlas as unknown as TopoInput & { objects: Record<string, TopoObject> };
  const countriesObj = topo.objects.countries;
  const fc = feature(topo, countriesObj) as unknown as { features?: GeoFeature[] };
  cachedCountries = {
    type: 'FeatureCollection',
    features: Array.isArray(fc.features) ? fc.features.filter((f) => Boolean(f?.geometry)) : [],
  };
  return cachedCountries;
}
