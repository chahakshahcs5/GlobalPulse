/**
 * Configures MapLibre GL JS v6 worker loading cleanly across:
 * 1. Offline/headless Chromium renders where `html-renderer.ts` injects
 *    `<script id="maplibre-worker-source">` (classic Blob URL ending in `#.cjs`).
 * 2. Live Next.js browser apps (`apps/web`, `apps/block-studio`), where
 *    `scripts/sync-maplibre-worker.mjs` serves `/maplibre-gl-worker.mjs` from `public/`.
 */

let configuredBlobWorkerUrl: string | null = null;

export function configureMapLibreWorker(engine: typeof import('maplibre-gl')): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (engine.getWorkerUrl?.()) return;

  const workerEl = document.getElementById('maplibre-worker-source');
  if (workerEl?.textContent) {
    try {
      if (!configuredBlobWorkerUrl) {
        const workerSrc = JSON.parse(workerEl.textContent) as string;
        if (workerSrc) {
          configuredBlobWorkerUrl =
            URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })) + '#.cjs';
        }
      }
      if (configuredBlobWorkerUrl) {
        engine.setWorkerUrl?.(configuredBlobWorkerUrl);
        return;
      }
    } catch {
      // Fall through to same-origin static worker URL
    }
  }

  if (/^https?:/.test(window.location.protocol)) {
    engine.setWorkerUrl?.(`${window.location.origin}/maplibre-gl-worker.mjs`);
  }
}

export function isLightBasemapLabel(label: string | undefined): boolean {
  if (!label) return false;
  return /^(light|bright)$/i.test(label.trim());
}
