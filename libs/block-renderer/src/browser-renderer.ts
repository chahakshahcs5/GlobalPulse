import path from 'node:path';
import { createRequire } from 'node:module';
import { TEMPLATE_CANVAS_PRESETS, type BlockTemplateCanvas } from '@ai-news/schemas';
import {
  extractPrimarySvgFromHtml,
  stripScriptsFromHtml,
  wrapHtmlDocumentAsSvg,
  type RenderedHtmlDocument,
} from './html-renderer';

export interface BrowserCaptureOptions {
  format: 'png' | 'webp' | 'jpeg' | 'pdf' | 'html' | 'svg';
  canvas: BlockTemplateCanvas;
  splitSlides?: boolean;
  quality?: number;
  timeoutMs?: number;
}

export interface CapturedSlideArtifact {
  index: number;
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
}

export interface BrowserCaptureResult {
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  slides?: CapturedSlideArtifact[];
}

interface PlaywrightElementLocator {
  screenshot: (options?: Record<string, unknown>) => Promise<Buffer>;
  boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
}

interface PlaywrightPage {
  setContent: (html: string, options?: { waitUntil?: string; timeout?: number }) => Promise<void>;
  setViewportSize?: (size: { width: number; height: number }) => Promise<void>;
  on?: (event: string, listener: (arg: unknown) => void) => void;
  waitForFunction: (
    fn: () => boolean,
    arg?: unknown,
    options?: { timeout?: number }
  ) => Promise<unknown>;
  evaluate: <T>(fn: () => T | Promise<T>) => Promise<T>;
  screenshot: (options?: Record<string, unknown>) => Promise<Buffer>;
  pdf: (options?: Record<string, unknown>) => Promise<Buffer>;
  content: () => Promise<string>;
  locator: (selector: string) => {
    count: () => Promise<number>;
    nth: (index: number) => PlaywrightElementLocator;
    first: () => PlaywrightElementLocator;
  };
  route: (
    pattern: string | RegExp,
    handler: (route: {
      request: () => { url: () => string };
      abort: () => Promise<void>;
      continue: () => Promise<void>;
    }) => Promise<void> | void
  ) => Promise<void>;
  close: () => Promise<void>;
}

interface PlaywrightContext {
  newPage: () => Promise<PlaywrightPage>;
  newCDPSession: (page: PlaywrightPage) => Promise<{
    send: (method: string, params?: Record<string, unknown>) => Promise<{ data?: string }>;
    detach: () => Promise<void>;
  }>;
  close: () => Promise<void>;
}

interface PlaywrightBrowser {
  isConnected: () => boolean;
  newContext: (options?: Record<string, unknown>) => Promise<PlaywrightContext>;
  on: (event: string, listener: () => void) => void;
  close: () => Promise<void>;
}

interface PlaywrightChromium {
  launch: (options?: Record<string, unknown>) => Promise<PlaywrightBrowser>;
}

let browserPromise: Promise<PlaywrightBrowser> | null = null;
let activeTasks = 0;
const maxConcurrency = Number(process.env.BLOCK_RENDER_CONCURRENCY || '4');
const waitQueue: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  if (activeTasks < maxConcurrency) {
    activeTasks += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(resolve);
  });
  activeTasks += 1;
}

function releaseSlot(): void {
  activeTasks = Math.max(0, activeTasks - 1);
  const next = waitQueue.shift();
  if (next) next();
}

function loadPlaywrightChromium(): PlaywrightChromium {
  const req = createRequire(path.join(process.cwd(), 'package.json'));
  const searchPaths = [
    process.cwd(),
    path.join(process.cwd(), 'libs', 'block-renderer'),
    path.join(process.cwd(), 'apps', 'api'),
  ];

  for (const modName of ['playwright', 'playwright-core', '@playwright/test']) {
    try {
      const resolved = req.resolve(modName, { paths: searchPaths });
      const loaded = req(resolved) as { chromium?: PlaywrightChromium };
      if (loaded?.chromium) return loaded.chromium;
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    'Playwright Chromium runtime is not installed. Ensure `playwright` or `playwright-core` and Chromium binaries are available.'
  );
}

async function getBrowser(): Promise<PlaywrightBrowser> {
  if (browserPromise) {
    const existing = await browserPromise.catch(() => null);
    if (existing && existing.isConnected()) return existing;
    browserPromise = null;
  }

  const chromium = loadPlaywrightChromium();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  browserPromise = chromium
    .launch({
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    })
    .then((browser) => {
      browser.on('disconnected', () => {
        browserPromise = null;
      });
      return browser;
    })
    .catch((err) => {
      browserPromise = null;
      throw err;
    });

  return browserPromise;
}

export async function shutdownBrowserRenderer(): Promise<void> {
  if (!browserPromise) return;
  const current = await browserPromise.catch(() => null);
  browserPromise = null;
  if (current && current.isConnected()) {
    await current.close();
  }
}

function isBlockedNetworkUrl(urlStr: string): boolean {
  if (urlStr.startsWith('about:') || urlStr.startsWith('data:') || urlStr.startsWith('blob:')) {
    return false;
  }
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol === 'file:') return true;
    const host = parsed.hostname.toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal') {
      return true;
    }
    if (process.env.BLOCK_RENDER_ALLOW_PRIVATE_URLS !== 'true') {
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '[::1]' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function mimeForFormat(format: BrowserCaptureOptions['format']): string {
  switch (format) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'jpeg':
      return 'image/jpeg';
    case 'pdf':
      return 'application/pdf';
    case 'svg':
      return 'image/svg+xml; charset=utf-8';
    case 'html':
      return 'text/html; charset=utf-8';
  }
}

async function captureBoxWithCdp(
  context: PlaywrightContext,
  page: PlaywrightPage,
  box: { x: number; y: number; width: number; height: number },
  format: 'png' | 'jpeg' | 'webp',
  quality: number
): Promise<Buffer> {
  const cdp = await context.newCDPSession(page);
  try {
    const result = await cdp.send('Page.captureScreenshot', {
      format,
      ...(format !== 'png' ? { quality } : {}),
      fromSurface: true,
      captureBeyondViewport: true,
      clip: {
        x: Math.max(0, box.x),
        y: Math.max(0, box.y),
        width: Math.max(1, box.width),
        height: Math.max(1, box.height),
        scale: 1,
      },
    });
    return Buffer.from(result.data || '', 'base64');
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}

export async function withPreparedRenderPage<T>(
  doc: RenderedHtmlDocument,
  options: { canvas: BlockTemplateCanvas; scale?: number; timeoutMs?: number },
  fn: (args: {
    page: PlaywrightPage;
    context: PlaywrightContext;
    consoleErrors: string[];
    scale: number;
  }) => Promise<T>
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const canvas = options.canvas;
  const scale = options.scale ?? Math.min(3, Math.max(1, canvas.deviceScaleFactor || 2));

  await acquireSlot();
  let context: PlaywrightContext | null = null;
  try {
    const browser = await getBrowser();
    context = await browser.newContext({
      viewport: {
        width: canvas.width,
        height: canvas.height ?? 900,
      },
      deviceScaleFactor: scale,
    });

    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on?.('pageerror', (err) => {
      consoleErrors.push(err instanceof Error ? err.message : String(err));
    });
    page.on?.('console', (msg) => {
      const m = msg as { type?: () => string; text?: () => string };
      if (m.type?.() === 'error') {
        consoleErrors.push(m.text?.() || 'Console error');
      }
    });

    await page.route('**/*', async (route) => {
      if (isBlockedNetworkUrl(route.request().url())) {
        await route.abort();
      } else {
        await route.continue();
      }
    });

    await page.setContent(doc.html, { waitUntil: 'domcontentloaded', timeout: timeoutMs });

    await page
      .waitForFunction(
        () =>
          (window as unknown as { __BLOCK_RENDER_READY__?: boolean }).__BLOCK_RENDER_READY__ ===
          true,
        undefined,
        { timeout: Math.min(timeoutMs, 10_000) }
      )
      .catch(() => undefined);

    await page.evaluate(async () => {
      if (document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
      const imgs = Array.from(document.querySelectorAll('img'));
      if (imgs.length > 0) {
        await Promise.race([
          Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((resolve) => {
                    img.addEventListener('load', () => resolve(), { once: true });
                    img.addEventListener('error', () => resolve(), { once: true });
                  })
            )
          ),
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]);
      }
    });

    return await fn({ page, context, consoleErrors, scale });
  } finally {
    if (context) {
      await context.close().catch(() => undefined);
    }
    releaseSlot();
  }
}

export async function renderDocumentWithBrowser(
  doc: RenderedHtmlDocument,
  options: BrowserCaptureOptions
): Promise<BrowserCaptureResult> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const quality = options.quality ?? 92;
  const canvas = options.canvas;
  const scale =
    options.format === 'pdf' ? 1 : Math.min(3, Math.max(1, canvas.deviceScaleFactor || 2));

  return withPreparedRenderPage(doc, { canvas, scale, timeoutMs }, async ({ page, context }) => {
    const rootLocator = page.locator('#render-root').first();
    const rootBox = (await rootLocator.boundingBox()) ?? {
      x: 0,
      y: 0,
      width: canvas.width,
      height: canvas.height ?? 900,
    };

    if (options.format === 'html') {
      const renderedHtml = stripScriptsFromHtml(await page.content());
      return {
        buffer: Buffer.from(renderedHtml, 'utf8'),
        mimeType: mimeForFormat('html'),
        width: Math.round(rootBox.width),
        height: Math.round(rootBox.height),
      };
    }

    if (options.format === 'svg') {
      const renderedHtml = stripScriptsFromHtml(await page.content());
      const extracted = doc.slideCount === 1 ? extractPrimarySvgFromHtml(renderedHtml) : null;
      const svgString =
        extracted && extracted.length > 256
          ? extracted
          : wrapHtmlDocumentAsSvg(renderedHtml, rootBox.width, rootBox.height);
      return {
        buffer: Buffer.from(svgString, 'utf8'),
        mimeType: mimeForFormat('svg'),
        width: Math.round(rootBox.width),
        height: Math.round(rootBox.height),
      };
    }

    if (options.format === 'pdf') {
      const presetInfo = TEMPLATE_CANVAS_PRESETS[canvas.preset] ?? TEMPLATE_CANVAS_PRESETS.auto;
      const pdfBuffer = await page.pdf({
        printBackground: true,
        preferCSSPageSize: true,
        ...(presetInfo.pageSize
          ? { format: presetInfo.pageSize, landscape: Boolean(presetInfo.landscape) }
          : {
              width: `${canvas.width}px`,
              height: `${canvas.height ?? Math.max(400, Math.ceil(rootBox.height))}px`,
            }),
        margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      });
      return {
        buffer: pdfBuffer,
        mimeType: mimeForFormat('pdf'),
        width: Math.round(rootBox.width),
        height: Math.round(rootBox.height),
      };
    }

    const mimeType = mimeForFormat(options.format);
    const rasterFormat = options.format;
    const captureElement = async (
      locator: PlaywrightElementLocator,
      box: { x: number; y: number; width: number; height: number }
    ): Promise<Buffer> => {
      // WebGL canvases (MapLibre/DeckGL/Three.js) continuously tick Chromium compositor frames,
      // which stalls Playwright stability checks. Capture composited surfaces directly via CDP.
      if (rasterFormat === 'webp' || doc.hasGeoBlocks) {
        return captureBoxWithCdp(context, page, box, rasterFormat, quality);
      }
      try {
        return await locator.screenshot({
          type: rasterFormat,
          animations: 'disabled',
          timeout: Math.min(timeoutMs, 15_000),
          ...(rasterFormat === 'jpeg' ? { quality } : {}),
        });
      } catch {
        return captureBoxWithCdp(context, page, box, rasterFormat, quality);
      }
    };

    let slides: CapturedSlideArtifact[] | undefined;
    if (options.splitSlides) {
      const slideLocator = page.locator('[data-slide-index]');
      const count = await slideLocator.count();
      if (count > 0) {
        slides = [];
        for (let i = 0; i < count; i += 1) {
          const item = slideLocator.nth(i);
          const box = (await item.boundingBox()) ?? rootBox;
          const slideBuffer = await captureElement(item, box);
          slides.push({
            index: i,
            buffer: slideBuffer,
            mimeType,
            width: Math.round(box.width * scale),
            height: Math.round(box.height * scale),
          });
        }
      }
    }

    const mainBuffer =
      slides && slides.length === 1 ? slides[0].buffer : await captureElement(rootLocator, rootBox);

    return {
      buffer: mainBuffer,
      mimeType,
      width: Math.round(rootBox.width * scale),
      height: Math.round(rootBox.height * scale),
      slides,
    };
  });
}
