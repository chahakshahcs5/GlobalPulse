#!/usr/bin/env node
/**
 * Copies the installed `maplibre-gl` worker script into each Next.js app's
 * `public/` directory so MapLibre GL v6 can load its Web Worker from a stable
 * same-origin URL (`/maplibre-gl-worker.mjs`) under both Turbopack and Webpack.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(join(ROOT, 'package.json'));

function resolveWorkerPath() {
  const pkgJson = req.resolve('maplibre-gl/package.json', {
    paths: [
      join(ROOT, 'libs', 'blocks-ui'),
      join(ROOT, 'apps', 'web'),
      join(ROOT, 'apps', 'block-studio'),
      ROOT,
    ],
  });
  return join(dirname(pkgJson), 'dist', 'maplibre-gl-worker.mjs');
}

try {
  const src = resolveWorkerPath();
  if (!existsSync(src)) {
    console.warn(`[sync-maplibre-worker] Worker file not found at ${src}`);
    process.exit(0);
  }
  const srcBuf = readFileSync(src);
  const targets = [
    join(ROOT, 'apps', 'web', 'public', 'maplibre-gl-worker.mjs'),
    join(ROOT, 'apps', 'block-studio', 'public', 'maplibre-gl-worker.mjs'),
  ];
  for (const dest of targets) {
    mkdirSync(dirname(dest), { recursive: true });
    const needsCopy = !existsSync(dest) || !readFileSync(dest).equals(srcBuf);
    if (needsCopy) {
      copyFileSync(src, dest);
    }
  }
} catch (err) {
  console.warn(
    `[sync-maplibre-worker] Skipped copying maplibre-gl-worker.mjs: ${err instanceof Error ? err.message : String(err)}`
  );
}
