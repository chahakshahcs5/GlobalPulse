#!/usr/bin/env node
/**
 * Compiles the publishable Block Studio / Renderer workspace packages into
 * standalone CJS, ESM, TypeScript declaration (.d.ts), CLI, and browser-embed
 * artifacts in each package's `dist/` directory.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const ROOT = process.cwd();
const req = createRequire(join(ROOT, 'package.json'));

function loadEsbuild() {
  const tsxPkg = dirname(req.resolve('tsx/package.json'));
  const esbuildPath = req.resolve('esbuild', { paths: [ROOT, tsxPkg] });
  return req(esbuildPath);
}

const PACKAGES = [
  { name: '@ai-news/shared', dir: 'libs/shared', platform: 'neutral' },
  { name: '@ai-news/schemas', dir: 'libs/schemas', platform: 'neutral' },
  { name: '@ai-news/media', dir: 'libs/media', platform: 'node' },
  { name: '@ai-news/api-client', dir: 'libs/api-client', platform: 'neutral' },
  { name: '@ai-news/blocks-ui', dir: 'libs/blocks-ui', platform: 'neutral' },
  { name: '@ai-news/block-studio', dir: 'libs/block-studio', platform: 'neutral' },
  { name: '@ai-news/block-renderer', dir: 'libs/block-renderer', platform: 'node' },
];

const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const onlyFilter = onlyIdx !== -1 ? args[onlyIdx + 1] : null;
const skipTypes = args.includes('--skip-types');

const targets = onlyFilter
  ? PACKAGES.filter((pkg) => pkg.name === onlyFilter || pkg.dir.endsWith(`/${onlyFilter}`))
  : PACKAGES;

if (targets.length === 0) {
  console.error(`No matching package found for "${onlyFilter}".`);
  process.exit(1);
}

const esbuild = loadEsbuild();

const ignoreCssPlugin = {
  name: 'ignore-css',
  setup(build) {
    build.onResolve({ filter: /\.css$/ }, (args) => ({
      path: args.path,
      namespace: 'ignore-css',
    }));
    build.onLoad({ filter: /.*/, namespace: 'ignore-css' }, () => ({
      contents: '',
      loader: 'js',
    }));
  },
};

const browserMediaAliasPlugin = {
  name: 'browser-media-alias',
  setup(build) {
    build.onResolve({ filter: /^@ai-news\/media$/ }, () => ({
      path: join(ROOT, 'libs', 'media', 'src', 'maps', 'browser.ts'),
    }));
  },
};

function externalDepsFor(pkgDir) {
  const pkgJson = JSON.parse(readFileSync(join(ROOT, pkgDir, 'package.json'), 'utf8'));
  return [
    ...Object.keys(pkgJson.dependencies ?? {}),
    ...Object.keys(pkgJson.peerDependencies ?? {}),
    ...builtinModules,
    ...builtinModules.map((mod) => `node:${mod}`),
    'react',
    'react-dom',
    'react-dom/server',
    'react/jsx-runtime',
    'tailwindcss',
    'playwright',
    'playwright-core',
    '@playwright/test',
    'mermaid',
  ];
}

function emitDeclarations(pkg) {
  const pkgRoot = join(ROOT, pkg.dir);
  const distDir = join(pkgRoot, 'dist');
  const tmpTsconfig = join(pkgRoot, 'tsconfig.build.tmp.json');
  const tscBin = req.resolve('typescript/bin/tsc', { paths: [ROOT] });

  const config = {
    extends: '../../tsconfig.base.json',
    compilerOptions: {
      outDir: 'dist',
      declaration: true,
      declarationMap: true,
      emitDeclarationOnly: true,
      noEmit: false,
      jsx: 'react-jsx',
    },
    include: ['src/**/*'],
  };

  writeFileSync(tmpTsconfig, JSON.stringify(config, null, 2), 'utf8');
  try {
    const res = spawnSync(process.execPath, [tscBin, '-p', tmpTsconfig], {
      cwd: pkgRoot,
      stdio: 'pipe',
      encoding: 'utf8',
    });
    if (res.status !== 0) {
      // Fall back to keeping build non-blocking only when cross-package paths differ,
      // otherwise surface TypeScript declaration errors clearly.
      const output = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim();
      throw new Error(`Declaration emit failed for ${pkg.name}:\n${output}`);
    }
  } finally {
    if (existsSync(tmpTsconfig)) rmSync(tmpTsconfig, { force: true });
    if (!existsSync(distDir)) mkdirSync(distDir, { recursive: true });
  }
}

async function buildPackage(pkg) {
  const pkgRoot = join(ROOT, pkg.dir);
  const entry = join(pkgRoot, 'src', 'index.ts');
  const distDir = join(pkgRoot, 'dist');
  const external = externalDepsFor(pkg.dir);

  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });

  await Promise.all([
    esbuild.build({
      entryPoints: [entry],
      outfile: join(distDir, 'index.mjs'),
      bundle: true,
      format: 'esm',
      platform: pkg.platform,
      target: 'node20',
      sourcemap: true,
      jsx: 'automatic',
      external,
    }),
    esbuild.build({
      entryPoints: [entry],
      outfile: join(distDir, 'index.cjs'),
      bundle: true,
      format: 'cjs',
      platform: pkg.platform,
      target: 'node20',
      sourcemap: true,
      jsx: 'automatic',
      external,
    }),
  ]);

  if (pkg.name === '@ai-news/block-renderer') {
    const cliExternal = [
      ...builtinModules,
      ...builtinModules.map((mod) => `node:${mod}`),
      'tailwindcss',
      'playwright',
      'playwright-core',
      '@playwright/test',
      'mermaid',
      'three',
      'maplibre-gl',
    ];
    await Promise.all([
      esbuild.build({
        entryPoints: [join(pkgRoot, 'src', 'cli.ts')],
        outfile: join(distDir, 'cli.cjs'),
        bundle: true,
        format: 'cjs',
        platform: 'node',
        target: 'node20',
        tsconfig: join(ROOT, 'tsconfig.base.json'),
        nodePaths: [
          join(ROOT, 'node_modules'),
          join(ROOT, 'apps', 'web', 'node_modules'),
          join(ROOT, 'libs', 'blocks-ui', 'node_modules'),
          join(ROOT, 'libs', 'media', 'node_modules'),
          join(ROOT, 'libs', 'schemas', 'node_modules'),
          join(ROOT, 'libs', 'shared', 'node_modules'),
        ],
        plugins: [ignoreCssPlugin],
        sourcemap: true,
        jsx: 'automatic',
        external: cliExternal,
      }),
      esbuild.build({
        entryPoints: [join(pkgRoot, 'src', 'embed-entry.ts')],
        outfile: join(distDir, 'embed.browser.js'),
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: ['es2020'],
        minify: true,
        sourcemap: true,
      }),
      esbuild.build({
        entryPoints: [join(pkgRoot, 'src', 'geo-hydration-entry.ts')],
        outfile: join(distDir, 'geo-hydration.browser.js'),
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: ['es2020'],
        tsconfig: join(ROOT, 'tsconfig.base.json'),
        nodePaths: [
          join(ROOT, 'node_modules'),
          join(ROOT, 'libs', 'blocks-ui', 'node_modules'),
          join(ROOT, 'libs', 'media', 'node_modules'),
        ],
        plugins: [ignoreCssPlugin, browserMediaAliasPlugin],
        minify: true,
        sourcemap: true,
      }),
    ]);
  }

  if (!skipTypes) {
    emitDeclarations(pkg);
  }

  console.log(`Built ${pkg.name} -> ${resolve(distDir)}`);
}

(async () => {
  for (const pkg of targets) {
    await buildPackage(pkg);
  }
  console.log(`Completed standalone builds for ${targets.length} package(s).`);
})().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
