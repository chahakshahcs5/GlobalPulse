import { MapLibreGeoAdapter } from '../../blocks-ui/src/blocks/geo/MapLibreGeoAdapter';
import { ThreeGlobeGeoAdapter } from '../../blocks-ui/src/blocks/geo/ThreeGlobeGeoAdapter';
import { lngLatToCartesian } from '../../blocks-ui/src/blocks/geo/ThreeGlobeGeoAdapter';

export { lngLatToCartesian };

interface GeoHydrationSlotEntry {
  slotId: string;
  blockType: 'geo_story' | 'map' | 'map_3d' | 'animated_map' | 'scene_3d';
  theme: 'dark' | 'light';
  data: Record<string, unknown>;
}

function waitFrames(count = 3): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function hydrateSlot(entry: GeoHydrationSlotEntry): Promise<void> {
  const slotEl = document.querySelector(`[data-slot-id="${entry.slotId}"]`);
  if (!slotEl) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      void waitFrames(3).then(resolve);
    };

    const guardTimer = window.setTimeout(finish, 4500);

    try {
      if (entry.blockType === 'geo_story') {
        const geoRoot = slotEl.querySelector('[data-geo-story]') as HTMLElement | null;
        if (entry.data.layout === 'compare' || geoRoot?.querySelector('[data-geo-compare]')) {
          window.clearTimeout(guardTimer);
          finish();
          return;
        }
        const viewport = geoRoot?.querySelector('.relative') as HTMLElement | null;
        const canvas = geoRoot?.querySelector('canvas') as HTMLCanvasElement | null;
        const mapHost = viewport?.querySelector('div:not(.h-full.w-full)') as HTMLElement | null;

        const scenes = (entry.data.scenes as Array<Record<string, unknown>> | undefined) ?? [];
        const firstScene = scenes[0] ?? {};
        const proj =
          (firstScene.projection as string | undefined) ??
          (entry.data.projection as string | undefined) ??
          'mercator';
        if (proj === 'natural_earth' || proj === 'equal_earth' || proj === 'equirectangular') {
          window.clearTimeout(guardTimer);
          finish();
          return;
        }
        const isFlat2d = entry.data.renderer === 'map_2d';
        const isDiorama = entry.data.renderer === 'terrain_diorama';
        const useThree =
          isDiorama ||
          entry.data.renderer === 'three_globe' ||
          (!isFlat2d && entry.data.renderer !== 'maplibre' && proj === 'globe');

        const svgBackdrop = viewport?.querySelector('.h-full.w-full') as HTMLElement | null;
        const revealTarget = (targetEl: HTMLElement | null) => {
          if (targetEl) {
            targetEl.style.transition = 'none';
            targetEl.style.opacity = '1';
            targetEl.classList.remove('opacity-0', 'pointer-events-none', 'transition-opacity');
          }
          if (svgBackdrop) svgBackdrop.style.opacity = '0.08';
        };

        if (useThree && viewport) {
          let targetCanvas = canvas;
          if (!targetCanvas) {
            targetCanvas = document.createElement('canvas');
            targetCanvas.style.cssText =
              'position:absolute;inset:0;width:100%;height:100%;z-index:5;';
            viewport.appendChild(targetCanvas);
          }
          const threeAdapter = new ThreeGlobeGeoAdapter({
            canvas: targetCanvas,
            theme: entry.theme,
            mode: isDiorama ? 'diorama' : 'globe',
            terrainExaggeration: Number(entry.data.terrainExaggeration ?? 1.4),
            camera: firstScene.camera as
              { longitude: number; latitude: number; zoom: number } | undefined,
            height: 460,
            autoRotate: false,
            staticFrame: true,
            onError: () => {
              window.clearTimeout(guardTimer);
              finish();
            },
          });
          void threeAdapter
            .loadData({
              layers: entry.data.layers,
              routes: entry.data.routes,
              markers: entry.data.markers,
              annotations: [
                ...((firstScene.annotations as unknown[] | undefined) ?? []),
                ...((entry.data.annotations as unknown[] | undefined) ?? []),
              ],
              highlightRegion: firstScene.highlightRegion,
            })
            .then(() => {
              window.clearTimeout(guardTimer);
              revealTarget(targetCanvas);
              finish();
            })
            .catch(() => {
              window.clearTimeout(guardTimer);
              finish();
            });
          return;
        }

        if (viewport) {
          const host = mapHost ?? document.createElement('div');
          if (!mapHost) {
            host.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:5;';
            viewport.appendChild(host);
          }
          const mlAdapter = new MapLibreGeoAdapter({
            container: host,
            style: (entry.data.style as string | undefined) ?? 'dark',
            projection: proj === 'globe' ? 'globe' : 'mercator',
            flat2d: isFlat2d,
            camera: firstScene.camera as
              { longitude: number; latitude: number; zoom: number } | undefined,
            terrainExaggeration: isFlat2d ? 0 : Number(entry.data.terrainExaggeration ?? 0),
            buildings3d: !isFlat2d && Boolean(entry.data.buildings3d),
            interactive: false,
            showControls: false,
            staticFrame: true,
            onFallback: () => {
              window.clearTimeout(guardTimer);
              finish();
            },
          });
          void mlAdapter
            .loadData({
              layers: entry.data.layers,
              routes: entry.data.routes,
              markers: entry.data.markers,
              annotations: entry.data.annotations,
              highlightRegion: firstScene.highlightRegion,
            })
            .then(() => {
              window.clearTimeout(guardTimer);
              revealTarget(host);
              finish();
            })
            .catch(() => {
              window.clearTimeout(guardTimer);
              finish();
            });
          return;
        }
      }

      if (entry.blockType === 'map' || entry.blockType === 'map_3d') {
        const proj2d = entry.data.projection as string | undefined;
        if (
          entry.blockType === 'map' &&
          (proj2d === 'natural_earth' || proj2d === 'equal_earth' || proj2d === 'equirectangular')
        ) {
          window.clearTimeout(guardTimer);
          finish();
          return;
        }
        const appContainer = slotEl.querySelector('[role="application"]') as HTMLElement | null;
        const wrapper = appContainer?.parentElement as HTMLElement | null;
        const svgBackdrop = wrapper?.querySelector(
          '.pointer-events-none.absolute'
        ) as HTMLElement | null;
        if (appContainer) {
          const center = (entry.data.center as [number, number] | undefined) ?? [15, 20];
          const mlAdapter = new MapLibreGeoAdapter({
            container: appContainer,
            style: (entry.data.style as string | undefined) ?? 'dark',
            projection:
              entry.data.scene === 'globe' || entry.data.projection === 'globe'
                ? 'globe'
                : 'mercator',
            flat2d:
              entry.blockType === 'map' &&
              entry.data.projection !== 'globe' &&
              !Number(entry.data.pitch ?? 0) &&
              !entry.data.buildings3d,
            camera: {
              longitude: center[0],
              latitude: center[1],
              zoom: Number(entry.data.zoom ?? 4),
              pitch: Number(entry.data.pitch ?? (entry.blockType === 'map_3d' ? 50 : 0)),
              bearing: Number(entry.data.bearing ?? 0),
            },
            terrainExaggeration: Number(
              entry.data.terrainExaggeration ?? (entry.blockType === 'map_3d' ? 1.4 : 0)
            ),
            buildings3d: Boolean(entry.data.buildings3d),
            interactive: false,
            showControls: false,
            staticFrame: true,
            onFallback: () => {
              window.clearTimeout(guardTimer);
              finish();
            },
          });
          void mlAdapter
            .loadData({
              layers: entry.data.layers,
              routes: entry.data.routes,
              markers: entry.data.markers,
              annotations: entry.data.annotations,
            })
            .then(() => {
              window.clearTimeout(guardTimer);
              if (svgBackdrop) svgBackdrop.style.display = 'none';
              finish();
            })
            .catch(() => {
              window.clearTimeout(guardTimer);
              finish();
            });
          return;
        }
      }
    } catch {
      window.clearTimeout(guardTimer);
      finish();
    }

    window.clearTimeout(guardTimer);
    finish();
  });
}

(function registerGeoHydrator() {
  (
    window as unknown as { __BLOCK_RENDER_HYDRATE_GEO__?: () => Promise<void> }
  ).__BLOCK_RENDER_HYDRATE_GEO__ = async () => {
    const el = document.getElementById('geo-blocks-payload');
    if (!el) return;
    try {
      const entries = JSON.parse(el.textContent || '[]') as GeoHydrationSlotEntry[];
      await Promise.all(entries.map((e) => hydrateSlot(e)));
    } catch {
      // Fallback SVG remains visible if WebGL hydration fails
    }
  };
})();
