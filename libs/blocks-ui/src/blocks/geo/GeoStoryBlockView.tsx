'use client';

import React from 'react';
import type { GeoStoryBlock } from '@ai-news/schemas';
import {
  GeoSceneDirector,
  GeoSvgRenderer,
  analyzeGeoJson,
  type GeoAnnotation,
  type GeoFeatureCollection,
  type GeoLayer,
  type GeoProjectionMode,
  type GeoVisualization,
} from '@ai-news/media';
import { Atlas2DSvgView } from './Atlas2DSvgView';
import { MapLibreGeoAdapter, type GeoDrawToolMode } from './MapLibreGeoAdapter';
import { ThreeGlobeGeoAdapter } from './ThreeGlobeGeoAdapter';

export interface GeoStoryBlockViewProps {
  data: GeoStoryBlock['data'];
  theme?: 'dark' | 'light';
}

export const GeoStoryBlockView: React.FC<GeoStoryBlockViewProps> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'cinematic';
  const scenes = data.scenes;
  const director = React.useMemo(() => new GeoSceneDirector(scenes), [scenes]);

  const [sceneIdx, setSceneIdx] = React.useState(0);
  const [playing, setPlaying] = React.useState(Boolean(data.autoplay));
  const [basemapStyle, setBasemapStyle] = React.useState<string>(data.style ?? 'dark');
  const [projectionMode, setProjectionMode] = React.useState<GeoProjectionMode>(
    scenes[0]?.projection ?? data.projection ?? 'mercator'
  );
  // Default 'auto' prefers live MapLibre GL + Deck.gl; 'map_2d' locks flat 2D Mercator/Atlas mode
  const [rendererMode, setRendererMode] = React.useState<
    'maplibre' | 'map_2d' | 'three_globe' | 'terrain_diorama'
  >(
    data.renderer === 'three_globe'
      ? 'three_globe'
      : data.renderer === 'terrain_diorama'
        ? 'terrain_diorama'
        : data.renderer === 'map_2d'
          ? 'map_2d'
          : 'maplibre'
  );
  const [compareMode, setCompareMode] = React.useState<boolean>(
    Boolean(layout === 'compare' && scenes.length >= 2)
  );
  const [compareRightIdx, setCompareRightIdx] = React.useState<number>(() => {
    if (scenes.length < 2) return 0;
    const targetId = scenes[0]?.comparisonSceneId;
    if (targetId) {
      const found = scenes.findIndex((s) => s.id === targetId);
      if (found >= 0) return found;
    }
    return 1;
  });
  const [terrainEnabled, setTerrainEnabled] = React.useState((data.terrainExaggeration ?? 0) > 0);
  const [buildingsEnabled, setBuildingsEnabled] = React.useState(Boolean(data.buildings3d));
  const [editMode, setEditMode] = React.useState(Boolean(data.editableFeatures));
  const [drawTool, setDrawTool] = React.useState<GeoDrawToolMode>(
    data.editableFeatures ? 'polygon' : 'off'
  );
  const [drawnGeoJson, setDrawnGeoJson] = React.useState<GeoFeatureCollection>({
    type: 'FeatureCollection',
    features: [],
  });
  const [hiddenLayerIds, setHiddenLayerIds] = React.useState<Set<string>>(() => new Set());
  const [customAnnotations, setCustomAnnotations] = React.useState<GeoAnnotation[]>(
    () => data.annotations ?? []
  );
  const [liveReady, setLiveReady] = React.useState(false);
  const [exportMenuOpen, setExportMenuOpen] = React.useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!exportMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportMenuOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      if (!exportMenuRef.current?.contains(event.target as Node)) setExportMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [exportMenuOpen]);

  const mapContainerRef = React.useRef<HTMLDivElement | null>(null);
  const globeCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const adapterRef = React.useRef<GeoVisualization | null>(null);
  const prevSceneIdxRef = React.useRef<number>(sceneIdx);
  const projectionModeRef = React.useRef<GeoProjectionMode>(projectionMode);
  projectionModeRef.current = projectionMode;

  const activeScene = scenes[Math.max(0, Math.min(scenes.length - 1, sceneIdx))] ?? scenes[0];
  const compareScene =
    scenes[Math.max(0, Math.min(scenes.length - 1, compareRightIdx))] ?? scenes[1] ?? activeScene;

  const resolveSceneLayers = React.useCallback(
    (scene: (typeof scenes)[number] | undefined): GeoLayer[] => {
      const base = data.layers ?? [];
      const activeIds = scene?.activeLayerIds;
      return base.map((l) => ({
        ...l,
        visible:
          !hiddenLayerIds.has(l.id) &&
          (!activeIds || activeIds.length === 0 || activeIds.includes(l.id)),
      }));
    },
    [data.layers, hiddenLayerIds]
  );

  const effectiveLayers: GeoLayer[] = React.useMemo(
    () => resolveSceneLayers(activeScene),
    [resolveSceneLayers, activeScene]
  );

  const compareEffectiveLayers: GeoLayer[] = React.useMemo(
    () => resolveSceneLayers(compareScene),
    [resolveSceneLayers, compareScene]
  );

  const mergedAnnotations = React.useMemo(() => {
    return [...(activeScene?.annotations ?? []), ...customAnnotations];
  }, [activeScene?.annotations, customAnnotations]);

  // Aggregate GeoJSON metrics including drawn TerraDraw features
  const geoSummary = React.useMemo(() => {
    const fc: GeoFeatureCollection = { type: 'FeatureCollection', features: [] };
    for (const l of effectiveLayers) {
      if (l.visible === false) continue;
      if (l.geojson && typeof l.geojson === 'object') {
        const rawFeatures = (l.geojson as { features?: unknown[] }).features;
        if (Array.isArray(rawFeatures)) {
          for (const f of rawFeatures) {
            if (f && typeof f === 'object' && 'geometry' in f) {
              fc.features.push(f as GeoFeatureCollection['features'][number]);
            }
          }
        }
      }
    }
    for (const r of data.routes ?? []) {
      fc.features.push({
        type: 'Feature',
        properties: { name: r.name },
        geometry: { type: 'LineString', coordinates: r.coordinates },
      });
    }
    for (const df of drawnGeoJson.features) {
      fc.features.push(df);
    }
    return analyzeGeoJson(fc);
  }, [effectiveLayers, data.routes, drawnGeoJson]);

  // Instant cartographic SVG rendered cleanly on SSR and before live tiles settle
  const projectedSvg = React.useMemo(() => {
    return GeoSvgRenderer.render(
      {
        title: data.title,
        subtitle: data.subtitle,
        style: basemapStyle,
        projection: projectionMode,
        camera: activeScene?.camera,
        layers: effectiveLayers,
        markers: data.markers,
        routes: data.routes,
        highlightRegion: activeScene?.highlightRegion,
        annotations: mergedAnnotations,
        statsOverlay: activeScene?.statsOverlay,
        sceneTitle: activeScene?.title,
        sceneNarration: activeScene?.narration,
        timestamp: activeScene?.timestamp,
        sceneIndex: sceneIdx,
        sceneCount: scenes.length,
        legend: data.legend ?? { showScaleBar: true, showNorthArrow: true },
      },
      { width: 900, height: 460, theme }
    );
  }, [
    data.title,
    data.subtitle,
    data.legend,
    basemapStyle,
    data.markers,
    data.routes,
    projectionMode,
    activeScene,
    effectiveLayers,
    mergedAnnotations,
    sceneIdx,
    scenes.length,
    theme,
  ]);

  const compareLeftSvg = React.useMemo(() => {
    if (!compareMode) return '';
    return GeoSvgRenderer.render(
      {
        title: activeScene?.title ?? data.title,
        style: basemapStyle,
        projection: activeScene?.projection ?? projectionMode,
        camera: activeScene?.camera,
        layers: effectiveLayers,
        markers: data.markers,
        routes: data.routes,
        highlightRegion: activeScene?.highlightRegion,
        annotations: mergedAnnotations,
        statsOverlay: activeScene?.statsOverlay,
        sceneTitle: activeScene?.timestamp ?? activeScene?.title,
        sceneNarration: activeScene?.narration,
        timestamp: activeScene?.timestamp,
        legend: data.legend ?? { showScaleBar: true, showNorthArrow: false },
      },
      { width: 460, height: 440, theme }
    );
  }, [
    compareMode,
    activeScene,
    data.title,
    data.markers,
    data.routes,
    data.legend,
    basemapStyle,
    projectionMode,
    effectiveLayers,
    mergedAnnotations,
    theme,
  ]);

  const compareRightSvg = React.useMemo(() => {
    if (!compareMode) return '';
    const rightAnns = [...(compareScene?.annotations ?? []), ...customAnnotations];
    return GeoSvgRenderer.render(
      {
        title: compareScene?.title ?? data.title,
        style: basemapStyle,
        projection: compareScene?.projection ?? projectionMode,
        camera: compareScene?.camera,
        layers: compareEffectiveLayers,
        markers: data.markers,
        routes: data.routes,
        highlightRegion: compareScene?.highlightRegion,
        annotations: rightAnns,
        statsOverlay: compareScene?.statsOverlay,
        sceneTitle: compareScene?.timestamp ?? compareScene?.title,
        sceneNarration: compareScene?.narration,
        timestamp: compareScene?.timestamp,
        legend: data.legend ?? { showScaleBar: true, showNorthArrow: true },
      },
      { width: 460, height: 440, theme }
    );
  }, [
    compareMode,
    compareScene,
    customAnnotations,
    data.title,
    data.markers,
    data.routes,
    data.legend,
    basemapStyle,
    projectionMode,
    compareEffectiveLayers,
    theme,
  ]);

  const isVector2DAtlas =
    projectionMode === 'natural_earth' ||
    projectionMode === 'equal_earth' ||
    projectionMode === 'equirectangular';

  // Mount MapLibre GL + Deck.gl + TerraDraw OR Textured 3D Earth / Terrain Diorama Three.js adapter
  React.useEffect(() => {
    if (typeof window === 'undefined' || compareMode || isVector2DAtlas) return;
    setLiveReady(false);
    adapterRef.current?.destroy();
    adapterRef.current = null;

    if (rendererMode === 'three_globe' || rendererMode === 'terrain_diorama') {
      const canvas = globeCanvasRef.current;
      if (!canvas) return;
      const threeAdapter = new ThreeGlobeGeoAdapter({
        canvas,
        theme,
        mode: rendererMode === 'terrain_diorama' ? 'diorama' : 'globe',
        terrainExaggeration: data.terrainExaggeration ?? 1.4,
        camera: activeScene?.camera,
        height: 460,
        autoRotate: layout === 'cinematic',
        onReady: () => setLiveReady(true),
        onError: () => setLiveReady(false),
      });
      adapterRef.current = threeAdapter;
      void threeAdapter.loadData({
        layers: effectiveLayers,
        routes: data.routes,
        markers: data.markers,
        annotations: mergedAnnotations,
        highlightRegion: activeScene?.highlightRegion,
      });
      return () => {
        threeAdapter.destroy();
      };
    }

    const container = mapContainerRef.current;
    if (!container) return;
    const isFlat2d = rendererMode === 'map_2d';
    const mapLibreAdapter = new MapLibreGeoAdapter({
      container,
      style: basemapStyle,
      projection: projectionMode,
      flat2d: isFlat2d,
      camera: activeScene?.camera,
      terrainExaggeration: isFlat2d ? 0 : terrainEnabled ? (data.terrainExaggeration ?? 1.5) : 0,
      buildings3d: isFlat2d ? false : buildingsEnabled,
      interactive: data.showControls !== false,
      showControls: data.showControls !== false,
      onReady: () => setLiveReady(true),
      onFallback: () => {
        if (projectionModeRef.current === 'globe') {
          setRendererMode('three_globe');
        } else {
          setLiveReady(false);
        }
      },
      onDrawChange: (fc) => {
        setDrawnGeoJson(fc as GeoFeatureCollection);
      },
      onClickLngLat: (coords) => {
        if (!editMode || drawTool !== 'point') return;
        setCustomAnnotations((prev) => [
          ...prev,
          {
            id: `custom-${Date.now()}`,
            coordinates: [Number(coords[0].toFixed(3)), Number(coords[1].toFixed(3))],
            label: `Pin ${prev.length + 1}`,
            value: `${coords[1].toFixed(2)}°, ${coords[0].toFixed(2)}°`,
            color: '#22d3ee',
          },
        ]);
      },
    });
    adapterRef.current = mapLibreAdapter;
    void mapLibreAdapter.loadData({
      layers: effectiveLayers,
      routes: data.routes,
      markers: data.markers,
      annotations: mergedAnnotations,
      highlightRegion: activeScene?.highlightRegion,
    });

    return () => {
      mapLibreAdapter.destroy();
    };
  }, [rendererMode, basemapStyle, theme, compareMode, isVector2DAtlas]);

  // Synchronize camera flyTo & active layers smoothly per scene.
  // Only adopt `activeScene.projection` when navigating to a new scene so
  // manual projection changes from the toolbar are never snapped back.
  React.useEffect(() => {
    const adapter = adapterRef.current;
    if (!activeScene) return;

    let targetProjection = projectionModeRef.current;
    if (prevSceneIdxRef.current !== sceneIdx) {
      prevSceneIdxRef.current = sceneIdx;
      if (activeScene.projection && activeScene.projection !== targetProjection) {
        targetProjection = activeScene.projection;
        setProjectionMode(activeScene.projection);
      }
    }

    if (!adapter) return;
    adapter.flyTo({
      ...activeScene.camera,
      durationMs: Math.min(2400, activeScene.durationMs),
      transition: activeScene.transition ?? 'fly',
      projection: targetProjection,
    });
    void adapter.loadData({
      layers: effectiveLayers,
      routes: data.routes,
      markers: data.markers,
      annotations: mergedAnnotations,
      highlightRegion: activeScene.highlightRegion,
    });
  }, [sceneIdx, activeScene, effectiveLayers, mergedAnnotations, data.routes, data.markers]);

  // Keep globe rotation paused while narrating/playing scenes
  React.useEffect(() => {
    const adapter = adapterRef.current;
    if (adapter instanceof ThreeGlobeGeoAdapter) {
      adapter.setAutoRotate(layout === 'cinematic' && !playing);
    }
  }, [playing, layout]);

  // Sync TerraDraw tool mode & live MapLibre toggles
  React.useEffect(() => {
    const adapter = adapterRef.current;
    if (adapter instanceof MapLibreGeoAdapter) {
      const isFlat2d = rendererMode === 'map_2d';
      adapter.setFlat2DMode(isFlat2d);
      adapter.setTerrainExaggeration(
        isFlat2d ? 0 : terrainEnabled ? (data.terrainExaggeration ?? 1.5) : 0
      );
      adapter.setBuildings3d(isFlat2d ? false : buildingsEnabled);
      adapter.setProjectionMode(projectionMode);
      adapter.setDrawMode(editMode ? drawTool : 'off');
    }
  }, [
    rendererMode,
    terrainEnabled,
    buildingsEnabled,
    projectionMode,
    editMode,
    drawTool,
    data.terrainExaggeration,
  ]);

  // Cinematic autoplay timer (keeps state updates pure, avoids side effects inside updaters)
  React.useEffect(() => {
    if (!playing || scenes.length < 2) return;
    const duration = activeScene?.durationMs ?? 3500;
    const timer = window.setTimeout(() => {
      const nextIdx = sceneIdx + 1;
      if (nextIdx >= scenes.length) {
        if (data.loop === false) {
          setPlaying(false);
          return;
        }
        director.goTo(0);
        setSceneIdx(0);
        return;
      }
      director.goTo(nextIdx);
      setSceneIdx(nextIdx);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [playing, sceneIdx, scenes.length, activeScene?.durationMs, data.loop, director]);

  const handleTogglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (sceneIdx >= scenes.length - 1) {
      director.goTo(0);
      setSceneIdx(0);
    }
    setPlaying(true);
  };

  const handleStep = (nextIndex: number) => {
    setPlaying(false);
    const wrapped = (nextIndex + scenes.length) % scenes.length;
    director.goTo(wrapped);
    setSceneIdx(wrapped);
  };

  const handleExportSnapshot = async () => {
    const adapter = adapterRef.current;
    if (adapter && liveReady) {
      try {
        const blob = await adapter.exportImage();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scene-${sceneIdx + 1}.png`;
        link.click();
        URL.revokeObjectURL(url);
        return;
      } catch {
        // Fall through to vector download
      }
    }
    const svgBlob = new Blob([projectedSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(svgBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scene-${sceneIdx + 1}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSvg = () => {
    const svgBlob = new Blob([projectedSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(svgBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scene-${sceneIdx + 1}-layered.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportGlb = async () => {
    const triggerDownload = (blob: Blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scene-${sceneIdx + 1}.glb`;
      link.click();
      URL.revokeObjectURL(url);
    };
    const adapter = adapterRef.current;
    if (adapter instanceof ThreeGlobeGeoAdapter && liveReady) {
      try {
        const blob = await adapter.exportGlb();
        triggerDownload(blob);
        return;
      } catch {
        // Fall through to offscreen diorama synthesis
      }
    }
    const offscreen = document.createElement('canvas');
    offscreen.width = 800;
    offscreen.height = 460;
    const temp = new ThreeGlobeGeoAdapter({
      canvas: offscreen,
      theme,
      mode: rendererMode === 'three_globe' ? 'globe' : 'diorama',
      terrainExaggeration: data.terrainExaggeration ?? 1.4,
      camera: activeScene?.camera,
      height: 460,
      staticFrame: true,
    });
    try {
      await temp.loadData({
        layers: effectiveLayers,
        routes: data.routes,
        markers: data.markers,
        annotations: mergedAnnotations,
        highlightRegion: activeScene?.highlightRegion,
      });
      const blob = await temp.exportGlb();
      triggerDownload(blob);
    } finally {
      temp.destroy();
    }
  };

  const handleExportGeoJson = () => {
    const features: unknown[] = [...drawnGeoJson.features];
    for (const l of effectiveLayers) {
      const f = (l.geojson as { features?: unknown[] } | undefined)?.features;
      if (Array.isArray(f)) features.push(...f);
    }
    for (const a of customAnnotations) {
      features.push({
        type: 'Feature',
        properties: { id: a.id, label: a.label, value: a.value },
        geometry: { type: 'Point', coordinates: a.coordinates },
      });
    }
    const fc = JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
    const blob = new Blob([fc], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.geojson`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const isDark = theme !== 'light' && basemapStyle !== 'light' && basemapStyle !== 'bright';

  return (
    <div
      data-geo-story=""
      data-layout={layout}
      data-projection={projectionMode}
      data-scene-count={scenes.length}
      className={`overflow-hidden rounded-2xl border shadow-xl ${
        isDark
          ? 'border-slate-800 bg-slate-950 text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      {/* Top Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 ${
          isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-400">
              {layout.toUpperCase()} GEO ENGINE
            </span>
            <span className="text-xs text-slate-400" data-geo-scene-counter="">
              Scene {sceneIdx + 1} / {scenes.length}
            </span>
          </div>
          <h3 className="mt-1 text-base font-bold leading-snug">{data.title}</h3>
          {data.subtitle && <p className="text-xs text-slate-400">{data.subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <select
            aria-label="Basemap Style"
            value={
              rendererMode === 'three_globe' ||
              rendererMode === 'terrain_diorama' ||
              rendererMode === 'map_2d'
                ? rendererMode
                : basemapStyle
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'three_globe') {
                setRendererMode('three_globe');
                setProjectionMode('globe');
                setCompareMode(false);
              } else if (val === 'terrain_diorama') {
                setRendererMode('terrain_diorama');
                setCompareMode(false);
              } else if (val === 'map_2d') {
                setRendererMode('map_2d');
                if (projectionMode === 'globe') setProjectionMode('mercator');
                setTerrainEnabled(false);
                setBuildingsEnabled(false);
              } else {
                setRendererMode('maplibre');
                setBasemapStyle(val);
              }
            }}
            className="rounded-lg border border-slate-700/60 bg-transparent px-2 py-1 text-xs font-semibold"
          >
            <option value="satellite" className="bg-slate-900 text-slate-100">
              Satellite
            </option>
            <option value="dark" className="bg-slate-900 text-slate-100">
              Dark Vector
            </option>
            <option value="streets" className="bg-slate-900 text-slate-100">
              Streets 3D
            </option>
            <option value="light" className="bg-slate-900 text-slate-100">
              Light Vector
            </option>
            <option value="map_2d" className="bg-slate-900 text-slate-100">
              2D Flat Map
            </option>
            <option value="three_globe" className="bg-slate-900 text-slate-100">
              3D Shaded Earth
            </option>
            <option value="terrain_diorama" className="bg-slate-900 text-slate-100">
              3D Terrain Block
            </option>
          </select>
          <select
            aria-label="Map Projection"
            value={projectionMode}
            onChange={(e) => {
              const nextProj = e.target.value as GeoProjectionMode;
              setProjectionMode(nextProj);
              if (nextProj !== 'globe' && rendererMode === 'three_globe') {
                setRendererMode('map_2d');
              }
            }}
            className="rounded-lg border border-slate-700/60 bg-transparent px-2 py-1 text-xs font-semibold"
          >
            <option value="mercator" className="bg-slate-900 text-slate-100">
              2D Mercator
            </option>
            <option value="natural_earth" className="bg-slate-900 text-slate-100">
              2D Natural Earth
            </option>
            <option value="equal_earth" className="bg-slate-900 text-slate-100">
              2D Equal Earth
            </option>
            <option value="equirectangular" className="bg-slate-900 text-slate-100">
              2D Equirectangular
            </option>
            <option value="globe" className="bg-slate-900 text-slate-100">
              3D Globe
            </option>
          </select>
          {scenes.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareMode((c) => !c)}
              className={`rounded-lg border px-2 py-1 font-semibold ${
                compareMode
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700/60'
              }`}
            >
              Compare
            </button>
          )}
          <button
            type="button"
            onClick={() => setTerrainEnabled((v) => !v)}
            className={`rounded-lg border px-2 py-1 font-semibold ${
              terrainEnabled ? 'border-sky-500 bg-sky-500/20 text-sky-300' : 'border-slate-700/60'
            }`}
          >
            Terrain
          </button>
          <button
            type="button"
            onClick={() => setBuildingsEnabled((v) => !v)}
            className={`rounded-lg border px-2 py-1 font-semibold ${
              buildingsEnabled ? 'border-sky-500 bg-sky-500/20 text-sky-300' : 'border-slate-700/60'
            }`}
          >
            3D
          </button>
          <button
            type="button"
            onClick={() => {
              setEditMode((v) => !v);
              if (drawTool === 'off') setDrawTool('polygon');
            }}
            className={`rounded-lg border px-2 py-1 font-semibold ${
              editMode ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300' : 'border-slate-700/60'
            }`}
          >
            {editMode ? 'Drawing' : 'Draw'}
          </button>
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              aria-expanded={exportMenuOpen}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="rounded-lg border border-slate-700/60 px-2.5 py-1 font-semibold hover:bg-slate-800/40"
            >
              Export ▾
            </button>
            {exportMenuOpen && (
              <div
                className={`absolute right-0 top-full z-30 mt-1.5 w-36 overflow-hidden rounded-xl border p-1 shadow-xl ${
                  isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-100'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportSnapshot();
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-sky-500/15"
                >
                  Snapshot (PNG)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportSvg();
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-sky-500/15"
                >
                  Layered SVG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleExportGlb();
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-sky-500/15"
                >
                  GLB 3D
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportGeoJson();
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-sky-500/15"
                >
                  GeoJSON
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* TerraDraw Sketching Sub-Bar */}
      {editMode && rendererMode === 'maplibre' && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800/70 bg-slate-900/90 px-4 py-1.5 text-[11px]">
          <span className="font-semibold text-cyan-300">Terra Draw:</span>
          {(['point', 'linestring', 'polygon', 'circle', 'select'] as GeoDrawToolMode[]).map(
            (tool) => (
              <button
                key={tool}
                type="button"
                onClick={() => setDrawTool(tool)}
                className={`rounded px-2 py-0.5 font-medium capitalize ${
                  drawTool === tool
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'border border-slate-700 text-slate-300'
                }`}
              >
                {tool}
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => {
              if (adapterRef.current instanceof MapLibreGeoAdapter) {
                adapterRef.current.clearDrawnFeatures();
              }
            }}
            className="ml-auto rounded border border-rose-500/40 px-2 py-0.5 text-rose-300 hover:bg-rose-500/15"
          >
            Clear Drawn
          </button>
        </div>
      )}

      {/* Main Viewport: Side-by-Side Comparison OR Editorial StoryMaps Rail + Live WebGL Engine */}
      {compareMode && scenes.length >= 2 ? (
        <div data-geo-compare="" className="grid grid-cols-1 gap-px bg-slate-800/70 md:grid-cols-2">
          <div className="relative h-[440px] w-full overflow-hidden bg-slate-950">
            <div className="absolute left-3 top-3 z-10 rounded-lg border border-sky-400/40 bg-slate-950/90 px-2.5 py-1 text-[11px] font-bold text-sky-300">
              {activeScene?.timestamp ? `${activeScene.timestamp} · ` : 'A · '}
              {activeScene?.title}
            </div>
            <div className="h-full w-full" dangerouslySetInnerHTML={{ __html: compareLeftSvg }} />
          </div>
          <div className="relative h-[440px] w-full overflow-hidden bg-slate-950">
            <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-lg border border-amber-400/40 bg-slate-950/90 px-2.5 py-1 text-[11px] font-bold text-amber-300">
              <span>{compareScene?.timestamp ? `${compareScene.timestamp} · ` : 'B · '}</span>
              <select
                aria-label="Comparison Target Scene"
                value={compareRightIdx}
                onChange={(e) => setCompareRightIdx(Number(e.target.value))}
                className="bg-transparent font-bold text-amber-200 focus:outline-none"
              >
                {scenes.map((sc, idx) => (
                  <option key={sc.id} value={idx} className="bg-slate-900 text-slate-100">
                    {sc.timestamp ? `${sc.timestamp} — ${sc.title}` : sc.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="h-full w-full" dangerouslySetInnerHTML={{ __html: compareRightSvg }} />
          </div>
        </div>
      ) : (
        <div
          className={
            layout === 'editorial' && scenes.length > 1
              ? 'grid grid-cols-1 lg:grid-cols-[310px_1fr]'
              : ''
          }
        >
          {layout === 'editorial' && scenes.length > 1 && (
            <aside
              className={`max-h-[460px] space-y-2 overflow-y-auto border-b p-3 lg:border-b-0 lg:border-r ${
                isDark ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                Story Chapters
              </div>
              {scenes.map((sc, idx) => {
                const isActive = idx === sceneIdx;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleStep(idx)}
                    className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                      isActive
                        ? 'border-sky-500 bg-sky-500/10'
                        : isDark
                          ? 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-sky-400">
                        CH {String(idx + 1).padStart(2, '0')}
                        {sc.timestamp ? ` · ${sc.timestamp}` : ''}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold">{sc.title}</div>
                    {sc.narration && (
                      <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-400">
                        {sc.narration}
                      </p>
                    )}
                    {sc.statsOverlay && sc.statsOverlay.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {sc.statsOverlay.slice(0, 2).map((st) => (
                          <span
                            key={st.label}
                            className="rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-300"
                          >
                            {st.label}: {st.value}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </aside>
          )}
          <div
            className={`relative h-[460px] w-full overflow-hidden ${
              isDark ? 'bg-[#040711]' : 'bg-sky-50'
            }`}
          >
            {isVector2DAtlas ? (
              <Atlas2DSvgView
                svgMarkup={projectedSvg}
                height={460}
                theme={isDark ? 'dark' : 'light'}
              />
            ) : (
              <>
                <div
                  className={`h-full w-full transition-opacity duration-300 ${
                    liveReady ? 'pointer-events-none opacity-0' : 'opacity-100'
                  }`}
                  dangerouslySetInnerHTML={{ __html: projectedSvg }}
                />
                {rendererMode === 'three_globe' || rendererMode === 'terrain_diorama' ? (
                  <canvas
                    ref={globeCanvasRef}
                    className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${
                      liveReady ? 'opacity-100' : 'pointer-events-none opacity-0'
                    }`}
                  />
                ) : (
                  <div
                    ref={mapContainerRef}
                    className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${
                      liveReady ? 'opacity-100' : 'pointer-events-none opacity-0'
                    }`}
                  />
                )}
              </>
            )}

            {activeScene && (
              <div className="pointer-events-none absolute left-3 bottom-3 z-10 max-w-md rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2.5 text-slate-100 backdrop-blur">
                <div className="text-xs font-bold text-sky-300" data-geo-scene-title="">
                  {activeScene.timestamp ? `${activeScene.timestamp} — ` : ''}
                  {activeScene.title}
                </div>
                {activeScene.narration && (
                  <p className="mt-0.5 text-xs text-slate-300" data-geo-scene-narration="">
                    {activeScene.narration}
                  </p>
                )}
                {playing && scenes.length > 1 && (
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      key={`${sceneIdx}-${playing}`}
                      className="h-full bg-sky-400"
                      style={{
                        width: '100%',
                        transformOrigin: 'left center',
                        animation: `geoStoryProgress ${activeScene.durationMs ?? 3500}ms linear forwards`,
                      }}
                    />
                    <style>{`@keyframes geoStoryProgress { from { transform: scaleX(0); } to { transform: scaleX(1); } }`}</style>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Playback Controls & Layers */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs ${
          isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {scenes.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => handleStep(sceneIdx - 1)}
                className="rounded border border-slate-700/60 px-2 py-1 font-semibold"
              >
                Prev
              </button>
              <button
                type="button"
                aria-pressed={playing}
                onClick={handleTogglePlay}
                className="rounded bg-sky-600 px-2.5 py-1 font-bold text-white"
              >
                {playing ? 'Pause' : 'Play Story'}
              </button>
              <button
                type="button"
                onClick={() => handleStep(sceneIdx + 1)}
                className="rounded border border-slate-700/60 px-2 py-1 font-semibold"
              >
                Next
              </button>
            </>
          )}

          {scenes.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => handleStep(idx)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                idx === sceneIdx
                  ? 'bg-sky-500 text-white'
                  : 'border border-slate-700/40 text-slate-400 hover:text-slate-200'
              }`}
            >
              {idx + 1}. {sc.title}
            </button>
          ))}
        </div>

        {(data.layers?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {data.layers?.map((layer) => {
              const hidden = hiddenLayerIds.has(layer.id);
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() =>
                    setHiddenLayerIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(layer.id)) next.delete(layer.id);
                      else next.add(layer.id);
                      return next;
                    })
                  }
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    hidden
                      ? 'border border-slate-700/40 text-slate-500 line-through'
                      : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {layer.name ?? layer.id}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Geospatial Analytics Metrics & Provenance Footer */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-[11px] ${
          isDark
            ? 'border-slate-800/80 bg-slate-950 text-slate-400'
            : 'border-slate-200 bg-white text-slate-500'
        }`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <span>Features: {geoSummary.featureCount}</span>
          {geoSummary.totalAreaSqKm > 0 && (
            <span>Area: {geoSummary.totalAreaSqKm.toLocaleString()} km²</span>
          )}
          {geoSummary.totalLengthKm > 0 && (
            <span>Length: {geoSummary.totalLengthKm.toLocaleString()} km</span>
          )}
          <span>Pins: {(data.markers?.length ?? 0) + mergedAnnotations.length}</span>
        </div>
        {data.sourceAttribution && <span>Source: {data.sourceAttribution}</span>}
      </div>
    </div>
  );
};
