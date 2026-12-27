#!/usr/bin/env node
/**
 * Builds GlobalPulse release artifacts for Windows (win32-x64) and Android
 * arm64 (Termux / bionic compatible, zero glibc binaries, zero npm install).
 *
 * Artifacts written to `dist/releases/`:
 *   Windows x64:
 *     - globalpulse-api-win32-x64.exe           (Node.js SEA, embedded Prisma WASM)
 *     - globalpulse-mcp-server-win32-x64.exe    (Node.js SEA, embedded Prisma WASM)
 *     - globalpulse-worker-win32-x64.exe        (Node.js SEA, embedded Prisma WASM)
 *     - globalpulse-web-win32-x64.zip           (Node.js SEA launcher + Next.js standalone)
 *     - globalpulse-block-studio-win32-x64.zip  (Node.js SEA launcher + Next.js standalone)
 *   Android arm64 (Termux / Linux arm64 portable bundles):
 *     - globalpulse-api-android-arm64.tar.gz
 *     - globalpulse-mcp-server-android-arm64.tar.gz
 *     - globalpulse-worker-android-arm64.tar.gz
 *     - globalpulse-web-android-arm64.tar.gz
 *     - globalpulse-block-studio-android-arm64.tar.gz
 *
 * Usage:
 *   node scripts/build-release.mjs --target=win32-x64|android-arm64|all [--app=api,mcp-server,worker,web,block-studio] [--skip-next-build] [--no-sea]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASES_DIR = join(ROOT, 'dist', 'releases');
const STAGE_DIR = join(ROOT, 'dist', 'release-stage');
const PRISMA_WASM = join(ROOT, 'libs', 'database', 'generated', 'client', 'query_compiler_bg.wasm');
const NODE_SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const BACKEND_APPS = [
  { id: 'api', entry: 'apps/api/src/main.ts', defaultPort: 4000, maxOldSpaceMb: 192 },
  { id: 'mcp-server', entry: 'apps/mcp-server/src/main.ts', defaultPort: 4001, maxOldSpaceMb: 160 },
  { id: 'worker', entry: 'apps/worker/src/main.ts', defaultPort: null, maxOldSpaceMb: 128 },
  {
    id: 'server',
    entry: 'scripts/all-in-one.ts',
    defaultPort: 4000,
    maxOldSpaceMb: 256,
    allInOne: true,
  },
];

const NEXT_APPS = [
  {
    id: 'web',
    pkgName: '@ai-news/web',
    dir: 'apps/web',
    portEnv: ['WEB_PORT', 'PORT'],
    defaultPort: 3002,
    maxOldSpaceMb: 192,
  },
  {
    id: 'block-studio',
    pkgName: '@ai-news/block-studio-app',
    dir: 'apps/block-studio',
    portEnv: ['STUDIO_PORT', 'PORT'],
    defaultPort: 3003,
    maxOldSpaceMb: 128,
  },
];

const ALL_APP_IDS = [...BACKEND_APPS.map((a) => a.id), ...NEXT_APPS.map((a) => a.id)];

const OPTIONAL_EXTERNALS = [
  'sharp',
  'fsevents',
  'playwright',
  'playwright-core',
  '@playwright/test',
  '@nestjs/websockets',
  '@nestjs/websockets/socket-module',
  '@nestjs/microservices',
  '@nestjs/microservices/microservices-module',
  '@nestjs/platform-express',
  '@mercuriusjs/gateway',
  '@apollo/subgraph',
  'ts-morph',
  'class-transformer',
  'class-validator',
  '@fastify/view',
  '@fastify/multipart',
  'bufferutil',
  'utf-8-validate',
  'pg-native',
  'cpu-features',
];

const NATIVE_EXTS = new Set(['.node', '.so', '.dll', '.exe', '.dylib']);

function parseArgs(argv) {
  const opts = {
    target: 'all',
    apps: new Set(ALL_APP_IDS),
    skipNextBuild: false,
    skipStaticExport: false,
    noSea: false,
    minify: true,
  };
  for (const arg of argv) {
    if (arg.startsWith('--target=')) {
      opts.target = arg.slice('--target='.length);
    } else if (arg.startsWith('--app=')) {
      const list = arg
        .slice('--app='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const id of list) {
        if (!ALL_APP_IDS.includes(id)) {
          throw new Error(`Unknown app "${id}". Valid apps: ${ALL_APP_IDS.join(', ')}`);
        }
      }
      opts.apps = new Set(list);
    } else if (arg === '--skip-next-build') {
      opts.skipNextBuild = true;
    } else if (arg === '--skip-static-export') {
      opts.skipStaticExport = true;
    } else if (arg === '--no-sea') {
      opts.noSea = true;
    } else if (arg === '--no-minify') {
      opts.minify = false;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/build-release.mjs --target=win32-x64|android-arm64|all [--app=api,mcp-server,worker,server,web,block-studio] [--skip-next-build] [--skip-static-export] [--no-sea] [--no-minify]'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!['win32-x64', 'android-arm64', 'all'].includes(opts.target)) {
    throw new Error(`Unknown target "${opts.target}". Valid: win32-x64, android-arm64, all`);
  }
  return opts;
}

function loadEsbuild() {
  const req = createRequire(join(ROOT, 'package.json'));
  const tsxPkg = dirname(req.resolve('tsx/package.json'));
  const esbuildPath = req.resolve('esbuild', { paths: [ROOT, tsxPkg] });
  return req(esbuildPath);
}

function run(cmd, args, options = {}) {
  const res = spawnSync(cmd, args, {
    cwd: options.cwd ?? ROOT,
    stdio: options.stdio ?? 'inherit',
    env: { ...process.env, ...(options.env ?? {}) },
    shell: options.shell ?? false,
    encoding: options.encoding,
  });
  if (res.status !== 0 && !options.allowFail) {
    throw new Error(
      `Command failed (${res.status}): ${cmd} ${args.join(' ')}${res.stderr ? `\n${res.stderr}` : ''}`
    );
  }
  return res;
}

/**
 * Patches Prisma's generated client during esbuild bundling so it loads
 * `query_compiler_bg.wasm` either from embedded Node.js SEA assets or from
 * the directory containing `app.cjs` (regardless of `process.cwd()`).
 */
const prismaWasmPlugin = {
  name: 'prisma-wasm-sea-loader',
  setup(build) {
    build.onLoad(
      { filter: /libs[\\/]database[\\/]generated[\\/]client[\\/]index\.js$/ },
      (args) => {
        let src = readFileSync(args.path, 'utf8');
        const wasmNeedle =
          "const queryCompilerWasmFilePath = require('path').join(config.dirname, 'query_compiler_bg.wasm')\n" +
          "        const queryCompilerWasmFileBytes = require('fs').readFileSync(queryCompilerWasmFilePath)";
        const wasmNeedleCRLF = wasmNeedle.replace(/\n/g, '\r\n');

        const replacement = `let queryCompilerWasmFileBytes
        try {
          const sea = require('node:sea')
          if (sea && typeof sea.isSea === 'function' && sea.isSea()) {
            queryCompilerWasmFileBytes = Buffer.from(sea.getRawAsset('query_compiler_bg.wasm'))
          }
        } catch {}
        if (!queryCompilerWasmFileBytes) {
          const queryCompilerWasmFilePath = require('path').join(__dirname, 'query_compiler_bg.wasm')
          queryCompilerWasmFileBytes = require('fs').readFileSync(queryCompilerWasmFilePath)
        }`;

        if (src.includes(wasmNeedle)) {
          src = src.replace(wasmNeedle, replacement);
        } else if (src.includes(wasmNeedleCRLF)) {
          src = src.replace(wasmNeedleCRLF, replacement);
        } else {
          throw new Error(
            'Could not locate Prisma query_compiler_bg.wasm loader snippet to patch.'
          );
        }

        // Skip cwd-relative schema.prisma lookup when bundled; keep __dirname.
        src = src.replace(
          /if \(!fs\.existsSync\(path\.join\(__dirname, 'schema\.prisma'\)\)\) \{[\s\S]*?config\.isBundled = true\r?\n\}/,
          'config.isBundled = true'
        );

        return { contents: src, loader: 'js' };
      }
    );
  },
};

async function bundleBackendApp(esbuild, app, outFile, minify = true) {
  mkdirSync(dirname(outFile), { recursive: true });
  await esbuild.build({
    entryPoints: [join(ROOT, app.entry)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: outFile,
    tsconfig: join(ROOT, 'tsconfig.base.json'),
    plugins: [prismaWasmPlugin],
    external: OPTIONAL_EXTERNALS,
    minify,
    keepNames: true,
    logLevel: 'warning',
    legalComments: 'none',
    define: {
      'import.meta.url': '__gpImportMetaUrl',
    },
    banner: {
      js: "// GlobalPulse standalone bundle (Windows SEA / Android arm64 Termux)\nvar __gpImportMetaUrl = require('node:url').pathToFileURL(__filename).href;\n",
    },
  });
  const mb = (statSync(outFile).size / 1024 / 1024).toFixed(2);
  console.log(
    `[bundle] ${app.id} -> ${relative(ROOT, outFile)} (${mb} MB${minify ? ', minified' : ''})`
  );
}

function generateNextLauncherSource(app) {
  const portExpr = app.portEnv.map((k) => `process.env.${k}`).join(' || ');
  return `// GlobalPulse ${app.id} standalone launcher (Node.js SEA)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\\r?\\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

const exeDir = path.dirname(process.execPath);
loadDotEnv(process.env.ENV_FILE ? path.resolve(process.env.ENV_FILE) : path.join(process.cwd(), '.env'));
loadDotEnv(path.join(exeDir, '.env'));

const port = ${portExpr} || '${app.defaultPort}';
const host = process.env.HOST || process.env.HOSTNAME || '0.0.0.0';
process.env.PORT = String(port);
process.env.HOSTNAME = host;
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const appRoot = path.join(exeDir, 'app');
const candidates = [
  path.join(appRoot, '${app.dir}', 'server.js'),
  path.join(appRoot, 'server.js'),
];
const serverFile = candidates.find((p) => fs.existsSync(p));
if (!serverFile) {
  console.error('[${app.id}] Could not find standalone server.js under:', appRoot);
  process.exit(1);
}

process.chdir(path.dirname(serverFile));
console.log('[${app.id}] starting on http://' + host + ':' + port);
const diskRequire = createRequire(serverFile);
diskRequire(serverFile);
`;
}

function generateShellLauncher(app, isNextApp) {
  const defaultMaxOldSpace = `--max-old-space-size=${app.maxOldSpaceMb || 192}`;
  if (isNextApp) {
    const portAssign =
      app.portEnv.map((k) => `\${${k}:-`).join('') +
      app.defaultPort +
      '}'.repeat(app.portEnv.length);
    return `#!/usr/bin/env sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>=20) is required. On Termux run: pkg install nodejs-lts" >&2
  exit 1
fi

if [ -n "\${ENV_FILE:-}" ] && [ -f "$ENV_FILE" ]; then
  set -a; . "$ENV_FILE"; set +a
elif [ -f "$PWD/.env" ]; then
  set -a; . "$PWD/.env"; set +a
elif [ -f "$DIR/.env" ]; then
  set -a; . "$DIR/.env"; set +a
fi

export NODE_OPTIONS="\${NODE_OPTIONS:-${defaultMaxOldSpace}}"
export NODE_ENV="\${NODE_ENV:-production}"
export HOSTNAME="\${HOST:-\${HOSTNAME:-0.0.0.0}}"
export PORT="${portAssign}"

if [ -f "$DIR/app/${app.dir}/server.js" ]; then
  cd "$DIR/app/${app.dir}"
  exec node --optimize-for-size "./server.js" "$@"
elif [ -f "$DIR/app/server.js" ]; then
  cd "$DIR/app"
  exec node --optimize-for-size "./server.js" "$@"
else
  echo "Error: standalone server.js not found in $DIR/app" >&2
  exit 1
fi
`;
  }

  return `#!/usr/bin/env sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>=20) is required. On Termux run: pkg install nodejs-lts" >&2
  exit 1
fi

export NODE_OPTIONS="\${NODE_OPTIONS:-${defaultMaxOldSpace}}"
exec node --optimize-for-size "$DIR/app.cjs" "$@"
`;
}

function writeReadme(targetDir, app, platform) {
  const name = `globalpulse-${app.id}`;
  const content =
    platform === 'android-arm64'
      ? `GlobalPulse ${app.id} (android-arm64 / Termux portable bundle)
================================================================

Requirements:
  - Node.js >= 20 (on Termux: pkg install nodejs-lts)
  - No pnpm install, no root, no proot, no glibc required.

Usage:
  chmod +x ./${name}
  ./${name}
${app.defaultPort ? `\nEnvironment:\n  PORT=${app.defaultPort}  HOST=0.0.0.0  ENV_FILE=/path/to/.env\n` : '\nEnvironment:\n  DATABASE_URL=...  REDIS_URL=...  ENV_FILE=/path/to/.env\n'}`
      : `GlobalPulse ${app.id} (win32-x64)
===================================

Usage:
  .\\${name}.exe
${app.defaultPort ? `\nEnvironment:\n  PORT=${app.defaultPort}  HOST=0.0.0.0  ENV_FILE=C:\\path\\to\\.env\n` : '\nEnvironment:\n  DATABASE_URL=...  REDIS_URL=...  ENV_FILE=C:\\path\\to\\.env\n'}
Keep the \`app/\` folder next to \`${name}.exe\`.
`;
  writeFileSync(join(targetDir, 'README.txt'), content, 'utf8');
}

function supportsNativeBuildSea() {
  const res = run(process.execPath, ['--help'], {
    stdio: 'pipe',
    encoding: 'utf8',
    allowFail: true,
  });
  return (res.stdout || '').includes('--build-sea');
}

function buildWindowsSea(mainScript, outputExe, assets = {}, workDir) {
  if (process.platform !== 'win32') {
    throw new Error(
      'Windows SEA executables must be built on a win32 host (e.g. windows-latest runner).'
    );
  }
  mkdirSync(workDir, { recursive: true });
  mkdirSync(dirname(outputExe), { recursive: true });

  const seaConfigPath = join(workDir, 'sea-config.json');

  if (supportsNativeBuildSea()) {
    const seaConfig = {
      main: mainScript,
      mainFormat: 'commonjs',
      output: outputExe,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: false,
      ...(Object.keys(assets).length > 0 ? { assets } : {}),
    };
    writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), 'utf8');
    console.log(`[sea] Building with node --build-sea -> ${relative(ROOT, outputExe)}`);
    run(process.execPath, ['--build-sea', seaConfigPath]);
  } else {
    const blobPath = join(workDir, 'sea-prep.blob');
    const seaConfig = {
      main: mainScript,
      output: blobPath,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: false,
      ...(Object.keys(assets).length > 0 ? { assets } : {}),
    };
    writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), 'utf8');
    console.log(`[sea] Generating blob -> ${relative(ROOT, blobPath)}`);
    run(process.execPath, ['--experimental-sea-config', seaConfigPath]);

    copyFileSync(process.execPath, outputExe);

    // Best-effort signature removal so Windows doesn't warn about a modified signature.
    const signtool = run('where', ['signtool'], {
      stdio: 'pipe',
      encoding: 'utf8',
      allowFail: true,
    });
    if (signtool.status === 0) {
      run('signtool', ['remove', '/s', outputExe], { allowFail: true });
    }

    console.log(`[sea] Injecting blob via postject -> ${relative(ROOT, outputExe)}`);
    if (process.platform === 'win32') {
      const cmdLine = [
        'npx.cmd',
        '--yes',
        'postject@1.0.0-alpha.6',
        `"${outputExe}"`,
        'NODE_SEA_BLOB',
        `"${blobPath}"`,
        '--sentinel-fuse',
        NODE_SEA_FUSE,
        '--overwrite',
      ].join(' ');
      run(cmdLine, [], { shell: true });
    } else {
      run('npx', [
        '--yes',
        'postject@1.0.0-alpha.6',
        outputExe,
        'NODE_SEA_BLOB',
        blobPath,
        '--sentinel-fuse',
        NODE_SEA_FUSE,
        '--overwrite',
      ]);
    }
  }

  const mb = (statSync(outputExe).size / 1024 / 1024).toFixed(2);
  console.log(`[sea] Built ${relative(ROOT, outputExe)} (${mb} MB)`);
}

function buildNextApp(app) {
  console.log(`[next] Building ${app.pkgName} (${app.dir})...`);
  const env = {
    NEXT_TELEMETRY_DISABLED: '1',
    NODE_ENV: 'production',
  };
  if (process.platform === 'win32') {
    run(`pnpm.cmd --filter ${app.pkgName} build`, [], { shell: true, env });
  } else {
    run('pnpm', ['--filter', app.pkgName, 'build'], { env });
  }
}

function hoistPnpmStandalone(destAppDir, appDir) {
  const pnpmDir = join(destAppDir, 'node_modules', '.pnpm');
  if (!existsSync(pnpmDir)) return;

  const rootNm = join(destAppDir, 'node_modules');
  const copyPkg = (src, dest) => {
    if (!existsSync(src) || existsSync(dest)) return;
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(src, dest, { recursive: true, dereference: true });
  };

  for (const storeEntry of readdirSync(pnpmDir, { withFileTypes: true })) {
    if (!storeEntry.isDirectory()) continue;
    const innerNm = join(pnpmDir, storeEntry.name, 'node_modules');
    if (!existsSync(innerNm)) continue;
    for (const pkgEntry of readdirSync(innerNm, { withFileTypes: true })) {
      if (!pkgEntry.isDirectory()) continue;
      if (pkgEntry.name.startsWith('@')) {
        const scopeDir = join(innerNm, pkgEntry.name);
        for (const scopedPkg of readdirSync(scopeDir, { withFileTypes: true })) {
          if (!scopedPkg.isDirectory()) continue;
          copyPkg(join(scopeDir, scopedPkg.name), join(rootNm, pkgEntry.name, scopedPkg.name));
        }
      } else {
        copyPkg(join(innerNm, pkgEntry.name), join(rootNm, pkgEntry.name));
      }
    }
  }

  // Remove the pnpm store and any dereferenced app-local duplicates so Node
  // resolves every dependency cleanly from the single hoisted node_modules/.
  rmSync(pnpmDir, { recursive: true, force: true });
  const appNm = join(destAppDir, appDir, 'node_modules');
  if (existsSync(appNm)) {
    rmSync(appNm, { recursive: true, force: true });
  }
}

function stageNextStandalone(app, destAppDir, stripNative) {
  const appRoot = join(ROOT, app.dir);
  const standaloneDir = join(appRoot, '.next', 'standalone');
  if (!existsSync(standaloneDir)) {
    throw new Error(
      `Missing standalone output at ${standaloneDir}. Ensure output: 'standalone' is set.`
    );
  }

  rmSync(destAppDir, { recursive: true, force: true });
  mkdirSync(destAppDir, { recursive: true });
  cpSync(standaloneDir, destAppDir, { recursive: true, dereference: true });
  hoistPnpmStandalone(destAppDir, app.dir);

  const serverSubdir = existsSync(join(destAppDir, app.dir, 'server.js'))
    ? join(destAppDir, app.dir)
    : destAppDir;

  const staticSrc = join(appRoot, '.next', 'static');
  if (existsSync(staticSrc)) {
    cpSync(staticSrc, join(serverSubdir, '.next', 'static'), { recursive: true });
  }

  const publicSrc = join(appRoot, 'public');
  if (existsSync(publicSrc)) {
    cpSync(publicSrc, join(serverSubdir, 'public'), { recursive: true });
  }

  if (stripNative) {
    removeNativeFiles(destAppDir);
  }
}

function removeNativeFiles(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name.startsWith('sharp') ||
        entry.name === '@img' ||
        (entry.name.startsWith('swc-') && full.includes('@next'))
      ) {
        rmSync(full, { recursive: true, force: true });
        continue;
      }
      removeNativeFiles(full);
    } else if (entry.isFile() && NATIVE_EXTS.has(extname(entry.name).toLowerCase())) {
      rmSync(full, { force: true });
    }
  }
}

function assertNoNativeFiles(dir) {
  const found = [];
  function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && NATIVE_EXTS.has(extname(entry.name).toLowerCase())) {
        found.push(relative(dir, full));
      }
    }
  }
  walk(dir);
  if (found.length > 0) {
    throw new Error(`Native binaries found in Android portable bundle:\n  ${found.join('\n  ')}`);
  }
}

function createTarGz(sourceDir, outFile) {
  mkdirSync(dirname(outFile), { recursive: true });
  if (existsSync(outFile)) rmSync(outFile, { force: true });
  run('tar', ['-czf', outFile, '-C', sourceDir, '.']);
  const mb = (statSync(outFile).size / 1024 / 1024).toFixed(2);
  console.log(`[archive] ${relative(ROOT, outFile)} (${mb} MB)`);
}

function createZip(sourceDir, outFile) {
  mkdirSync(dirname(outFile), { recursive: true });
  if (existsSync(outFile)) rmSync(outFile, { force: true });
  if (process.platform === 'win32') {
    const srcEsc = sourceDir.replace(/'/g, "''");
    const outEsc = outFile.replace(/'/g, "''");
    run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${srcEsc}\\*' -DestinationPath '${outEsc}' -Force`,
    ]);
  } else {
    run('zip', ['-r', '-q', outFile, '.'], { cwd: sourceDir });
  }
  const mb = (statSync(outFile).size / 1024 / 1024).toFixed(2);
  console.log(`[archive] ${relative(ROOT, outFile)} (${mb} MB)`);
}

function writeChecksums() {
  if (!existsSync(RELEASES_DIR)) return;
  const files = readdirSync(RELEASES_DIR)
    .filter((f) => f !== 'SHA256SUMS.txt' && statSync(join(RELEASES_DIR, f)).isFile())
    .sort();
  if (files.length === 0) return;
  const lines = files.map((file) => {
    const hash = createHash('sha256')
      .update(readFileSync(join(RELEASES_DIR, file)))
      .digest('hex');
    return `${hash}  ${file}`;
  });
  writeFileSync(join(RELEASES_DIR, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`, 'utf8');
  console.log(`[checksums] Wrote SHA256SUMS.txt (${files.length} files)`);
}

function buildNextStaticExport(app) {
  console.log(`[static] Exporting ${app.pkgName} (${app.dir}) with STATIC_EXPORT=1...`);
  const env = {
    NEXT_TELEMETRY_DISABLED: '1',
    NODE_ENV: 'production',
    STATIC_EXPORT: '1',
    ...(app.id === 'block-studio'
      ? {
          STATIC_BASE_PATH: '/studio',
          NEXT_PUBLIC_API_URL: '',
          NEXT_PUBLIC_WEB_URL: '/',
          NEXT_PUBLIC_CMS_URL: '/',
        }
      : {
          NEXT_PUBLIC_API_URL: '',
          NEXT_PUBLIC_STUDIO_URL: '/studio',
          NEXT_PUBLIC_MCP_URL: '/mcp',
        }),
  };
  if (process.platform === 'win32') {
    run(`pnpm.cmd --filter ${app.pkgName} build`, [], { shell: true, env });
  } else {
    run('pnpm', ['--filter', app.pkgName, 'build'], { env });
  }
  const outDir = join(ROOT, app.dir, 'out');
  if (!existsSync(outDir)) {
    throw new Error(`Missing static export output at ${outDir}.`);
  }
  return outDir;
}

function copyStaticExportsInto(targetDir, staticExports) {
  const mapping = [
    ['web', 'static-web'],
    ['block-studio', 'static-studio'],
  ];
  for (const [id, folderName] of mapping) {
    const src = staticExports.get(id);
    if (!src || !existsSync(src)) continue;
    cpSync(src, join(targetDir, folderName), { recursive: true });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const wantWin = opts.target === 'all' || opts.target === 'win32-x64';
  const wantAndroid = opts.target === 'all' || opts.target === 'android-arm64';

  mkdirSync(RELEASES_DIR, { recursive: true });
  rmSync(STAGE_DIR, { recursive: true, force: true });
  mkdirSync(STAGE_DIR, { recursive: true });

  const esbuild = loadEsbuild();
  const staticExports = new Map();

  // 1. Next.js apps: web, block-studio (standalone + optional static export)
  for (const app of NEXT_APPS) {
    const needStaticForAllInOne = opts.apps.has('server') && !opts.skipStaticExport;
    if (!opts.apps.has(app.id) && !needStaticForAllInOne) continue;

    if (opts.apps.has(app.id)) {
      if (!opts.skipNextBuild) {
        buildNextApp(app);
      }

      if (wantWin) {
        const winDir = join(STAGE_DIR, `win-${app.id}`);
        mkdirSync(winDir, { recursive: true });
        stageNextStandalone(app, join(winDir, 'app'), false);
        writeReadme(winDir, app, 'win32-x64');

        if (!opts.noSea) {
          const launcherSrc = join(STAGE_DIR, `launcher-${app.id}.cjs`);
          writeFileSync(launcherSrc, generateNextLauncherSource(app), 'utf8');
          buildWindowsSea(
            launcherSrc,
            join(winDir, `globalpulse-${app.id}.exe`),
            {},
            join(STAGE_DIR, `sea-${app.id}`)
          );
          createZip(winDir, join(RELEASES_DIR, `globalpulse-${app.id}-win32-x64.zip`));
        } else {
          console.log(`[skip-sea] Staged ${app.id} standalone at ${relative(ROOT, winDir)}`);
        }
      }

      if (wantAndroid) {
        const androidDir = join(STAGE_DIR, `android-${app.id}`);
        mkdirSync(androidDir, { recursive: true });
        stageNextStandalone(app, join(androidDir, 'app'), true);
        const launcher = join(androidDir, `globalpulse-${app.id}`);
        writeFileSync(launcher, generateShellLauncher(app, true), 'utf8');
        try {
          chmodSync(launcher, 0o755);
        } catch {
          // Windows NTFS ignores POSIX mode bits.
        }
        writeReadme(androidDir, app, 'android-arm64');
        assertNoNativeFiles(androidDir);
        createTarGz(androidDir, join(RELEASES_DIR, `globalpulse-${app.id}-android-arm64.tar.gz`));
      }
    }

    if (!opts.skipStaticExport) {
      const existingOut = join(ROOT, app.dir, 'out');
      const outDir =
        opts.skipNextBuild && existsSync(existingOut) ? existingOut : buildNextStaticExport(app);
      const stagedStatic = join(STAGE_DIR, `static-${app.id}`);
      cpSync(outDir, stagedStatic, { recursive: true });
      staticExports.set(app.id, stagedStatic);
      createTarGz(stagedStatic, join(RELEASES_DIR, `globalpulse-${app.id}-static.tar.gz`));
    }
  }

  // 2. Backend apps: api, mcp-server, worker, and combined all-in-one server
  for (const app of BACKEND_APPS) {
    if (!opts.apps.has(app.id)) continue;
    const bundlePath = join(STAGE_DIR, 'bundles', `${app.id}.cjs`);
    await bundleBackendApp(esbuild, app, bundlePath, opts.minify);

    if (wantWin) {
      if (opts.noSea) {
        const winDir = join(STAGE_DIR, `win-${app.id}`);
        mkdirSync(winDir, { recursive: true });
        copyFileSync(bundlePath, join(winDir, 'app.cjs'));
        copyFileSync(PRISMA_WASM, join(winDir, 'query_compiler_bg.wasm'));
        if (app.allInOne) copyStaticExportsInto(winDir, staticExports);
        console.log(`[skip-sea] Staged ${app.id} bundle at ${relative(ROOT, winDir)}`);
      } else if (app.allInOne) {
        const winDir = join(STAGE_DIR, `win-${app.id}`);
        mkdirSync(winDir, { recursive: true });
        buildWindowsSea(
          bundlePath,
          join(winDir, `globalpulse-${app.id}.exe`),
          { 'query_compiler_bg.wasm': PRISMA_WASM },
          join(STAGE_DIR, `sea-${app.id}`)
        );
        copyStaticExportsInto(winDir, staticExports);
        writeReadme(winDir, app, 'win32-x64');
        createZip(winDir, join(RELEASES_DIR, `globalpulse-${app.id}-win32-x64.zip`));
      } else {
        const outExe = join(RELEASES_DIR, `globalpulse-${app.id}-win32-x64.exe`);
        buildWindowsSea(
          bundlePath,
          outExe,
          { 'query_compiler_bg.wasm': PRISMA_WASM },
          join(STAGE_DIR, `sea-${app.id}`)
        );
      }
    }

    if (wantAndroid) {
      const androidDir = join(STAGE_DIR, `android-${app.id}`);
      mkdirSync(androidDir, { recursive: true });
      copyFileSync(bundlePath, join(androidDir, 'app.cjs'));
      copyFileSync(PRISMA_WASM, join(androidDir, 'query_compiler_bg.wasm'));
      if (app.allInOne) copyStaticExportsInto(androidDir, staticExports);
      const launcher = join(androidDir, `globalpulse-${app.id}`);
      writeFileSync(launcher, generateShellLauncher(app, false), 'utf8');
      try {
        chmodSync(launcher, 0o755);
      } catch {
        // Windows NTFS ignores POSIX mode bits; tar preserves them when built on Linux.
      }
      writeReadme(androidDir, app, 'android-arm64');
      assertNoNativeFiles(androidDir);
      createTarGz(androidDir, join(RELEASES_DIR, `globalpulse-${app.id}-android-arm64.tar.gz`));
    }
  }

  writeChecksums();
  console.log(`\nRelease build finished -> ${RELEASES_DIR}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(1);
});
