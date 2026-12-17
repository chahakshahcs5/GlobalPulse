import type { MapBlock } from '@ai-news/schemas';
import { GeoSvgRenderer } from './geo-svg-renderer';
import type { GeoAnnotation, GeoLayer } from './geo-visualization';

export interface MapLibreConfig {
  container: string;
  style: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
  interactive: boolean;
  markers?: Array<{
    coordinates: [number, number];
    title: string;
    description?: string;
  }>;
}

export class MapRenderer {
  /**
   * Generates production MapLibre GL configuration options from a structured MapBlock.
   */
  static buildMapLibreOptions(
    mapData: MapBlock['data'],
    containerId = 'map-container'
  ): MapLibreConfig {
    const styleUrls: Record<string, string> = {
      dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
      light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
      satellite: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
      streets: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
    };

    const centerCoords = parseCoordinates(mapData.center) || [0, 20];
    const markers = (mapData.markers || [])
      .map((m) => {
        const coords = parseCoordinates(
          (m as unknown as { coordinates?: unknown }).coordinates || m
        );
        if (!coords) return null;
        return {
          coordinates: coords,
          title: m.title || (m as unknown as { label?: string }).label || 'Marker',
          description: m.description,
        };
      })
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    return {
      container: containerId,
      style: styleUrls[mapData.style] || styleUrls.dark,
      center: centerCoords,
      zoom: mapData.zoom || 2,
      interactive: true,
      markers,
    };
  }

  /**
   * Renders a vector SVG map representation (used for headless preview, server-side rendering, 2D cartography, and fallback).
   */
  static renderSvgFallback(
    mapData: MapBlock['data'],
    width = 800,
    height = 450,
    theme: 'dark' | 'light' = 'dark'
  ): string {
    const center = parseCoordinates(mapData.center) ?? [15, 20];
    const lat = center[1];
    const lng = center[0];
    const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
    const lngStr = `${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`;
    const zoomLevel = mapData.zoom ?? 2;
    const coordLabel = `Coordinates: ${latStr}, ${lngStr} | Zoom: ${zoomLevel}x`;
    const extraAnnotations = (mapData as { annotations?: GeoAnnotation[] }).annotations;
    const layerBadges = (mapData.layers ?? []).map((l) => `${l.id} (${l.type})`);

    return GeoSvgRenderer.render(
      {
        title: mapData.title,
        style: mapData.style,
        projection: mapData.projection ?? 'mercator',
        camera: {
          longitude: center[0],
          latitude: center[1],
          zoom: mapData.zoom,
          pitch: mapData.pitch,
          bearing: mapData.bearing,
        },
        layers: (mapData.layers ?? []).map((l): GeoLayer => ({
          id: l.id,
          type: l.type,
          geojson: l.geojson,
          property: l.property,
          colorScale: l.colorScale,
        })),
        markers: (mapData.markers ?? []).map((m) => ({
          coordinates: m.coordinates,
          title: m.title,
          description: m.description,
          severity: m.severity,
        })),
        routes: (mapData.routes ?? []).map((r) => ({
          id: r.id,
          name: r.name,
          coordinates: r.coordinates,
        })),
        annotations: extraAnnotations,
        legend: mapData.legend,
        coordBadge: coordLabel,
        layerBadges,
        comparisonLabel:
          mapData.comparisonRegionIds && mapData.comparisonRegionIds.length > 0
            ? `Comparing: ${mapData.comparisonRegionIds.join(', ')}`
            : undefined,
      },
      { width, height, theme }
    );
  }
}

function parseCoordinates(input: unknown): [number, number] | null {
  if (!input) return null;
  if (Array.isArray(input) && input.length >= 2) {
    const lng = Number(input[0]);
    const lat = Number(input[1]);
    if (!isNaN(lng) && !isNaN(lat)) return [lng, lat];
  }
  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (obj.coordinates) {
      const nested = parseCoordinates(obj.coordinates);
      if (nested) return nested;
    }
    const lng = Number(obj.lng ?? obj.longitude ?? obj.lon ?? obj.x);
    const lat = Number(obj.lat ?? obj.latitude ?? obj.y);
    if (!isNaN(lng) && !isNaN(lat)) return [lng, lat];
  }
  return null;
}
