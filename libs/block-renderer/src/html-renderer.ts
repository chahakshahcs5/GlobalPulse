import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  TEMPLATE_CANVAS_PRESETS,
  type BlockTemplateBrand,
  type BlockTemplateCanvas,
  type StoryBlock,
} from '@ai-news/schemas';
import type { HydratedTemplateResult, HydratedTemplateSlide } from '@ai-news/block-studio';
import { BlockItem, BlockRuntimeProvider } from '@ai-news/blocks-ui';
import { DiagramRenderer } from '@ai-news/media';
import { escapeHtml } from '@ai-news/shared';
import { compileTailwindForHtml } from './css';

export interface HtmlRenderOptions {
  title?: string;
  /** Embed local mermaid.min.js + boot script when diagram blocks are present. */
  includeClientHydration?: boolean;
  /** Optional explicit page size for PDF print CSS. */
  printPageCss?: boolean;
}

export interface RenderedHtmlDocument {
  html: string;
  css: string;
  hasMermaidDiagrams: boolean;
  width: number;
  height: number | null;
  slideCount: number;
}

let cachedMermaidScript: string | null | undefined;

function loadLocalMermaidBundle(): string | null {
  if (cachedMermaidScript !== undefined) return cachedMermaidScript;
  const req = createRequire(path.join(process.cwd(), 'package.json'));
  const searchPaths = [
    process.cwd(),
    path.join(process.cwd(), 'libs', 'blocks-ui'),
    path.join(process.cwd(), 'apps', 'web'),
    path.join(process.cwd(), 'apps', 'block-studio'),
  ];
  try {
    const pkgJson = req.resolve('mermaid/package.json', { paths: searchPaths });
    const minPath = path.join(path.dirname(pkgJson), 'dist', 'mermaid.min.js');
    if (fs.existsSync(minPath)) {
      cachedMermaidScript = fs.readFileSync(minPath, 'utf8');
      return cachedMermaidScript;
    }
  } catch {
    // Mermaid browser bundle optional when running without mermaid installed
  }
  cachedMermaidScript = null;
  return null;
}

function sanitizeColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^(rgb|hsl)a?\([0-9.,%\s+-]+\)$/i.test(trimmed)) return trimmed;
  return fallback;
}

function sanitizeBackground(canvas: BlockTemplateCanvas): string {
  const defaultBg = canvas.theme === 'dark' ? '#0b0f19' : '#ffffff';
  const raw = canvas.background?.value?.trim();
  if (!raw) return defaultBg;
  if (/[;{}<>]|url\s*\(|expression\s*\(/i.test(raw)) return defaultBg;
  if (canvas.background?.type === 'gradient') {
    if (/^(linear|radial|conic)-gradient\([#0-9a-zA-Z.,%\s()-]+\)$/.test(raw)) {
      return raw;
    }
    return defaultBg;
  }
  return sanitizeColor(raw, defaultBg);
}

function sanitizeUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeFontFamily(fontFamily: string | undefined): string {
  if (!fontFamily) {
    return "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
  }
  const cleaned = fontFamily.replace(/[^a-zA-Z0-9,\s'_-]/g, '').trim();
  return cleaned || 'system-ui, sans-serif';
}

function renderBrandHeaderHtml(
  brand: BlockTemplateBrand | undefined,
  theme: 'light' | 'dark'
): string {
  if (!brand || (!brand.name && !brand.headerText && !brand.logoUrl)) return '';
  const accent = sanitizeColor(brand.accentColor, '#3b82f6');
  const logo = sanitizeUrl(brand.logoUrl);
  const textColor = theme === 'dark' ? '#f8fafc' : '#0f172a';
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const borderColor = theme === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';

  return `<header data-template-header="true" style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:16px;margin-bottom:20px;border-bottom:1px solid ${borderColor};">
    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
      ${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(brand.name || 'Logo')}" style="height:28px;width:auto;border-radius:6px;object-fit:contain;" />` : `<span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background:${accent};flex-shrink:0;"></span>`}
      ${brand.name ? `<span style="font-size:13px;font-weight:700;letter-spacing:0.01em;color:${textColor};">${escapeHtml(brand.name)}</span>` : ''}
    </div>
    ${brand.headerText ? `<span style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${accent};background:${theme === 'dark' ? 'rgba(59,130,246,0.14)' : 'rgba(37,99,235,0.08)'};padding:4px 10px;border-radius:9999px;">${escapeHtml(brand.headerText)}</span>` : `<span style="font-size:11px;color:${mutedColor};"></span>`}
  </header>`;
}

function renderBrandFooterHtml(
  brand: BlockTemplateBrand | undefined,
  theme: 'light' | 'dark'
): string {
  if (!brand?.footerText) return '';
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const borderColor = theme === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';
  return `<footer data-template-footer="true" style="margin-top:auto;padding-top:16px;border-top:1px solid ${borderColor};display:flex;align-items:center;justify-content:space-between;font-size:11px;color:${mutedColor};">
    <span>${escapeHtml(brand.footerText)}</span>
  </footer>`;
}

function buildSlideMarkup(
  slide: HydratedTemplateSlide,
  canvas: BlockTemplateCanvas,
  storyIdPrefix: string
): string {
  const isGrid = canvas.layout === 'grid' && canvas.columns > 1;
  const theme = canvas.theme;
  const bg = sanitizeBackground(canvas);
  const textColor = theme === 'dark' ? '#f8fafc' : '#0f172a';
  const fontFamily = sanitizeFontFamily(canvas.brand?.fontFamily);
  const widthPx = `${canvas.width}px`;
  const minOrFixedHeight = canvas.height
    ? `height:${canvas.height}px;min-height:${canvas.height}px;`
    : '';

  const slotsHtml = slide.slots
    .map((slot) => {
      const rendered = renderToStaticMarkup(
        React.createElement(
          BlockRuntimeProvider,
          null,
          React.createElement(BlockItem, {
            block: slot.block,
            theme,
            storyId: `${storyIdPrefix}_${slide.index}`,
          })
        )
      );
      const colSpan = isGrid && slot.colSpan ? Math.min(slot.colSpan, canvas.columns) : 1;
      const spanStyle =
        isGrid && colSpan > 1 ? `grid-column: span ${colSpan} / span ${colSpan};` : '';
      return `<div data-slot-id="${escapeHtml(slot.id)}" data-block-type="${escapeHtml(slot.blockType)}" style="min-width:0;${spanStyle}">${rendered}</div>`;
    })
    .join('\n');

  const bodyStyle = isGrid
    ? `display:grid;grid-template-columns:repeat(${canvas.columns},minmax(0,1fr));gap:${canvas.gap}px;align-items:start;`
    : `display:flex;flex-direction:column;gap:${canvas.gap}px;`;

  return `<section
    class="block-slide preview-surface ${theme === 'dark' ? 'dark' : ''}"
    data-slide-index="${slide.index}"
    style="width:${widthPx};${minOrFixedHeight}padding:${canvas.padding}px;background:${bg};color:${textColor};font-family:${fontFamily};display:flex;flex-direction:column;overflow:hidden;"
  >
    ${renderBrandHeaderHtml(canvas.brand, theme)}
    <div style="${bodyStyle}flex:1 1 auto;">
      ${slotsHtml}
    </div>
    ${renderBrandFooterHtml(canvas.brand, theme)}
  </section>`;
}

function buildMermaidHydrationScript(theme: 'light' | 'dark'): string {
  const bundle = loadLocalMermaidBundle();
  if (!bundle) return '';

  return `<script>${bundle}</script>
<script>
(function() {
  async function hydrateMermaid() {
    var nodes = document.querySelectorAll('[data-diagram-container="true"][data-mermaid-definition]');
    if (!nodes.length || !window.mermaid) {
      window.__BLOCK_RENDER_READY__ = true;
      return;
    }
    try {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: ${JSON.stringify(theme === 'dark' ? 'dark' : 'default')},
        securityLevel: 'strict',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif'
      });
      for (var i = 0; i < nodes.length; i++) {
        var inner = nodes[i];
        var def = inner.getAttribute('data-mermaid-definition');
        if (!def) continue;
        try {
          var res = await window.mermaid.render('mmd_render_' + i + '_' + Date.now(), def);
          inner.innerHTML = '<div class="w-full flex justify-center [&_svg]:max-w-full [&_svg]:h-auto">' + res.svg + '</div>';
          inner.setAttribute('data-mermaid-rendered', 'true');
        } catch (err) {
          inner.setAttribute('data-mermaid-error', String(err && err.message ? err.message : err));
        }
      }
    } finally {
      window.__BLOCK_RENDER_READY__ = true;
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hydrateMermaid);
  } else {
    hydrateMermaid();
  }
})();
</script>`;
}

function replaceMermaidSpinnersWithDeclarativeSvg(html: string, theme: 'light' | 'dark'): string {
  return html.replace(
    /<div([^>]*data-diagram-container="true"[^>]*data-mermaid-definition="([^"]*)"[^>]*)>[\s\S]*?<div class="w-6 h-6[^"]*"><\/div>[^<]*<\/div>/gi,
    (_full, attrs: string, encodedDef: string) => {
      const def = encodedDef
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
      const svg = DiagramRenderer.renderDeclarativeSvg(
        { format: 'mermaid', definition: def },
        800,
        320,
        theme
      );
      return `<div${attrs}><div class="w-full flex justify-center [&_svg]:max-w-full [&_svg]:h-auto">${svg}</div>`;
    }
  );
}

export async function renderHydratedTemplateToHtml(
  hydrated: HydratedTemplateResult,
  options: HtmlRenderOptions = {}
): Promise<RenderedHtmlDocument> {
  const canvas = hydrated.canvas;
  let bodySlidesHtml = hydrated.slides
    .map((slide) => buildSlideMarkup(slide, canvas, 'render'))
    .join('\n');

  const hasMermaidDiagrams = bodySlidesHtml.includes('data-mermaid-definition=');
  if (!options.includeClientHydration && hasMermaidDiagrams) {
    bodySlidesHtml = replaceMermaidSpinnersWithDeclarativeSvg(bodySlidesHtml, canvas.theme);
  }
  const presetInfo = TEMPLATE_CANVAS_PRESETS[canvas.preset] ?? TEMPLATE_CANVAS_PRESETS.auto;
  const printPageRule = options.printPageCss
    ? presetInfo.pageSize
      ? `@page { size: ${presetInfo.pageSize}${presetInfo.landscape ? ' landscape' : ''}; margin: 0; }`
      : canvas.height
        ? `@page { size: ${canvas.width}px ${canvas.height}px; margin: 0; }`
        : `@page { size: ${canvas.width}px auto; margin: 0; }`
    : '';

  const css = await compileTailwindForHtml(bodySlidesHtml, [
    'w-full',
    'flex',
    'justify-center',
    '[&_svg]:max-w-full',
    '[&_svg]:h-auto',
  ]);

  const hydrationScript =
    options.includeClientHydration && hasMermaidDiagrams
      ? buildMermaidHydrationScript(canvas.theme)
      : `<script>window.__BLOCK_RENDER_READY__ = true;</script>`;

  const maybeScript = options.includeClientHydration ? hydrationScript : '';

  const pageBackground = canvas.theme === 'dark' ? '#080c16' : '#f1f5f9';
  const html = `<!doctype html>
<html lang="en" class="${canvas.theme === 'dark' ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(options.title || hydrated.brand?.name || 'Block Studio Export')}</title>
  <style>${css}
${printPageRule}
body { background: ${pageBackground}; }
#render-root { width: ${canvas.width}px; margin: 0 auto; }
  </style>
</head>
<body>
  <main id="render-root" data-theme="${canvas.theme}">
    ${bodySlidesHtml}
  </main>
  ${maybeScript}
</body>
</html>`;

  return {
    html,
    css,
    hasMermaidDiagrams,
    width: canvas.width,
    height: canvas.height,
    slideCount: hydrated.slides.length,
  };
}

export async function renderHydratedTemplateToEmailHtml(
  hydrated: HydratedTemplateResult,
  options: { title?: string } = {}
): Promise<RenderedHtmlDocument> {
  const canvas: BlockTemplateCanvas = {
    ...hydrated.canvas,
    width: Math.min(hydrated.canvas.width, 640),
    height: null,
    layout: 'stack',
    columns: 1,
  };

  const singleSlide: HydratedTemplateSlide = {
    index: 0,
    slots: hydrated.slots,
    blocks: hydrated.blocks,
  };

  let innerHtml = buildSlideMarkup(singleSlide, canvas, 'email');
  if (innerHtml.includes('data-mermaid-definition=')) {
    innerHtml = replaceMermaidSpinnersWithDeclarativeSvg(innerHtml, canvas.theme);
  }
  const css = await compileTailwindForHtml(innerHtml);
  const outerBg = canvas.theme === 'dark' ? '#090d16' : '#f1f5f9';
  const cardBorder = canvas.theme === 'dark' ? '#1e293b' : '#e2e8f0';

  const html = `<!doctype html>
<html lang="en" class="${canvas.theme === 'dark' ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="${canvas.theme}" />
  <title>${escapeHtml(options.title || hydrated.brand?.name || 'Newsletter Digest')}</title>
  <style>${css}</style>
</head>
<body style="margin:0;padding:24px 12px;background:${outerBg};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${outerBg};">
    <tr>
      <td align="center">
        <table role="presentation" width="${canvas.width}" cellpadding="0" cellspacing="0" border="0" style="max-width:${canvas.width}px;width:100%;border:1px solid ${cardBorder};border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:0;">
              ${innerHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    html,
    css,
    hasMermaidDiagrams: innerHtml.includes('data-mermaid-definition='),
    width: canvas.width,
    height: null,
    slideCount: 1,
  };
}

export function extractPrimarySvgFromHtml(html: string): string | null {
  const svgMatches = html.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi);
  if (!svgMatches || svgMatches.length === 0) return null;

  // Prefer larger visual SVGs (charts, diagrams, maps) over 16px Lucide UI icons.
  let best = svgMatches[0];
  let bestScore = best.length;
  for (const candidate of svgMatches) {
    const isTinyIcon = /class="[^"]*\blucide\b/.test(candidate);
    const score = isTinyIcon ? 0 : candidate.length;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }

  if (!/xmlns=/.test(best)) {
    best = best.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return best;
}

export function wrapHtmlDocumentAsSvg(html: string, width: number, height: number): string {
  const safeWidth = Math.max(240, Math.round(width));
  const safeHeight = Math.max(200, Math.round(height));
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const bodyContent = (bodyMatch ? bodyMatch[1] : html).replace(
    /<script\b[\s\S]*?<\/script>/gi,
    ''
  );
  const styleContent = styleMatch ? `<style>${styleMatch[1]}</style>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeWidth}" height="${safeHeight}" viewBox="0 0 ${safeWidth} ${safeHeight}">
  <foreignObject x="0" y="0" width="${safeWidth}" height="${safeHeight}">
    <div xmlns="http://www.w3.org/1999/xhtml">
      ${styleContent}
      ${bodyContent}
    </div>
  </foreignObject>
</svg>`;
}

export function stripScriptsFromHtml(html: string): string {
  return html.replace(/<script\b[\s\S]*?<\/script>/gi, '');
}

export function blocksToHydratedResult(
  blocks: StoryBlock[],
  canvasOverrides?: Partial<BlockTemplateCanvas>
): HydratedTemplateResult {
  const canvas: BlockTemplateCanvas = {
    preset: 'auto',
    width: 1200,
    height: null,
    padding: 40,
    gap: 24,
    theme: 'dark',
    layout: 'stack',
    columns: 1,
    deviceScaleFactor: 2,
    ...canvasOverrides,
  };

  const slots = blocks.map((block, index) => ({
    id: block.id || `slot_${index}`,
    blockType: block.blockType,
    sortOrder: index,
    payload: {
      data: (block as unknown as { data: Record<string, unknown> }).data ?? {},
      presentation: block.presentation,
      accessibility: block.accessibility,
      provenance: block.provenance,
      citationIds: block.citationIds,
      sourceIds: block.sourceIds,
      metadata: block.metadata,
    },
    block,
  }));

  return {
    ok: true,
    issues: [],
    resolvedData: {},
    canvas,
    brand: canvas.brand,
    slots,
    blocks,
    slides: [{ index: 0, slots, blocks }],
  };
}
