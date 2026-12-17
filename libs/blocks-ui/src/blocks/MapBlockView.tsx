'use client';

import React from 'react';
import type { MapBlock } from '@ai-news/schemas';
import { buildMapConfig, MapRenderer } from '@ai-news/media';
import { Atlas2DSvgView } from './geo/Atlas2DSvgView';
import { MapCanvas } from './MapCanvas';

function collectCoordsFromGeoJson(geojson: unknown, out: Array<[number, number]>): void {
  if (!geojson || typeof geojson !== 'object') return;
  const g = geojson as {
    type?: string;
    features?: unknown[];
    geometry?: unknown;
    coordinates?: unknown;
  };
  if (g.type === 'FeatureCollection' && Array.isArray(g.features)) {
    for (const f of g.features) collectCoordsFromGeoJson(f, out);
    return;
  }
  if (g.type === 'Feature' && g.geometry) {
    collectCoordsFromGeoJson(g.geometry, out);
    return;
  }
  if (Array.isArray(g.coordinates)) {
    const walk = (arr: unknown[]) => {
      if (arr.length >= 2 && typeof arr[0] === 'number' && typeof arr[1] === 'number') {
        out.push([arr[0], arr[1]]);
        return;
      }
      for (const item of arr) {
        if (Array.isArray(item)) walk(item);
      }
    };
    walk(g.coordinates);
  }
}

/**
 * A map.
 *
 * The map is drawn by a real map engine, on real tiles, with the story's
 * own layers, routes and marks on top of it. The reader can move it, zoom
 * it, turn it and tilt it.
 *
 * Where a map cannot be drawn — a browser without WebGL, a page printed to
 * paper, a reader with the pictures turned off — the block falls back to the
 * drawn map rather than showing an empty frame.
 */
export const MapBlockView: React.FC<{
  data: MapBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'light' }) => {
  const {
    title,
    mapType,
    center,
    zoom,
    style,
    projection,
    pitch,
    bearing,
    interactive,
    cluster,
    showControls,
    fitToMarkers,
    minZoom,
    maxZoom,
    markers,
    layers,
    routes,
    comparisonRegionIds,
    legend,
    sourceAttribution,
    methodology,
    lastUpdated,
  } = data;

  const isNonMercator2d =
    projection === 'natural_earth' ||
    projection === 'equal_earth' ||
    projection === 'equirectangular';
  const [fallback, setFallback] = React.useState<string | null>(null);

  const config = React.useMemo(
    () =>
      buildMapConfig(
        {
          title,
          mapType,
          center,
          zoom,
          style,
          markers,
          layers,
          routes,
          legend,
        } as MapBlock['data'],
        {
          interactive,
          showControls,
          projection,
          flat2d:
            projection !== 'globe' &&
            !pitch &&
            !data.buildings3d &&
            !(data.terrainExaggeration && data.terrainExaggeration > 0),
          pitch,
          bearing,
          minZoom,
          maxZoom,
          cluster,
          fitToMarkers,
        }
      ),
    [
      title,
      mapType,
      center,
      zoom,
      style,
      markers,
      layers,
      routes,
      legend,
      interactive,
      showControls,
      projection,
      pitch,
      bearing,
      minZoom,
      maxZoom,
      cluster,
      fitToMarkers,
      data.buildings3d,
      data.terrainExaggeration,
    ]
  );

  const fallbackSvg = React.useMemo(
    () => MapRenderer.renderSvgFallback(data, 800, 440, theme),
    [data, theme]
  );

  /*
   * The marks and the bounds they make are kept as they are, so the map is
   * not rebuilt every time the block is drawn.
   */
  const drawnMarkers = React.useMemo(
    () => (cluster ? [] : config.markers),
    [cluster, config.markers]
  );
  const drawnBounds = React.useMemo(() => {
    if (!fitToMarkers) return undefined;
    const coords: Array<[number, number]> = config.markers.map((m) => m.coordinates);
    for (const r of routes ?? []) {
      for (const c of r.coordinates ?? []) coords.push(c);
    }
    for (const l of layers ?? []) {
      collectCoordsFromGeoJson(l.geojson, coords);
    }
    return coords.length >= 2 ? coords : undefined;
  }, [fitToMarkers, config.markers, routes, layers]);

  const handleDownloadSvg = () => {
    const blob = new Blob([fallbackSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(title || 'map-2d').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <figure className="my-8 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
      {(title || isNonMercator2d) && (
        <figcaption className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            {title && (
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h3>
            )}
            {mapType && (
              <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {mapType === 'points'
                  ? 'Points'
                  : mapType === 'choropleth'
                    ? 'Choropleth'
                    : mapType === 'heatmap'
                      ? 'Heatmap'
                      : mapType === 'route'
                        ? 'Route'
                        : 'Comparison'}
                {projection ? ` · ${projection.replace(/_/g, ' ')}` : ' · 2D'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            SVG
          </button>
        </figcaption>
      )}

      {isNonMercator2d ? (
        <Atlas2DSvgView
          svgMarkup={fallbackSvg}
          height={460}
          theme={theme === 'dark' ? 'dark' : 'light'}
        />
      ) : fallback ? (
        <div className="p-3">
          <div dangerouslySetInnerHTML={{ __html: fallbackSvg }} />
          <p className="px-2 py-2 text-[11px] text-slate-500 dark:text-slate-400">
            The interactive map could not be drawn here, so the map is shown as a picture.
          </p>
        </div>
      ) : (
        <MapCanvas
          config={config}
          layers={config.layers}
          markers={drawnMarkers}
          routes={config.routes}
          buildings3d={data.buildings3d}
          fallbackSvg={fallbackSvg}
          fitTo={drawnBounds}
          height={460}
          onFallback={setFallback}
        />
      )}

      {comparisonRegionIds && comparisonRegionIds.length > 0 && (
        <p className="px-5 pt-3 text-xs text-slate-600 dark:text-slate-400">
          Comparing: {comparisonRegionIds.join(', ')}
        </p>
      )}

      <footer className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
        <p>
          Basemap: {config.basemap.label}. {config.attribution}.
        </p>
        {sourceAttribution && <p>Source: {sourceAttribution}</p>}
        {methodology && <p>Methodology: {methodology}</p>}
        {lastUpdated && <p>Last updated: {lastUpdated}</p>}
      </footer>
    </figure>
  );
};
