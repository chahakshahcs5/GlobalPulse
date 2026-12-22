import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  TEMPLATE_CANVAS_PRESETS,
  isRtlLocale,
  type BlockTemplateBrand,
  type BlockTemplateCanvas,
  type StoryBlock,
} from '@ai-news/schemas';
import type { HydratedTemplateResult, HydratedTemplateSlide } from '@ai-news/block-studio';
import { BlockItem, BlockRuntimeProvider } from '@ai-news/blocks-ui';
import { DiagramRenderer, GeoSvgRenderer, type GeoAnnotation, type GeoLayer } from '@ai-news/media';
import { escapeHtml } from '@ai-news/shared';
import { compileTailwindForHtml } from './css';

export interface HtmlRenderOptions {
  title?: string;
  /** Embed local mermaid.min.js + boot script when diagram blocks are present. */
  includeClientHydration?: boolean;
  /** Embed offline interactive scene-switching JS when geo_story blocks are present. */
  includeInteractiveGeo?: boolean;
  /** Optional explicit page size for PDF print CSS. */
  printPageCss?: boolean;
}

export interface RenderedHtmlDocument {
  html: string;
  css: string;
  hasMermaidDiagrams: boolean;
  hasGeoBlocks?: boolean;
  width: number;
  height: number | null;
  slideCount: number;
}

let cachedMermaidScript: string | null | undefined;
let cachedGeoHydrationScript: string | null | undefined;
let cachedMapLibreWorkerScript: string | null | undefined;

function loadLocalMapLibreWorkerScript(): string | null {
  if (cachedMapLibreWorkerScript !== undefined) return cachedMapLibreWorkerScript;
  const req = createRequire(path.join(process.cwd(), 'package.json'));
  const searchPaths = [
    process.cwd(),
    path.join(process.cwd(), 'libs', 'blocks-ui'),
    path.join(process.cwd(), 'apps', 'web'),
    path.join(process.cwd(), 'apps', 'block-studio'),
  ];
  try {
    const pkgJson = req.resolve('maplibre-gl/package.json', { paths: searchPaths });
    const workerPath = path.join(path.dirname(pkgJson), 'dist', 'maplibre-gl-worker.mjs');
    if (fs.existsSync(workerPath)) {
      const raw = fs.readFileSync(workerPath, 'utf8');
      // Strip trailing ESM export so the worker executes cleanly via classic Blob URL under about:blank
      cachedMapLibreWorkerScript = raw.replace(/export\s*\{[^}]*\}\s*;?\s*(\/\/#[^\n]*)?$/m, '');
      return cachedMapLibreWorkerScript;
    }
  } catch {
    // MapLibre worker script optional when maplibre-gl is not installed
  }
  cachedMapLibreWorkerScript = null;
  return null;
}

function loadLocalGeoHydrationBundle(): string | null {
  if (cachedGeoHydrationScript !== undefined) return cachedGeoHydrationScript;
  const candidates = [
    path.join(process.cwd(), 'libs', 'block-renderer', 'dist', 'geo-hydration.browser.js'),
    path.join(process.cwd(), 'dist', 'geo-hydration.browser.js'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedGeoHydrationScript = fs.readFileSync(candidate, 'utf8');
      return cachedGeoHydrationScript;
    }
  }
  cachedGeoHydrationScript = null;
  return null;
}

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

function sanitizeInlineSvg(svg: string | undefined): string | null {
  if (!svg || !svg.includes('<svg')) return null;
  const cleaned = svg
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '');
  const trimmed = cleaned.trim();
  return trimmed.startsWith('<svg') ? trimmed : null;
}

function buildFontLinksHtml(fontUrls: string[] | undefined): string {
  if (!fontUrls || fontUrls.length === 0) return '';
  return fontUrls
    .map((u) => sanitizeUrl(u))
    .filter((u): u is string => Boolean(u))
    .map((u) => `<link rel="stylesheet" href="${escapeHtml(u)}" />`)
    .join('\n  ');
}

function renderBrandHeaderHtml(
  brand: BlockTemplateBrand | undefined,
  theme: 'light' | 'dark'
): string {
  if (!brand || (!brand.name && !brand.headerText && !brand.logoUrl && !brand.logoSvg)) return '';
  const accent = sanitizeColor(brand.accentColor || brand.primaryColor, '#3b82f6');
  const logo = sanitizeUrl(brand.logoUrl);
  const logoSvg = sanitizeInlineSvg(brand.logoSvg);
  const defaultText = theme === 'dark' ? '#f8fafc' : '#0f172a';
  const textColor = sanitizeColor(brand.textColor, defaultText);
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const borderColor = theme === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';

  const logoVisual = logoSvg
    ? `<span style="display:inline-flex;align-items:center;height:28px;max-width:120px;">${logoSvg}</span>`
    : logo
      ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(brand.name || 'Logo')}" style="height:28px;width:auto;border-radius:6px;object-fit:contain;" />`
      : `<span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background:${accent};flex-shrink:0;"></span>`;

  return `<header data-template-header="true" style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:16px;margin-bottom:20px;border-bottom:1px solid ${borderColor};">
    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
      ${logoVisual}
      ${brand.name ? `<span style="font-size:13px;font-weight:700;letter-spacing:0.01em;color:${textColor};">${escapeHtml(brand.name)}</span>` : ''}
    </div>
    ${brand.headerText ? `<span style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${accent};background:${theme === 'dark' ? 'rgba(59,130,246,0.14)' : 'rgba(37,99,235,0.08)'};padding:4px 10px;border-radius:9999px;">${escapeHtml(brand.headerText)}</span>` : `<span style="font-size:11px;color:${mutedColor};"></span>`}
  </header>`;
}

function renderBrandFooterHtml(
  brand: BlockTemplateBrand | undefined,
  theme: 'light' | 'dark'
): string {
  if (!brand?.footerText && !brand?.watermarkText) return '';
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const borderColor = theme === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';
  return `<footer data-template-footer="true" style="margin-top:auto;padding-top:16px;border-top:1px solid ${borderColor};display:flex;align-items:center;justify-content:space-between;font-size:11px;color:${mutedColor};">
    <span>${brand.footerText ? escapeHtml(brand.footerText) : ''}</span>
    ${brand.watermarkText ? `<span data-template-watermark="true" style="opacity:0.7;font-family:monospace;font-size:10px;">${escapeHtml(brand.watermarkText)}</span>` : ''}
  </footer>`;
}

function renderCropMarksHtml(enabled: boolean | undefined): string {
  if (!enabled) return '';
  const line = 'rgba(148,163,184,0.65)';
  return `<div data-crop-marks="true" aria-hidden="true" style="pointer-events:none;position:absolute;inset:0;">
    <span style="position:absolute;top:0;left:0;width:14px;height:14px;border-right:1px solid ${line};border-bottom:1px solid ${line};"></span>
    <span style="position:absolute;top:0;right:0;width:14px;height:14px;border-left:1px solid ${line};border-bottom:1px solid ${line};"></span>
    <span style="position:absolute;bottom:0;left:0;width:14px;height:14px;border-right:1px solid ${line};border-top:1px solid ${line};"></span>
    <span style="position:absolute;bottom:0;right:0;width:14px;height:14px;border-left:1px solid ${line};border-top:1px solid ${line};"></span>
  </div>`;
}

function buildSlideMarkup(
  slide: HydratedTemplateSlide,
  canvas: BlockTemplateCanvas,
  storyIdPrefix: string
): string {
  const isGrid = canvas.layout === 'grid' && canvas.columns > 1;
  const theme = canvas.theme;
  const bg = canvas.background?.value
    ? sanitizeBackground(canvas)
    : sanitizeColor(canvas.brand?.surfaceColor, sanitizeBackground(canvas));
  const textColor = sanitizeColor(
    canvas.brand?.textColor,
    theme === 'dark' ? '#f8fafc' : '#0f172a'
  );
  const fontFamily = sanitizeFontFamily(canvas.brand?.fontFamily);
  const widthPx = `${canvas.width}px`;
  const minOrFixedHeight = canvas.height
    ? `height:${canvas.height}px;min-height:${canvas.height}px;`
    : '';
  const rtl = canvas.rtl ?? isRtlLocale(canvas.locale);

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
    dir="${rtl ? 'rtl' : 'ltr'}"
    style="position:relative;width:${widthPx};${minOrFixedHeight}padding:${canvas.padding}px;background:${bg};color:${textColor};font-family:${fontFamily};display:flex;flex-direction:column;overflow:hidden;direction:${rtl ? 'rtl' : 'ltr'};"
  >
    ${renderCropMarksHtml(canvas.cropMarks)}
    ${renderBrandHeaderHtml(canvas.brand, theme)}
    <div style="${bodyStyle}flex:1 1 auto;">
      ${slotsHtml}
    </div>
    ${renderBrandFooterHtml(canvas.brand, theme)}
  </section>`;
}

function buildGeoWebGlHydrationScript(
  hydrated: HydratedTemplateResult,
  theme: 'light' | 'dark'
): string {
  const bundle = loadLocalGeoHydrationBundle();
  if (!bundle) return '';

  const geoSlots: Array<{
    slotId: string;
    blockType: string;
    theme: 'dark' | 'light';
    data: Record<string, unknown>;
  }> = [];

  for (const slide of hydrated.slides) {
    for (const slot of slide.slots) {
      if (
        slot.blockType === 'geo_story' ||
        slot.blockType === 'map' ||
        slot.blockType === 'map_3d' ||
        slot.blockType === 'animated_map'
      ) {
        geoSlots.push({
          slotId: slot.id,
          blockType: slot.blockType,
          theme,
          data: (slot.block as { data: Record<string, unknown> }).data ?? {},
        });
      }
    }
  }

  if (geoSlots.length === 0) return '';

  const workerScript = loadLocalMapLibreWorkerScript();
  const workerTag = workerScript
    ? `<script type="application/json" id="maplibre-worker-source">${JSON.stringify(workerScript).replace(/</g, '\\u003c')}</script>\n`
    : '';

  return `${workerTag}<script type="application/json" id="geo-blocks-payload">${JSON.stringify(geoSlots).replace(/</g, '\\u003c')}</script>
<script>${bundle}</script>`;
}

function buildMermaidHydrationScript(
  theme: 'light' | 'dark',
  hasGeoBundle = false,
  includeMermaid = true
): string {
  const bundle = includeMermaid ? loadLocalMermaidBundle() : null;
  if (!bundle) {
    return hasGeoBundle
      ? `<script>
(function(){
  async function runGeo(){
    if (typeof window.__BLOCK_RENDER_HYDRATE_GEO__ === 'function') {
      await window.__BLOCK_RENDER_HYDRATE_GEO__();
    }
    window.__BLOCK_RENDER_READY__ = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runGeo);
  else runGeo();
})();
</script>`
      : '';
  }

  return `<script>${bundle}</script>
<script>
(function() {
  async function hydrateClientVisuals() {
    try {
      var nodes = document.querySelectorAll('[data-diagram-container="true"][data-mermaid-definition]');
      if (nodes.length && window.mermaid) {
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
      }
      if (typeof window.__BLOCK_RENDER_HYDRATE_GEO__ === 'function') {
        await window.__BLOCK_RENDER_HYDRATE_GEO__();
      }
    } finally {
      window.__BLOCK_RENDER_READY__ = true;
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hydrateClientVisuals);
  } else {
    hydrateClientVisuals();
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

function buildGeoStoryInteractiveScript(
  hydrated: HydratedTemplateResult,
  theme: 'light' | 'dark'
): string {
  const geoEntries: Array<{
    slotId: string;
    autoplay: boolean;
    loop: boolean;
    scenes: Array<{
      title: string;
      timestamp: string;
      narration: string;
      durationMs: number;
      svg: string;
    }>;
  }> = [];

  for (const slide of hydrated.slides) {
    for (const slot of slide.slots) {
      if (slot.block.blockType !== 'geo_story') continue;
      const gData = slot.block.data;
      const renderedScenes = gData.scenes.map((scene, idx) => {
        const layers: GeoLayer[] = (gData.layers ?? [])
          .filter((l) => !scene.activeLayerIds?.length || scene.activeLayerIds.includes(l.id))
          .map((l) => ({ ...l, visible: l.visible !== false }));
        const annotations: GeoAnnotation[] = [
          ...(scene.annotations ?? []),
          ...(gData.annotations ?? []),
        ];
        return {
          title: scene.title,
          timestamp: scene.timestamp ?? '',
          narration: scene.narration ?? '',
          durationMs: scene.durationMs ?? 3500,
          svg: GeoSvgRenderer.render(
            {
              title: gData.title,
              subtitle: gData.subtitle,
              style: gData.style,
              projection: scene.projection ?? gData.projection ?? 'mercator',
              camera: scene.camera,
              layers,
              markers: gData.markers,
              routes: gData.routes,
              highlightRegion: scene.highlightRegion,
              annotations,
              statsOverlay: scene.statsOverlay,
              sceneTitle: scene.title,
              sceneNarration: scene.narration,
              timestamp: scene.timestamp,
              sceneIndex: idx,
              sceneCount: gData.scenes.length,
              legend: gData.legend,
            },
            { width: 900, height: 460, theme }
          ),
        };
      });
      geoEntries.push({
        slotId: slot.id,
        autoplay: Boolean(gData.autoplay),
        loop: gData.loop !== false,
        scenes: renderedScenes,
      });
    }
  }

  if (geoEntries.length === 0) return '';

  return `<script type="application/json" id="geo-story-scenes-payload">${JSON.stringify(geoEntries).replace(/</g, '\\u003c')}</script>
<script>
(function() {
  var el = document.getElementById('geo-story-scenes-payload');
  if (!el) return;
  var entries = JSON.parse(el.textContent || '[]');
  entries.forEach(function(entry) {
    var slot = document.querySelector('[data-slot-id="' + entry.slotId + '"]');
    if (!slot) return;
    var root = slot.querySelector('[data-geo-story]');
    if (!root || !entry.scenes || !entry.scenes.length) return;
    var viewport = root.querySelector('.relative');
    var svgWrap = viewport ? viewport.querySelector('.h-full.w-full') : root.querySelector('.h-full.w-full');
    var titleEl = root.querySelector('[data-geo-scene-title]');
    var narrationEl = root.querySelector('[data-geo-scene-narration]');
    var counterEl = root.querySelector('[data-geo-scene-counter]');
    var btns = Array.prototype.slice.call(root.querySelectorAll('button'));
    var playBtn = null;
    var pillBtns = [];
    var idx = 0;
    var timer = null;
    var playing = false;

    function stopPlayback() {
      playing = false;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (playBtn) {
        playBtn.textContent = 'Play Story';
        playBtn.setAttribute('aria-pressed', 'false');
      }
    }

    function applyScene(nextIdx) {
      idx = (nextIdx + entry.scenes.length) % entry.scenes.length;
      var sc = entry.scenes[idx];
      if (svgWrap) {
        svgWrap.innerHTML = sc.svg;
        svgWrap.style.opacity = '1';
      }
      // Hide static WebGL overlay snapshot when switching scenes in exported HTML so the new scene SVG is visible.
      if (viewport) {
        var overlays = viewport.querySelectorAll('canvas, div.absolute.inset-0');
        for (var i = 0; i < overlays.length; i++) {
          overlays[i].style.opacity = '0';
          overlays[i].style.pointerEvents = 'none';
        }
      }
      if (titleEl) {
        titleEl.textContent = (sc.timestamp ? sc.timestamp + ' — ' : '') + sc.title;
      }
      if (narrationEl) {
        narrationEl.textContent = sc.narration || '';
        narrationEl.style.display = sc.narration ? '' : 'none';
      }
      if (counterEl) {
        counterEl.textContent = 'Scene ' + (idx + 1) + ' / ' + entry.scenes.length;
      }
      pillBtns.forEach(function(item) {
        if (item.target === idx) {
          item.btn.classList.add('bg-sky-500', 'text-white');
          item.btn.classList.remove('text-slate-400');
        } else {
          item.btn.classList.remove('bg-sky-500', 'text-white');
          item.btn.classList.add('text-slate-400');
        }
      });
    }

    function scheduleNext() {
      if (!playing) return;
      var duration = (entry.scenes[idx] && entry.scenes[idx].durationMs) || 3500;
      timer = setTimeout(function() {
        if (!playing) return;
        if (idx + 1 >= entry.scenes.length) {
          if (!entry.loop) {
            stopPlayback();
            return;
          }
          applyScene(0);
        } else {
          applyScene(idx + 1);
        }
        scheduleNext();
      }, duration);
    }

    function startPlayback() {
      if (entry.scenes.length < 2) return;
      if (idx >= entry.scenes.length - 1) {
        applyScene(0);
      }
      playing = true;
      if (playBtn) {
        playBtn.textContent = 'Pause';
        playBtn.setAttribute('aria-pressed', 'true');
      }
      scheduleNext();
    }

    btns.forEach(function(btn) {
      var label = (btn.textContent || '').trim();
      if (label === 'Prev') {
        btn.addEventListener('click', function() { stopPlayback(); applyScene(idx - 1); });
      } else if (label === 'Next') {
        btn.addEventListener('click', function() { stopPlayback(); applyScene(idx + 1); });
      } else if (label === 'Play Story' || label === 'Pause') {
        playBtn = btn;
        btn.addEventListener('click', function() {
          if (playing) stopPlayback();
          else startPlayback();
        });
      } else {
        var m = label.match(/^(\\d+)\\./);
        if (m) {
          var target = parseInt(m[1], 10) - 1;
          pillBtns.push({ btn: btn, target: target });
          btn.addEventListener('click', function() { stopPlayback(); applyScene(target); });
        }
      }
    });

    if (entry.autoplay && entry.scenes.length > 1) {
      startPlayback();
    }
  });
})();
</script>`;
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
  const hasGeoBlocks =
    bodySlidesHtml.includes('data-geo-story=') ||
    /data-block-type="(map|map_3d|animated_map|geo_story|scene_3d)"/.test(bodySlidesHtml);
  const hasSandboxFrames = bodySlidesHtml.includes('<iframe');
  if (!options.includeClientHydration && hasMermaidDiagrams) {
    bodySlidesHtml = replaceMermaidSpinnersWithDeclarativeSvg(bodySlidesHtml, canvas.theme);
  }
  const presetInfo = TEMPLATE_CANVAS_PRESETS[canvas.preset] ?? TEMPLATE_CANVAS_PRESETS.auto;
  const bleedRule = canvas.bleedMm ? ` bleed: ${canvas.bleedMm}mm;` : '';
  const marksRule = canvas.cropMarks ? ' marks: crop cross;' : '';
  const pageMargin = canvas.cropMarks && canvas.bleedMm ? `${canvas.bleedMm}mm` : '0';
  const printPageRule =
    options.printPageCss || Boolean(canvas.bleedMm || canvas.cropMarks)
      ? presetInfo.pageSize
        ? `@page { size: ${presetInfo.pageSize}${presetInfo.landscape ? ' landscape' : ''}; margin: ${pageMargin};${bleedRule}${marksRule} }`
        : canvas.height
          ? `@page { size: ${canvas.width}px ${canvas.height}px; margin: ${pageMargin};${bleedRule}${marksRule} }`
          : `@page { size: ${canvas.width}px auto; margin: ${pageMargin};${bleedRule}${marksRule} }`
      : '';

  const css = await compileTailwindForHtml(bodySlidesHtml, [
    'w-full',
    'flex',
    'justify-center',
    '[&_svg]:max-w-full',
    '[&_svg]:h-auto',
  ]);

  const geoWebGlScript =
    options.includeClientHydration && hasGeoBlocks
      ? buildGeoWebGlHydrationScript(hydrated, canvas.theme)
      : '';

  const sandboxWaitSnippet = hasSandboxFrames
    ? `<script>
(function(){
  var frames = Array.prototype.slice.call(document.querySelectorAll('iframe'));
  var settled = false;
  function mark(){ if(!settled){ settled = true; window.__BLOCK_RENDER_READY__ = true; } }
  Promise.all(frames.map(function(f){
    return new Promise(function(res){
      var t = setTimeout(res, 1200);
      f.addEventListener('load', function(){ clearTimeout(t); setTimeout(res, 80); }, { once: true });
    });
  })).then(mark);
  setTimeout(mark, 1500);
})();
</script>`
    : '';

  const hydrationScript =
    options.includeClientHydration && (hasMermaidDiagrams || Boolean(geoWebGlScript))
      ? buildMermaidHydrationScript(canvas.theme, Boolean(geoWebGlScript), hasMermaidDiagrams)
      : hasSandboxFrames && options.includeClientHydration
        ? sandboxWaitSnippet
        : `<script>window.__BLOCK_RENDER_READY__ = true;</script>`;

  const interactiveGeoScript = options.includeInteractiveGeo
    ? buildGeoStoryInteractiveScript(hydrated, canvas.theme)
    : '';

  const maybeScript =
    (options.includeClientHydration ? `${geoWebGlScript}${hydrationScript}` : '') +
    interactiveGeoScript;

  const pageBackground = canvas.theme === 'dark' ? '#080c16' : '#f1f5f9';
  const lang = canvas.locale || 'en';
  const rtl = canvas.rtl ?? isRtlLocale(lang);
  const fontLinks = buildFontLinksHtml(canvas.brand?.fontUrls);
  const html = `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${rtl ? 'rtl' : 'ltr'}" class="${canvas.theme === 'dark' ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(options.title || hydrated.brand?.name || 'Block Studio Export')}</title>
  ${fontLinks}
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
    hasGeoBlocks,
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
  const lang = canvas.locale || 'en';
  const rtl = canvas.rtl ?? isRtlLocale(lang);

  const html = `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${rtl ? 'rtl' : 'ltr'}" class="${canvas.theme === 'dark' ? 'dark' : ''}">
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
