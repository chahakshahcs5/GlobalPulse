import { hydrateTemplate, type HydratedTemplateResult } from '@ai-news/block-studio';
import type {
  BlockTemplate,
  BlockTemplateCanvas,
  RenderPreflightIssue,
  RenderPreflightReport,
} from '@ai-news/schemas';
import { withPreparedRenderPage } from './browser-renderer';
import type { ExportRenderOptions } from './exporter';
import { renderHydratedTemplateToHtml } from './html-renderer';

export interface PreflightInspectOptions {
  includePreviewThumbnail?: boolean;
  timeoutMs?: number;
}

/**
 * Loads a rendered HTML document in headless Chromium and measures real layout
 * telemetry so AI agents and pipelines can detect horizontal overflows, clipped text,
 * broken images, overlapping geo labels, low contrast, and runtime JS/sandbox errors.
 */
export async function inspectRenderedDocument(
  doc: Awaited<ReturnType<typeof renderHydratedTemplateToHtml>>,
  canvas: BlockTemplateCanvas,
  options: PreflightInspectOptions = {}
): Promise<RenderPreflightReport> {
  return withPreparedRenderPage(
    doc,
    { canvas, scale: 1, timeoutMs: options.timeoutMs ?? 20_000 },
    async ({ page, consoleErrors }) => {
      const domMetrics = await page.evaluate(() => {
        const root = document.getElementById('render-root') || document.body;
        const rootRect = root.getBoundingClientRect();
        const docScrollWidth = Math.max(root.scrollWidth, document.documentElement.scrollWidth);
        const docScrollHeight = Math.max(
          root.scrollHeight,
          Math.ceil(rootRect.height),
          document.documentElement.scrollHeight
        );

        const brokenImages: string[] = [];
        for (const img of Array.from(document.querySelectorAll('img'))) {
          if (img.complete && img.naturalWidth === 0) {
            brokenImages.push(img.getAttribute('src') || img.alt || 'img');
          }
        }

        const clippedSelectors: string[] = [];
        for (const el of Array.from(
          root.querySelectorAll('[data-slot-id], .block-slide, h1, h2, h3, p, td, th')
        )) {
          const cs = window.getComputedStyle(el);
          if (
            (cs.overflowX === 'hidden' || cs.overflow === 'hidden') &&
            el.clientWidth > 0 &&
            el.scrollWidth > el.clientWidth + 4
          ) {
            clippedSelectors.push(
              el.getAttribute('data-slot-id') || `${el.tagName.toLowerCase()}.${el.className}`
            );
          }
        }

        // Pairwise check on visible SVG geo pin labels / text nodes
        let overlapCount = 0;
        for (const svg of Array.from(root.querySelectorAll('svg'))) {
          const boxes: Array<{ left: number; right: number; top: number; bottom: number }> = [];
          for (const node of Array.from(
            svg.querySelectorAll('[data-geo-name], g#layer-markers-and-annotations text')
          )) {
            const rect = node.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) continue;
            for (const prev of boxes) {
              const overlapX = Math.max(
                0,
                Math.min(rect.right, prev.right) - Math.max(rect.left, prev.left)
              );
              const overlapY = Math.max(
                0,
                Math.min(rect.bottom, prev.bottom) - Math.max(rect.top, prev.top)
              );
              if (overlapX > 6 && overlapY > 6) {
                overlapCount += 1;
              }
            }
            boxes.push({
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
            });
          }
        }

        const parseRgb = (cssColor: string): [number, number, number] | null => {
          const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (!m) return null;
          return [Number(m[1]), Number(m[2]), Number(m[3])];
        };

        const relLum = (rgb: [number, number, number]) => {
          const c = rgb.map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        };

        const slide = root.querySelector('.block-slide') as HTMLElement | null;
        let lowContrastCount = 0;
        if (slide) {
          const slideBg = parseRgb(window.getComputedStyle(slide).backgroundColor);
          const slideText = parseRgb(window.getComputedStyle(slide).color);
          if (slideBg && slideText) {
            const l1 = relLum(slideBg);
            const l2 = relLum(slideText);
            const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            if (ratio < 3.0) {
              lowContrastCount += 1;
            }
          }
        }

        return {
          viewportWidth: Math.round(rootRect.width) || window.innerWidth,
          docScrollWidth: Math.round(docScrollWidth),
          docScrollHeight: Math.round(docScrollHeight),
          brokenImages,
          clippedSelectors,
          overlapCount,
          lowContrastCount,
        };
      });

      // Inspect child iframes (e.g. sandboxed custom blocks) as well
      const frameHost = page as unknown as {
        frames?: () => Array<{ evaluate<R>(fn: () => R): Promise<R> }>;
        mainFrame?: () => unknown;
      };
      const main = frameHost.mainFrame?.();
      for (const frame of frameHost.frames?.() ?? []) {
        if (main && frame === main) continue;
        try {
          const childStats = await frame.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll('img'));
            const broken = imgs
              .filter((img) => img.complete && img.naturalWidth === 0)
              .map((img) => img.getAttribute('src') || img.alt || 'iframe-img');
            const sw = Math.max(
              document.documentElement?.scrollWidth || 0,
              document.body?.scrollWidth || 0
            );
            return { broken, scrollWidth: sw };
          });
          if (childStats.broken.length > 0) {
            domMetrics.brokenImages.push(...childStats.broken);
          }
          if (childStats.scrollWidth > domMetrics.docScrollWidth) {
            domMetrics.docScrollWidth = Math.round(childStats.scrollWidth);
          }
        } catch {
          // Ignore detached frames
        }
      }

      const issues: RenderPreflightIssue[] = [];
      if (domMetrics.docScrollWidth > canvas.width + 2) {
        issues.push({
          severity: 'error',
          code: 'HORIZONTAL_OVERFLOW',
          message: `Rendered width (${domMetrics.docScrollWidth}px) exceeds target canvas width (${canvas.width}px).`,
          details: {
            documentScrollWidth: domMetrics.docScrollWidth,
            targetWidth: canvas.width,
          },
        });
      }

      if (domMetrics.clippedSelectors.length > 0) {
        issues.push({
          severity: 'warning',
          code: 'CLIPPED_CONTENT',
          message: `${domMetrics.clippedSelectors.length} element(s) clipped horizontally inside overflow-hidden containers.`,
          selector: domMetrics.clippedSelectors[0],
          details: { selectors: domMetrics.clippedSelectors.slice(0, 8) },
        });
      }

      if (domMetrics.brokenImages.length > 0) {
        issues.push({
          severity: 'error',
          code: 'BROKEN_IMAGE',
          message: `${domMetrics.brokenImages.length} image(s) failed to load (naturalWidth = 0).`,
          details: { srcs: domMetrics.brokenImages.slice(0, 8) },
        });
      }

      if (domMetrics.overlapCount > 0) {
        issues.push({
          severity: 'warning',
          code: 'OVERLAPPING_GEO_LABELS',
          message: `Detected ${domMetrics.overlapCount} overlapping geospatial pin/label bounding box pair(s).`,
        });
      }

      if (domMetrics.lowContrastCount > 0) {
        issues.push({
          severity: 'warning',
          code: 'LOW_CONTRAST',
          message: 'Base surface background/text contrast ratio is below 3.0.',
        });
      }

      for (const errMsg of consoleErrors.slice(0, 10)) {
        issues.push({
          severity: 'error',
          code: 'CONSOLE_ERROR',
          message: errMsg,
        });
      }

      let previewThumbnailBase64: string | undefined;
      if (options.includePreviewThumbnail) {
        const buf = await page.locator('#render-root').first().screenshot({
          type: 'png',
          animations: 'disabled',
          timeout: 12_000,
        });
        previewThumbnailBase64 = buf.toString('base64');
      }

      const hasError = issues.some((i) => i.severity === 'error');
      return {
        ok: !hasError,
        viewportWidth: canvas.width,
        documentScrollWidth: domMetrics.docScrollWidth,
        documentScrollHeight: domMetrics.docScrollHeight,
        clippedElementCount: domMetrics.clippedSelectors.length,
        brokenImageCount: domMetrics.brokenImages.length,
        overlappingGeoLabelCount: domMetrics.overlapCount,
        consoleErrors,
        issues,
        previewThumbnailBase64,
      };
    }
  );
}

export async function inspectHydratedTemplate(
  hydrated: HydratedTemplateResult,
  options: {
    title?: string;
    interactive?: boolean;
    includePreviewThumbnail?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<RenderPreflightReport> {
  const doc = await renderHydratedTemplateToHtml(hydrated, {
    title: options.title,
    includeClientHydration: true,
    includeInteractiveGeo: Boolean(options.interactive),
  });
  return inspectRenderedDocument(doc, hydrated.canvas, {
    includePreviewThumbnail: options.includePreviewThumbnail,
    timeoutMs: options.timeoutMs,
  });
}

export async function inspectTemplateRender(
  template: Pick<BlockTemplate, 'name' | 'canvas' | 'variables' | 'blocks'>,
  data: Record<string, unknown> = {},
  options: Omit<ExportRenderOptions, 'format'> & PreflightInspectOptions = {}
): Promise<RenderPreflightReport> {
  const hydrated = hydrateTemplate(template, data, options);
  return inspectHydratedTemplate(hydrated, {
    title: options.title ?? template.name,
    interactive: options.interactive,
    includePreviewThumbnail: options.includePreviewThumbnail,
    timeoutMs: options.timeoutMs,
  });
}
