'use client';

import React from 'react';
import type { MapConfig, LayerSpec, MarkerSpec, RouteSpec } from '@ai-news/media';
import { buildNaturalEarthFallbackStyle, buildRasterStyle } from '@ai-news/media';
import 'maplibre-gl/dist/maplibre-gl.css';
import { configureMapLibreWorker, isLightBasemapLabel } from './geo/maplibre-worker';

/**
 * The map itself.
 *
 * MapLibre is a large library and a story without a map never needs it, so
 * it is loaded only when a map is on the page. Until it has loaded, and
 * whenever it cannot load at all, the caller is told so and can draw
 * something else.
 *
 * The map is built once and then kept: the things drawn on it are updated in
 * place, so a reader who has panned the map does not lose their view when a
 * value changes.
 */

export interface MapCanvasProps {
  config: MapConfig;
  /** The layers to draw over the basemap. */
  layers?: LayerSpec[];
  /** The marks to place on the map. */
  markers?: MarkerSpec[];
  /** Polyline routes to draw over the basemap. */
  routes?: RouteSpec[];
  /** Whether to extrude OpenMapTiles vector buildings when zoomed in. */
  buildings3d?: boolean;
  /** Vector SVG shown cleanly until WebGL / MapLibre finishes mounting. */
  fallbackSvg?: string;
  /**
   * Points the map owns, which change as the block runs.
   *
   * The animated map hands the engine a new set of points for each frame,
   * and the engine redraws them without the map being rebuilt.
   */
  points?: Record<string, unknown>;
  /** Where the camera should look.
   *
   * The map moves to these bounds when they change, which is how the
   * animated map follows a situation as it spreads.
   */
  fitTo?: Array<[number, number]>;
  /** The closest the fit-to-bounds camera may go. */
  maxFitZoom?: number;
  /** How much the land is raised, when the scene has terrain. */
  terrainExaggeration?: number;
  /** The source of the terrain, when the scene has any. */
  terrainSource?: Record<string, unknown>;
  /** Called when the map has loaded and can be drawn on. */
  onReady?: (map: unknown) => void;
  /** Called when the map cannot be drawn, so the caller can fall back. */
  onFallback?: (reason: string) => void;
  /** The class name on the container, for the caller's own styling. */
  className?: string;
  /** The height of the map. */
  height?: number;
}

/** A marker's element, with its name beside it. */
function markerElement(marker: MarkerSpec): HTMLElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.setAttribute('aria-label', marker.title);
  element.style.cssText = [
    'width:28px',
    'height:28px',
    'border-radius:50% 50% 50% 0',
    'transform:rotate(-45deg)',
    `background:${marker.color}`,
    'border:2px solid #ffffff',
    'box-shadow:0 2px 6px rgba(0,0,0,0.35)',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'cursor:pointer',
    'padding:0',
    'position:relative',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'transform:rotate(45deg)',
    'width:8px',
    'height:8px',
    'border-radius:50%',
    'background:#ffffff',
  ].join(';');
  element.appendChild(dot);

  const label = document.createElement('span');
  label.textContent = marker.title;
  label.style.cssText = [
    'position:absolute',
    'left:30px',
    'top:6px',
    'transform:rotate(45deg)',
    'transform-origin:left center',
    'white-space:nowrap',
    'font:600 11px system-ui, sans-serif',
    'color:#0f172a',
    'background:rgba(255,255,255,0.92)',
    'border:1px solid rgba(0,0,0,0.12)',
    'border-radius:6px',
    'padding:2px 6px',
    'pointer-events:none',
  ].join(';');
  element.appendChild(label);

  return element;
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
  config,
  layers,
  markers,
  routes,
  buildings3d,
  fallbackSvg,
  points,
  fitTo,
  maxFitZoom = 12,
  terrainExaggeration,
  terrainSource,
  onReady,
  onFallback,
  className,
  height = 460,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<import('maplibre-gl').Map | null>(null);
  const engineRef = React.useRef<typeof import('maplibre-gl') | null>(null);
  const markersRef = React.useRef<Array<{ remove: () => void }>>([]);
  const onReadyRef = React.useRef(onReady);
  const onFallbackRef = React.useRef(onFallback);
  const basemapRef = React.useRef(config.basemap);
  const [ready, setReady] = React.useState(false);
  const [styleVersion, setStyleVersion] = React.useState(0);

  React.useEffect(() => {
    onReadyRef.current = onReady;
    onFallbackRef.current = onFallback;
    basemapRef.current = config.basemap;
  }, [onReady, onFallback, config.basemap]);

  /**
   * The map is built from the settings that change what the map *is*, not
   * from the things drawn on it. The layers and the marks are updated in
   * place, so a reader who has moved the map does not lose their view.
   * Depend on primitive values so re-renders with fresh array/object
   * references do not destroy and rebuild the WebGL context.
   */
  const {
    styleUrl,
    basemap,
    center,
    zoom,
    pitch,
    bearing,
    minZoom,
    maxZoom,
    interactive,
    showControls,
    projection,
    flat2d,
  } = config;

  const centerLng = center[0];
  const centerLat = center[1];
  const basemapStyleUrl = styleUrl ?? basemap.styleUrl ?? '';
  const basemapTilesKey = basemap.tiles?.join('|') ?? '';
  const basemapLabel = basemap.label;
  const basemapGlobe = basemap.globe;

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let isLoaded = false;
    let fallbackStyleApplied = false;
    let controlsAdded = false;
    let styleTimeoutTimer: number | null = null;
    let hardTimeoutTimer: number | null = null;

    const clearTimers = () => {
      if (styleTimeoutTimer !== null) {
        window.clearTimeout(styleTimeoutTimer);
        styleTimeoutTimer = null;
      }
      if (hardTimeoutTimer !== null) {
        window.clearTimeout(hardTimeoutTimer);
        hardTimeoutTimer = null;
      }
    };

    const start = async () => {
      let engine: typeof import('maplibre-gl');
      try {
        engine = await import('maplibre-gl');
      } catch {
        if (!cancelled) onFallbackRef.current?.('The map library could not be loaded.');
        return;
      }
      if (cancelled) return;
      engineRef.current = engine;
      configureMapLibreWorker(engine);

      // A browser without WebGL cannot draw a map at all.
      const supportsWebGl = (() => {
        try {
          const canvas = document.createElement('canvas');
          return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
        } catch {
          return false;
        }
      })();
      if (!supportsWebGl) {
        if (!cancelled) onFallbackRef.current?.('This browser cannot draw a map.');
        return;
      }

      const currentBasemap = basemapRef.current;
      const style = (basemapStyleUrl ? basemapStyleUrl : buildRasterStyle(currentBasemap)) as
        string | import('maplibre-gl').StyleSpecification;

      let map: import('maplibre-gl').Map;
      try {
        map = new engine.Map({
          container,
          style,
          center: [centerLng, centerLat],
          zoom,
          pitch,
          bearing,
          minZoom,
          maxZoom,
          interactive,
          attributionControl: false,
          dragRotate: interactive && !flat2d,
          touchPitch: interactive && !flat2d,
          touchZoomRotate: interactive,
          canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
        });
      } catch {
        if (!cancelled) onFallbackRef.current?.('The map could not be started.');
        return;
      }

      mapRef.current = map;

      const finishLoad = () => {
        if (cancelled || isLoaded) return;
        isLoaded = true;
        clearTimers();

        if (projection === 'globe' && basemapGlobe) {
          try {
            map.setProjection({ type: 'globe' });
          } catch {
            // A basemap that cannot be a globe simply stays flat.
          }
        }

        if (showControls && !controlsAdded) {
          controlsAdded = true;
          map.addControl(new engine.NavigationControl({ visualizePitch: true }), 'top-right');
          map.addControl(new engine.ScaleControl({ unit: 'metric' }), 'bottom-left');
          map.addControl(new engine.AttributionControl({ compact: true }), 'bottom-right');
        }

        setReady(true);
        setStyleVersion((v) => v + 1);
        onReadyRef.current?.(map);
      };

      const applyOfflineFallbackStyle = (reason: string) => {
        if (cancelled || fallbackStyleApplied) {
          if (!cancelled && !isLoaded) {
            clearTimers();
            onFallbackRef.current?.(reason);
          }
          return;
        }
        fallbackStyleApplied = true;
        try {
          const fallbackTheme = isLightBasemapLabel(basemapLabel) ? 'light' : 'dark';
          map.setStyle(
            buildNaturalEarthFallbackStyle(
              fallbackTheme
            ) as import('maplibre-gl').StyleSpecification
          );
          map.once('style.load', () => {
            if (!cancelled) {
              finishLoad();
              setStyleVersion((v) => v + 1);
            }
          });
        } catch {
          clearTimers();
          onFallbackRef.current?.(reason);
        }
      };

      map.on('load', finishLoad);

      map.on('error', (event) => {
        if (cancelled) return;
        const error = (event as { error?: { message?: string } }).error;
        const msg = error?.message ?? '';
        // Once loaded, ignore individual missing tiles.
        if (isLoaded) return;
        if (/style|json|glyphs|sprite|failed to fetch|network|cors|worker|abort/i.test(msg)) {
          applyOfflineFallbackStyle(msg || 'Map style failed to load');
        }
      });

      // Avoid hanging indefinitely on "Loading map…" when remote styles or workers stall.
      styleTimeoutTimer = window.setTimeout(() => {
        if (!cancelled && !isLoaded) {
          applyOfflineFallbackStyle('Map style timed out.');
        }
      }, 6000);

      hardTimeoutTimer = window.setTimeout(() => {
        if (!cancelled && !isLoaded) {
          onFallbackRef.current?.('Map took too long to load.');
        }
      }, 10000);
    };

    void start();

    return () => {
      cancelled = true;
      clearTimers();
      setReady(false);
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      engineRef.current = null;
    };
  }, [
    basemapStyleUrl,
    basemapTilesKey,
    basemapLabel,
    basemapGlobe,
    centerLng,
    centerLat,
    zoom,
    pitch,
    bearing,
    minZoom,
    maxZoom,
    interactive,
    showControls,
    projection,
    flat2d,
  ]);

  /** The story's own layers, drawn over the basemap. */
  React.useEffect(() => {
    const map = mapRef.current;
    const engine = engineRef.current;
    if (!ready || !map || !engine || !layers) return;

    for (const layer of layers) {
      const sourceId = `${layer.id}-source`;
      try {
        if (map.getSource(sourceId)) {
          (map.getSource(sourceId) as { setData?: (data: unknown) => void }).setData?.(layer.data);
          continue;
        }
        map.addSource(sourceId, { type: 'geojson', data: layer.data as never });
        map.addLayer({
          id: layer.id,
          type: layer.type,
          source: sourceId,
          paint: layer.paint as never,
          layout: layer.layout as never,
        } as never);
      } catch {
        // A layer the engine will not take is left out rather than taking the
        // whole map with it.
      }
    }
  }, [ready, styleVersion, layers]);

  /** Polyline routes and optional 3D vector buildings. */
  React.useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;

    const fc = {
      type: 'FeatureCollection',
      features: (routes ?? []).map((r) => ({
        type: 'Feature',
        properties: { id: r.id, name: r.name, color: r.color },
        geometry: (r.data as { geometry?: unknown }).geometry ?? {
          type: 'LineString',
          coordinates: [],
        },
      })),
    };
    try {
      const existing = map.getSource('block-routes') as
        { setData?: (d: unknown) => void } | undefined;
      if (existing?.setData) {
        existing.setData(fc);
      } else if (fc.features.length > 0) {
        map.addSource('block-routes', { type: 'geojson', data: fc as never });
        map.addLayer({
          id: 'block-routes',
          type: 'line',
          source: 'block-routes',
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#f59e0b'],
            'line-width': 3,
            'line-dasharray': [2, 1.5],
            'line-opacity': 0.9,
          },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      }
    } catch {
      // Ignore if style does not support route overlay
    }

    try {
      if (buildings3d) {
        if (!map.getLayer('block-3d-buildings')) {
          const sources = map.getStyle()?.sources ?? {};
          const vecKey = Object.keys(sources).find(
            (k) => (sources[k] as { type?: string } | undefined)?.type === 'vector'
          );
          if (vecKey) {
            map.addLayer({
              id: 'block-3d-buildings',
              source: vecKey,
              'source-layer': 'building',
              type: 'fill-extrusion',
              minzoom: 12,
              paint: {
                'fill-extrusion-color': '#334155',
                'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
                'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
                'fill-extrusion-opacity': 0.72,
              },
            });
          }
        } else {
          map.setLayoutProperty('block-3d-buildings', 'visibility', 'visible');
        }
      } else if (map.getLayer('block-3d-buildings')) {
        map.setLayoutProperty('block-3d-buildings', 'visibility', 'none');
      }
    } catch {
      // Basemap does not carry vector buildings
    }
  }, [ready, styleVersion, routes, buildings3d]);

  /** The points the block owns, which change as it runs. */
  React.useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !points) return;
    try {
      const source = map.getSource('block-points') as
        { setData?: (data: unknown) => void } | undefined;
      if (source) {
        source.setData?.(points);
        return;
      }
      map.addSource('block-points', { type: 'geojson', data: points as never });
      map.addLayer({
        id: 'block-points',
        type: 'circle',
        source: 'block-points',
        paint: {
          'circle-color': ['case', ['boolean', ['get', 'highlight'], false], '#ef4444', '#f59e0b'],
          'circle-radius': ['interpolate', ['linear'], ['get', 'value'], 0, 5, 100, 18],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5,
          'circle-opacity': 0.9,
        },
      } as never);
    } catch {
      // The points are drawn by the fallback if the engine will not take
      // them.
    }
  }, [ready, styleVersion, points]);

  /** The land, raised. */
  React.useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !terrainSource) return;
    try {
      if (!map.getSource('terrain')) {
        map.addSource('terrain', terrainSource as never);
      }
      map.setTerrain({ source: 'terrain', exaggeration: terrainExaggeration ?? 1 });
    } catch {
      // Without a terrain source the scene is simply flat.
    }
  }, [ready, styleVersion, terrainSource, terrainExaggeration]);

  /** The marks, placed on the map. */
  React.useEffect(() => {
    const map = mapRef.current;
    const engine = engineRef.current;
    if (!ready || !map || !engine) return;

    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];

    for (const marker of markers ?? []) {
      const element = markerElement(marker);
      const popup = new engine.Popup({ offset: 26, closeButton: false }).setDOMContent(
        (() => {
          const wrapper = document.createElement('div');
          const heading = document.createElement('strong');
          heading.textContent = marker.title;
          wrapper.appendChild(heading);
          if (marker.description) {
            const body = document.createElement('p');
            body.textContent = marker.description;
            body.style.margin = '4px 0 0';
            wrapper.appendChild(body);
          }
          return wrapper;
        })()
      );

      const instance = new engine.Marker({ element, anchor: 'bottom' })
        .setLngLat(marker.coordinates)
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(instance);
    }
  }, [ready, markers]);

  /** A new place to look moves the camera there. */
  React.useEffect(() => {
    const map = mapRef.current;
    const engine = engineRef.current;
    if (!ready || !map || !engine || !fitTo || fitTo.length < 2) return;
    const box = new engine.LngLatBounds();
    for (const coordinate of fitTo) box.extend(coordinate);
    map.fitBounds(box, { padding: 60, maxZoom: maxFitZoom, duration: 900 });
  }, [ready, fitTo, maxFitZoom]);

  return (
    <div className="relative" style={{ height: `${height}px`, width: '100%' }}>
      <div
        ref={containerRef}
        className={className}
        style={{ height: '100%', width: '100%' }}
        role="application"
        aria-label="Interactive map"
      />
      {!ready &&
        (fallbackSvg ? (
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden"
            dangerouslySetInnerHTML={{ __html: fallbackSvg }}
          />
        ) : (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-100/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-900/80 dark:text-slate-400">
            Loading map…
          </div>
        ))}
    </div>
  );
};
