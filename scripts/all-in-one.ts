/**
 * GlobalPulse All-in-One Low-RAM Server
 *
 * Runs the entire platform inside ONE Node.js process (one V8 isolate, one
 * Prisma WASM query compiler, one PostgreSQL pool, one queue/event broker).
 *
 * Default mode (SINGLE_PORT=true): ONE public listener on HOST:PORT (default
 * 0.0.0.0:4000; honours any injected PORT & HOST) maps every app:
 *   - /api/*, /health*, /graphql, /graphiql, /docs/*, /openapi.json,
 *     /.well-known/*, /oauth/*, /rss.xml, /atom.xml, /sitemap.xml, /feeds/*
 *       -> NestJS + Fastify API Gateway (internal loopback port)
 *   - /mcp, /mcp/*, /messages, /messages/*, /sse
 *       -> MCP Streamable HTTP Server (internal loopback port)
 *   - /studio, /studio/*
 *       -> Static Block Studio (static-studio/, built with basePath: '/studio')
 *   - /kiosk, /wall
 *       -> 301 /display/
 *   - /*
 *       -> Static Web Portal (static-web/, with dynamic route fallbacks)
 *   - (in-process)
 *       -> Background Worker + Schedulers
 *
 * Multi-port mode (SINGLE_PORT=false): listens on PORT (4000), MCP_PORT (4001),
 * WEB_PORT (3002), and STUDIO_PORT (3003) separately.
 *
 * Env toggles:
 *   SINGLE_PORT=false     Use separate ports per service
 *   ENABLE_MCP=false      Skip MCP HTTP server
 *   ENABLE_WORKER=false   Skip background worker/schedulers
 *   STATIC_WEB_DIR=...    Override exported web `out/` dir (<baseDir>/static-web)
 *   STATIC_STUDIO_DIR=... Override exported studio `out/` dir (<baseDir>/static-studio)
 */
import '../apps/api/src/env';

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createLogger } from '@ai-news/observability';
import { db, prismaManager } from '@ai-news/database';
import { bullQueue, defaultQueue } from '@ai-news/jobs';
import {
  setStoryBroadcaster,
  setEngagementBroadcaster,
  setNotificationBroadcaster,
  setRealtimeBroadcaster,
  setSchedulingBroadcaster,
  SchedulingService,
} from '@ai-news/stories';
import { startServer } from '../apps/api/src/server';
import { cacheService } from '../apps/api/src/common/cache/cache.service';
import { RealtimeService } from '../apps/api/src/modules/realtime/realtime.service';
import { createMcpApp } from '../apps/mcp-server/src/server';
import { WorkerService } from '../apps/worker/src/worker.service';
import { startScheduler } from '../apps/worker/src/scheduler';

const logger = createLogger('all-in-one');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const API_ROUTE_PREFIXES = [
  '/api/',
  '/api',
  '/health',
  '/graphql',
  '/graphiql',
  '/docs/',
  '/openapi.json',
  '/.well-known/',
  '/oauth/',
  '/rss.xml',
  '/atom.xml',
  '/sitemap.xml',
  '/feeds/',
];

const MCP_ROUTE_PREFIXES = ['/mcp', '/messages', '/sse'];

const STUDIO_PREFIX = '/studio';

const WEB_DYNAMIC_FALLBACKS: Array<{ match: RegExp; file: string }> = [
  { match: /^\/admin\/stories\/[^/]+\/?$/, file: 'admin/stories/_/index.html' },
  { match: /^\/category\/[^/]+\/?$/, file: 'category/_/index.html' },
  { match: /^\/desks\/[^/]+\/?$/, file: 'desks/_/index.html' },
  { match: /^\/live\/[^/]+\/?$/, file: 'live/_/index.html' },
  { match: /^\/sources\/[^/]+\/?$/, file: 'sources/_/index.html' },
  { match: /^\/topics\/[^/]+\/?$/, file: 'topics/_/index.html' },
  { match: /^\/stories\/[^/]+\/amp\/?$/, file: 'stories/_/amp/index.html' },
  { match: /^\/stories\/[^/]+\/intelligence\/?$/, file: 'stories/_/intelligence/index.html' },
  { match: /^\/stories\/[^/]+\/?$/, file: 'stories/_/index.html' },
];

function isEnabled(value: string | undefined, fallback = true): boolean {
  if (value === undefined) return fallback;
  return !['0', 'false', 'no', 'off'].includes(value.trim().toLowerCase());
}

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => {
    if (prefix.endsWith('/')) {
      return pathname.startsWith(prefix) || pathname === prefix.slice(0, -1);
    }
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });
}

function getBaseDir(): string {
  try {
    const sea = require('node:sea') as { isSea?: () => boolean };
    if (sea && typeof sea.isSea === 'function' && sea.isSea()) {
      return path.dirname(process.execPath);
    }
  } catch {
    // Not running inside a Node.js SEA binary.
  }
  return __dirname;
}

function getListeningPort(server: http.Server): number {
  const addr = server.address() as AddressInfo | string | null;
  if (!addr || typeof addr === 'string') {
    throw new Error('Could not determine bound TCP port for internal server.');
  }
  return addr.port;
}

function proxyRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  targetHost: string,
  targetPort: number
): void {
  const upstreamHost = targetHost === '0.0.0.0' || targetHost === '::' ? '127.0.0.1' : targetHost;
  const origHost = req.headers.host || `${upstreamHost}:${targetPort}`;
  const fwdProto = (req.headers['x-forwarded-proto'] as string | undefined) || 'http';
  const fwdFor = req.headers['x-forwarded-for']
    ? `${String(req.headers['x-forwarded-for'])}, ${req.socket.remoteAddress || ''}`
    : req.socket.remoteAddress || '';

  const proxyReq = http.request(
    {
      hostname: upstreamHost,
      port: targetPort,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: origHost,
        'x-forwarded-host': (req.headers['x-forwarded-host'] as string | undefined) || origHost,
        'x-forwarded-proto': fwdProto,
        'x-forwarded-for': fwdFor,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );
  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ error: 'Upstream service unavailable', detail: err.message }));
  });
  req.pipe(proxyReq);
}

function serveStaticFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rootResolved: string,
  pathname: string,
  dynamicFallbacks?: Array<{ match: RegExp; file: string }>,
  enableFrameDeny = true
): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const safeRel = path.normalize(pathname).replace(/^([/\\])+/, '');
  const candidate = path.resolve(rootResolved, safeRel);
  const insideRoot = candidate === rootResolved || candidate.startsWith(rootResolved + path.sep);

  let filePath: string | null = null;
  if (insideRoot) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      filePath = candidate;
    } else {
      const indexCandidate = path.join(candidate, 'index.html');
      if (fs.existsSync(indexCandidate) && fs.statSync(indexCandidate).isFile()) {
        filePath = indexCandidate;
      } else {
        const htmlCandidate = `${candidate}.html`;
        if (fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
          filePath = htmlCandidate;
        }
      }
    }
  }

  if (!filePath && dynamicFallbacks) {
    for (const rule of dynamicFallbacks) {
      if (rule.match.test(pathname)) {
        const fallbackPath = path.join(rootResolved, rule.file);
        if (fs.existsSync(fallbackPath)) {
          filePath = fallbackPath;
          break;
        }
      }
    }
  }

  if (!filePath) {
    const notFoundPath = path.join(rootResolved, '404.html');
    if (fs.existsSync(notFoundPath)) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(notFoundPath).pipe(res);
    } else {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isImmutable = pathname.startsWith('/_next/static/');
  const headers: http.OutgoingHttpHeaders = {
    'content-type': contentType,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'cache-control': isImmutable ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
  };
  if (enableFrameDeny) {
    headers['x-frame-options'] = 'DENY';
  }

  res.writeHead(200, headers);
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(filePath).pipe(res);
}

interface GatewayOptions {
  host: string;
  port: number;
  apiPort: number;
  mcpPort: number | null;
  webRoot: string | null;
  studioRoot: string | null;
}

function createSinglePortGateway(options: GatewayOptions): http.Server {
  const webResolved = options.webRoot ? path.resolve(options.webRoot) : null;
  const studioResolved = options.studioRoot ? path.resolve(options.studioRoot) : null;

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const qIdx = rawUrl.indexOf('?');
    let pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (
      pathname === '/kiosk' ||
      pathname === '/kiosk/' ||
      pathname === '/wall' ||
      pathname === '/wall/'
    ) {
      res.writeHead(301, { location: '/display/' });
      res.end();
      return;
    }

    if (pathname === STUDIO_PREFIX) {
      res.writeHead(301, { location: `${STUDIO_PREFIX}/` });
      res.end();
      return;
    }

    if (options.mcpPort !== null && matchesPrefix(pathname, MCP_ROUTE_PREFIXES)) {
      proxyRequest(req, res, '127.0.0.1', options.mcpPort);
      return;
    }

    if (matchesPrefix(pathname, API_ROUTE_PREFIXES)) {
      proxyRequest(req, res, '127.0.0.1', options.apiPort);
      return;
    }

    if (studioResolved && pathname.startsWith(`${STUDIO_PREFIX}/`)) {
      const stripped = pathname.slice(STUDIO_PREFIX.length) || '/';
      serveStaticFile(req, res, studioResolved, stripped, undefined, false);
      return;
    }

    if (webResolved) {
      serveStaticFile(req, res, webResolved, pathname, WEB_DYNAMIC_FALLBACKS, true);
      return;
    }

    // No static web directory present: forward everything else to API.
    proxyRequest(req, res, '127.0.0.1', options.apiPort);
  });

  server.listen(options.port, options.host, () => {
    logger.info(
      `Single-port GlobalPulse gateway listening at http://${options.host}:${options.port}`
    );
  });

  return server;
}

function createStandaloneStaticServer(options: {
  name: string;
  rootDir: string;
  host: string;
  port: number;
  apiHost: string;
  apiPort: number;
  proxyPrefixes: string[];
  redirects?: Record<string, string>;
  dynamicFallbacks?: Array<{ match: RegExp; file: string }>;
}): http.Server {
  const rootResolved = path.resolve(options.rootDir);
  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const qIdx = rawUrl.indexOf('?');
    let pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (options.redirects && options.redirects[pathname]) {
      res.writeHead(301, { location: options.redirects[pathname] });
      res.end();
      return;
    }

    if (matchesPrefix(pathname, options.proxyPrefixes)) {
      proxyRequest(req, res, options.apiHost, options.apiPort);
      return;
    }

    serveStaticFile(
      req,
      res,
      rootResolved,
      pathname,
      options.dynamicFallbacks,
      options.name === 'web'
    );
  });

  server.listen(options.port, options.host, () => {
    logger.info(
      `Static ${options.name} server listening at http://${options.host}:${options.port} (${rootResolved})`
    );
  });

  return server;
}

async function closeHttpServer(server: http.Server | null): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
    server.closeAllConnections?.();
  });
}

async function bootstrapAllInOne(): Promise<void> {
  const singlePort = isEnabled(process.env.SINGLE_PORT, true);
  const publicPort = parseInt(process.env.PORT || '4000', 10);
  const publicHost = process.env.HOST || '0.0.0.0';
  const mcpPortCfg = parseInt(process.env.MCP_PORT || '4001', 10);
  const mcpHostCfg = process.env.MCP_HOST || publicHost;
  const webPortCfg = parseInt(process.env.WEB_PORT || '3002', 10);
  const studioPortCfg = parseInt(process.env.STUDIO_PORT || '3003', 10);
  const enableMcp = isEnabled(process.env.ENABLE_MCP, true);
  const enableWorker = isEnabled(process.env.ENABLE_WORKER, true);

  if (process.env.DATA_DIR) {
    logger.info(`Persistent data directory: ${process.env.DATA_DIR}`);
  }

  logger.info('Initializing shared Database Engine...');
  await db.initialize();

  const allowDemoSeed =
    process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_DATA === 'true';
  try {
    const existingStories = await db.stories.listPaginated({ limit: 1 }, 'org_default');
    if (allowDemoSeed && existingStories.total === 0) {
      logger.info('Database empty; auto-seeding canonical enterprise records...');
      const { seedDatabase } = await import('@ai-news/database');
      await seedDatabase(db);
    }
  } catch (seedErr) {
    logger.warn(`Auto-seeding check notice: ${String(seedErr)}`);
  }

  db.validateProductionConfiguration();

  const realtime = RealtimeService.getInstance();
  setStoryBroadcaster((ch, ev, data) => realtime.broadcast(ch, ev, data));
  setEngagementBroadcaster((ch, ev, data) => realtime.broadcast(ch, ev, data));
  setNotificationBroadcaster((ch, ev, data) => realtime.broadcast(ch, ev, data));
  setRealtimeBroadcaster((ch, ev, data) => realtime.broadcast(ch, ev, data));
  setSchedulingBroadcaster((ch, ev, data) => realtime.broadcast(ch, ev, data));

  const schedulingService = new SchedulingService(db);
  const schedulerIntervalMs = parseInt(process.env.SCHEDULER_INTERVAL_MS || '15000', 10);
  let schedulerRunning = false;
  const schedulerTimer = setInterval(async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      const published = await schedulingService.publishDueStories('org_default');
      if (published.length > 0) {
        logger.info(`Automated scheduler released ${published.length} scheduled stories live.`);
      }
    } catch (err: unknown) {
      logger.error(
        `Error in automated story scheduler: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      schedulerRunning = false;
    }
  }, schedulerIntervalMs);

  const apiHost = singlePort ? '127.0.0.1' : publicHost;
  const apiListenPort = singlePort ? 0 : publicPort;
  const apiApp = await startServer({ port: apiListenPort, host: apiHost });
  const boundApiPort = getListeningPort(apiApp.getHttpServer() as unknown as http.Server);

  let mcpServer: http.Server | null = null;
  let boundMcpPort: number | null = null;
  if (enableMcp) {
    const mcpApp = createMcpApp(db);
    mcpServer = mcpApp.httpServer;
    await new Promise<void>((resolve) => {
      mcpServer!.listen(singlePort ? 0 : mcpPortCfg, singlePort ? '127.0.0.1' : mcpHostCfg, () => {
        boundMcpPort = getListeningPort(mcpServer!);
        logger.info(
          `MCP Server listening at http://${singlePort ? '127.0.0.1' : mcpHostCfg}:${boundMcpPort}/mcp`
        );
        resolve();
      });
    });
  }

  let stopWorkerScheduler: (() => void) | null = null;
  if (enableWorker) {
    const workerService = new WorkerService(defaultQueue, db);
    stopWorkerScheduler = startScheduler(workerService, db);
    logger.info('In-process background worker handlers registered.');
  }

  const baseDir = getBaseDir();
  const webDir = process.env.STATIC_WEB_DIR || path.join(baseDir, 'static-web');
  const studioDir = process.env.STATIC_STUDIO_DIR || path.join(baseDir, 'static-studio');
  const hasWeb = fs.existsSync(webDir) && fs.statSync(webDir).isDirectory();
  const hasStudio = fs.existsSync(studioDir) && fs.statSync(studioDir).isDirectory();

  let gatewayServer: http.Server | null = null;
  let webServer: http.Server | null = null;
  let studioServer: http.Server | null = null;

  if (singlePort) {
    gatewayServer = createSinglePortGateway({
      host: publicHost,
      port: publicPort,
      apiPort: boundApiPort,
      mcpPort: boundMcpPort,
      webRoot: hasWeb ? webDir : null,
      studioRoot: hasStudio ? studioDir : null,
    });
  } else {
    if (hasWeb) {
      webServer = createStandaloneStaticServer({
        name: 'web',
        rootDir: webDir,
        host: publicHost,
        port: webPortCfg,
        apiHost: publicHost,
        apiPort: boundApiPort,
        proxyPrefixes: API_ROUTE_PREFIXES,
        redirects: {
          '/kiosk': '/display/',
          '/kiosk/': '/display/',
          '/wall': '/display/',
          '/wall/': '/display/',
        },
        dynamicFallbacks: WEB_DYNAMIC_FALLBACKS,
      });
    }
    if (hasStudio) {
      studioServer = createStandaloneStaticServer({
        name: 'block-studio',
        rootDir: studioDir,
        host: publicHost,
        port: studioPortCfg,
        apiHost: publicHost,
        apiPort: boundApiPort,
        proxyPrefixes: ['/api/', '/health'],
      });
    }
  }

  const origin = `http://${publicHost}:${publicPort}`;
  console.log(
    [
      '========================================================================',
      singlePort
        ? 'GlobalPulse All-in-One Server (Single-Port Low-RAM Mode)'
        : 'GlobalPulse All-in-One Server (Multi-Port Low-RAM Mode)',
      '========================================================================',
      singlePort
        ? `• Entry URL:      ${origin}`
        : `• API Gateway:    http://${publicHost}:${boundApiPort}`,
      singlePort
        ? `• Web Portal:     ${hasWeb ? `${origin}/` : 'no static-web/ folder found'}`
        : `• Web Portal:     ${hasWeb ? `http://${publicHost}:${webPortCfg}` : 'no static-web/ folder found'}`,
      singlePort
        ? `• Block Studio:   ${hasStudio ? `${origin}/studio/` : 'no static-studio/ folder found'}`
        : `• Block Studio:   ${hasStudio ? `http://${publicHost}:${studioPortCfg}` : 'no static-studio/ folder found'}`,
      singlePort
        ? `• API / GraphQL:  ${origin}/api  |  ${origin}/graphql  |  ${origin}/health`
        : `• Health:         http://${publicHost}:${boundApiPort}/health`,
      enableMcp
        ? singlePort
          ? `• MCP Server:     ${origin}/mcp`
          : `• MCP Server:     http://${mcpHostCfg}:${boundMcpPort}/mcp`
        : '• MCP Server:     disabled (ENABLE_MCP=false)',
      enableWorker ? '• Worker:         running in-process' : '• Worker:         disabled',
      `• Database:       ${db.isUsingPrisma() ? 'PostgreSQL (Prisma)' : 'In-Memory Engine'}`,
      '========================================================================',
    ].join('\n')
  );

  const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGBREAK'];
  let shuttingDown = false;
  for (const signal of signals) {
    process.once(signal, async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info(`Received ${signal}. Shutting down all-in-one server...`);
      clearInterval(schedulerTimer);
      stopWorkerScheduler?.();
      try {
        await Promise.all([
          closeHttpServer(gatewayServer),
          closeHttpServer(webServer),
          closeHttpServer(studioServer),
          closeHttpServer(mcpServer),
        ]);
        await apiApp.close();
        await cacheService.disconnect();
        await bullQueue.closeAll();
        await defaultQueue.disconnect();
        await prismaManager.disconnect();
        logger.info('All-in-one server closed cleanly.');
        process.exit(0);
      } catch (err: unknown) {
        logger.error(`Error during shutdown: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
      }
    });
  }
}

bootstrapAllInOne().catch((err: unknown) => {
  logger.error(
    `Fatal all-in-one bootstrap error: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exit(1);
});
