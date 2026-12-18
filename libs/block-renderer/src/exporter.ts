import {
  hydrateTemplate,
  type HydratedTemplateResult,
  type HydrateTemplateOptions,
} from '@ai-news/block-studio';
import {
  GeoSvgRenderer,
  s3Storage,
  sharedMediaRegistry,
  type GeoAnnotation,
  type GeoLayer,
  type SharedMediaAsset,
} from '@ai-news/media';
import type {
  BlockTemplate,
  BlockTemplateCanvas,
  BlockTemplateSlot,
  CustomBlockDefinition,
  GeoStoryBlock,
  StoryBlock,
  TemplateExportFormat,
} from '@ai-news/schemas';
import { ValidationError, generateId } from '@ai-news/shared';
import { renderDocumentWithBrowser, type CapturedSlideArtifact } from './browser-renderer';
import {
  blocksToHydratedResult,
  extractPrimarySvgFromHtml,
  renderHydratedTemplateToEmailHtml,
  renderHydratedTemplateToHtml,
} from './html-renderer';
import { computeRenderCacheKey, sharedRenderCache } from './render-cache';
import { exportHydratedToVideo } from './video-exporter';
import { exportHydratedToDocx, exportHydratedToPptx } from './office-exporter';

export interface ExportRenderOptions extends HydrateTemplateOptions {
  format: TemplateExportFormat;
  title?: string;
  flattenClientBlocks?: boolean;
  /** Embed self-contained interactive GeoStory controls in exported HTML. */
  interactive?: boolean;
  splitSlides?: boolean;
  quality?: number;
  timeoutMs?: number;
  skipValidation?: boolean;
  skipCache?: boolean;
  fps?: number;
  durationMs?: number;
  version?: number;
}

export interface ExportedAsset {
  format: TemplateExportFormat;
  mimeType: string;
  extension: string;
  buffer: Buffer;
  width: number;
  height: number | null;
  slideCount: number;
  slides?: CapturedSlideArtifact[];
  durationMs: number;
  etag?: string;
  cacheHit?: boolean;
}

export interface UploadedSlideArtifact {
  index: number;
  key: string;
  url: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface UploadedExportResult {
  id: string;
  key: string;
  url: string;
  bucket: string;
  format: TemplateExportFormat;
  mimeType: string;
  width: number;
  height: number | null;
  bytes: number;
  slides?: UploadedSlideArtifact[];
}

export function extensionForFormat(format: TemplateExportFormat): string {
  switch (format) {
    case 'email_html':
    case 'html':
      return 'html';
    case 'png':
      return 'png';
    case 'webp':
      return 'webp';
    case 'jpeg':
      return 'jpg';
    case 'pdf':
      return 'pdf';
    case 'svg':
      return 'svg';
    case 'json':
      return 'json';
    case 'mp4':
      return 'mp4';
    case 'webm':
      return 'webm';
    case 'gif':
      return 'gif';
    case 'pptx':
      return 'pptx';
    case 'docx':
      return 'docx';
  }
}

export async function exportHydratedTemplate(
  hydrated: HydratedTemplateResult,
  options: ExportRenderOptions
): Promise<ExportedAsset> {
  const startedAt = Date.now();
  const format = options.format;
  const extension = extensionForFormat(format);

  if (format === 'json') {
    const jsonPayload = JSON.stringify(
      {
        canvas: hydrated.canvas,
        brand: hydrated.brand,
        blocks: hydrated.blocks,
        slides: hydrated.slides.map((slide) => ({
          index: slide.index,
          blocks: slide.blocks,
        })),
      },
      null,
      2
    );
    return {
      format,
      mimeType: 'application/json; charset=utf-8',
      extension,
      buffer: Buffer.from(jsonPayload, 'utf8'),
      width: hydrated.canvas.width,
      height: hydrated.canvas.height,
      slideCount: hydrated.slides.length,
      durationMs: Date.now() - startedAt,
    };
  }

  if (format === 'email_html') {
    const emailDoc = await renderHydratedTemplateToEmailHtml(hydrated, {
      title: options.title,
    });
    return {
      format,
      mimeType: 'text/html; charset=utf-8',
      extension,
      buffer: Buffer.from(emailDoc.html, 'utf8'),
      width: emailDoc.width,
      height: emailDoc.height,
      slideCount: emailDoc.slideCount,
      durationMs: Date.now() - startedAt,
    };
  }

  if (format === 'html' && !options.flattenClientBlocks) {
    const htmlDoc = await renderHydratedTemplateToHtml(hydrated, {
      title: options.title,
      includeClientHydration: false,
      includeInteractiveGeo: Boolean(options.interactive),
    });
    return {
      format,
      mimeType: 'text/html; charset=utf-8',
      extension,
      buffer: Buffer.from(htmlDoc.html, 'utf8'),
      width: htmlDoc.width,
      height: htmlDoc.height,
      slideCount: htmlDoc.slideCount,
      durationMs: Date.now() - startedAt,
    };
  }

  if (format === 'svg' && !options.flattenClientBlocks) {
    const htmlDoc = await renderHydratedTemplateToHtml(hydrated, {
      title: options.title,
      includeClientHydration: false,
    });
    if (!htmlDoc.hasMermaidDiagrams && htmlDoc.slideCount === 1) {
      const directSvg = extractPrimarySvgFromHtml(htmlDoc.html);
      if (directSvg && directSvg.length > 256) {
        return {
          format,
          mimeType: 'image/svg+xml; charset=utf-8',
          extension,
          buffer: Buffer.from(directSvg, 'utf8'),
          width: htmlDoc.width,
          height: htmlDoc.height,
          slideCount: 1,
          durationMs: Date.now() - startedAt,
        };
      }
    }
  }

  if (format === 'mp4' || format === 'webm' || format === 'gif') {
    const vid = await exportHydratedToVideo(hydrated, {
      format,
      title: options.title,
      fps: options.fps,
      durationMs: options.durationMs,
      quality: options.quality,
      timeoutMs: options.timeoutMs,
    });
    return {
      format,
      mimeType: vid.mimeType,
      extension,
      buffer: vid.buffer,
      width: vid.width,
      height: vid.height,
      slideCount: vid.slideCount,
      durationMs: Date.now() - startedAt,
    };
  }

  if (format === 'pptx') {
    const pptxBuf = await exportHydratedToPptx(hydrated, {
      title: options.title,
      timeoutMs: options.timeoutMs,
    });
    return {
      format,
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      extension,
      buffer: pptxBuf,
      width: hydrated.canvas.width,
      height: hydrated.canvas.height,
      slideCount: hydrated.slides.length,
      durationMs: Date.now() - startedAt,
    };
  }

  if (format === 'docx') {
    const docxBuf = await exportHydratedToDocx(hydrated, {
      title: options.title,
      timeoutMs: options.timeoutMs,
    });
    return {
      format,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extension,
      buffer: docxBuf,
      width: hydrated.canvas.width,
      height: hydrated.canvas.height,
      slideCount: hydrated.slides.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // Headless browser pass for PNG, WebP, JPEG, PDF, Mermaid-flattened HTML, and full SVG.
  const renderDoc = await renderHydratedTemplateToHtml(hydrated, {
    title: options.title,
    includeClientHydration: true,
    printPageCss: format === 'pdf',
  });

  const captured = await renderDocumentWithBrowser(renderDoc, {
    format,
    canvas: hydrated.canvas,
    splitSlides:
      options.splitSlides ??
      (hydrated.slides.length > 1 && (format === 'png' || format === 'webp' || format === 'jpeg')),
    quality: options.quality,
    timeoutMs: options.timeoutMs,
  });

  return {
    format,
    mimeType: captured.mimeType,
    extension,
    buffer: captured.buffer,
    width: captured.width,
    height: captured.height,
    slideCount: hydrated.slides.length,
    slides: captured.slides,
    durationMs: Date.now() - startedAt,
  };
}

export async function exportTemplate(
  template: Pick<BlockTemplate, 'name' | 'canvas' | 'variables' | 'blocks'> & {
    id?: string;
    version?: number;
  },
  data: Record<string, unknown> = {},
  options: ExportRenderOptions
): Promise<ExportedAsset> {
  const { cacheKey, etag } = computeRenderCacheKey({
    templateId: template.id ?? template.name,
    version: options.version ?? template.version ?? 1,
    canvas: template.canvas,
    blocks: template.blocks,
    data,
    format: options.format,
    theme: options.theme,
    width: options.width,
    height: options.height,
    deviceScaleFactor: options.deviceScaleFactor,
    flattenClientBlocks: options.flattenClientBlocks,
    interactive: options.interactive,
    splitSlides: options.splitSlides,
    brand: options.brand,
    locale: options.locale,
    rtl: options.rtl,
    bleedMm: options.bleedMm,
    cropMarks: options.cropMarks,
    fps: options.fps,
    durationMs: options.durationMs,
    customBlocks: options.customBlocks,
  });

  if (!options.skipCache) {
    const cached = sharedRenderCache.get(cacheKey);
    if (cached) return cached;
  }

  const hydrated = hydrateTemplate(template, data, {
    useExamples: options.useExamples,
    theme: options.theme,
    width: options.width,
    height: options.height,
    deviceScaleFactor: options.deviceScaleFactor,
    brand: options.brand,
    locale: options.locale,
    rtl: options.rtl,
    bleedMm: options.bleedMm,
    cropMarks: options.cropMarks,
    customBlocks: options.customBlocks,
  });

  if (!hydrated.ok && !options.skipValidation) {
    const detail = hydrated.issues
      .map((issue) => `${issue.path || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new ValidationError(`Template hydration failed validation — ${detail}`, hydrated.issues);
  }

  const exported = await exportHydratedTemplate(hydrated, {
    ...options,
    title: options.title ?? template.name,
  });
  exported.etag = etag;
  exported.cacheHit = false;
  if (!options.skipCache) {
    sharedRenderCache.set(cacheKey, etag, exported);
  }
  return exported;
}

export async function exportTemplateSlots(
  slots: BlockTemplateSlot[],
  data: Record<string, unknown> = {},
  canvasOverrides: Partial<BlockTemplateCanvas> = {},
  options: ExportRenderOptions
): Promise<ExportedAsset> {
  const defaultCanvas: BlockTemplateCanvas = {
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

  return exportTemplate(
    {
      name: options.title ?? 'Block Studio Render',
      canvas: defaultCanvas,
      variables: [],
      blocks: slots,
    },
    data,
    options
  );
}

export async function exportStoryBlocks(
  blocks: StoryBlock[],
  canvasOverrides: Partial<BlockTemplateCanvas> = {},
  options: ExportRenderOptions
): Promise<ExportedAsset> {
  const hydrated = blocksToHydratedResult(blocks, {
    ...canvasOverrides,
    ...(options.theme ? { theme: options.theme } : {}),
    ...(options.width ? { width: options.width } : {}),
    ...(options.height !== undefined ? { height: options.height } : {}),
    ...(options.deviceScaleFactor ? { deviceScaleFactor: options.deviceScaleFactor } : {}),
  });
  return exportHydratedTemplate(hydrated, options);
}

export async function exportCustomBlock(
  definition: CustomBlockDefinition,
  data: Record<string, unknown> = {},
  canvasOverrides: Partial<BlockTemplateCanvas> = {},
  options: ExportRenderOptions
): Promise<ExportedAsset> {
  const slot: BlockTemplateSlot = {
    id: `cblk_${definition.blockType}`,
    blockType: definition.blockType,
    sortOrder: 0,
    payload: { data },
  };
  return exportTemplateSlots([slot], data, canvasOverrides, {
    ...options,
    title: options.title ?? definition.name,
    customBlocks: [definition],
  });
}

export async function uploadExportedAsset(
  asset: ExportedAsset,
  meta: {
    organizationId: string;
    filenamePrefix?: string;
    altText?: string;
    caption?: string;
  }
): Promise<UploadedExportResult> {
  const id = generateId('ren');
  const safePrefix =
    (meta.filenamePrefix || 'render')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'render';
  const baseMime = asset.mimeType.split(';')[0].trim();
  const key = `renders/${meta.organizationId}/${safePrefix}-${id}.${asset.extension}`;
  const uploaded = await s3Storage.upload(key, asset.buffer, baseMime);

  if (
    asset.format === 'png' ||
    asset.format === 'webp' ||
    asset.format === 'jpeg' ||
    asset.format === 'pdf'
  ) {
    const mediaRecord: SharedMediaAsset = {
      id,
      organizationId: meta.organizationId,
      url: uploaded.url,
      mediaType: baseMime,
      altText: meta.altText,
      caption: meta.caption,
      createdAt: new Date().toISOString(),
      s3Bucket: uploaded.bucket,
      variants: [
        {
          suffix: 'original',
          width: asset.width,
          height: asset.height ?? asset.width,
          url: uploaded.url,
        },
      ],
    };
    sharedMediaRegistry.set(id, mediaRecord);
  }

  let uploadedSlides: UploadedSlideArtifact[] | undefined;
  if (asset.slides && asset.slides.length > 0) {
    uploadedSlides = [];
    for (const slide of asset.slides) {
      const slideKey = `renders/${meta.organizationId}/${safePrefix}-${id}-slide-${slide.index + 1}.${asset.extension}`;
      const slideMime = slide.mimeType.split(';')[0].trim();
      const storedSlide = await s3Storage.upload(slideKey, slide.buffer, slideMime);
      uploadedSlides.push({
        index: slide.index,
        key: storedSlide.key,
        url: storedSlide.url,
        mimeType: slideMime,
        width: slide.width,
        height: slide.height,
      });
    }
  }

  return {
    id,
    key: uploaded.key,
    url: uploaded.url,
    bucket: uploaded.bucket,
    format: asset.format,
    mimeType: baseMime,
    width: asset.width,
    height: asset.height,
    bytes: asset.buffer.length,
    slides: uploadedSlides,
  };
}

export interface GeoSceneFrameArtifact {
  sceneId: string;
  title: string;
  index: number;
  format: 'svg' | 'png' | 'webp' | 'jpeg' | 'pdf';
  mimeType: string;
  buffer: Buffer;
  width: number;
  height: number;
}

export interface ExportGeoStoryScenesOptions {
  format?: 'svg' | 'png' | 'webp' | 'jpeg' | 'pdf';
  theme?: 'dark' | 'light';
  width?: number;
  height?: number;
  scale?: number;
  quality?: number;
  timeoutMs?: number;
}

/**
 * Render every storyboard scene of a `geo_story` block into an ordered array
 * of SVG/PNG/WebP/JPEG keyframes or a multi-page PDF report, reusing the single
 * Chromium pass from `exportHydratedTemplate`.
 */
export async function exportGeoStoryScenes(
  geoStory: GeoStoryBlock['data'],
  options: ExportGeoStoryScenesOptions = {}
): Promise<GeoSceneFrameArtifact[]> {
  const format = options.format ?? 'svg';
  const theme = options.theme ?? 'dark';
  const width = options.width ?? 1200;
  const height = options.height ?? 700;
  const scale = options.scale ?? 1;
  const scenes = geoStory.scenes ?? [];

  if (scenes.length === 0) {
    throw new ValidationError('geo_story block must contain at least one scene to export');
  }

  if (format === 'svg') {
    return scenes.map((scene, index) => {
      const layers: GeoLayer[] = (geoStory.layers ?? [])
        .filter((l) => !scene.activeLayerIds?.length || scene.activeLayerIds.includes(l.id))
        .map((l) => ({ ...l, visible: l.visible !== false }));
      const annotations: GeoAnnotation[] = [
        ...(scene.annotations ?? []),
        ...(geoStory.annotations ?? []),
      ];
      const svg = GeoSvgRenderer.render(
        {
          title: geoStory.title,
          subtitle: geoStory.subtitle,
          style: geoStory.style,
          projection: scene.projection ?? geoStory.projection ?? 'mercator',
          camera: scene.camera,
          layers,
          markers: geoStory.markers,
          routes: geoStory.routes,
          highlightRegion: scene.highlightRegion,
          annotations,
          statsOverlay: scene.statsOverlay,
          sceneTitle: scene.title,
          sceneNarration: scene.narration,
          sceneIndex: index,
          sceneCount: scenes.length,
        },
        { width, height, theme }
      );
      return {
        sceneId: scene.id,
        title: scene.title,
        index,
        format: 'svg',
        mimeType: 'image/svg+xml; charset=utf-8',
        buffer: Buffer.from(svg, 'utf8'),
        width,
        height,
      };
    });
  }

  // Build one slide per scene for a single Chromium PDF or split-slide raster capture
  const canvas: BlockTemplateCanvas = {
    preset: 'custom',
    width,
    height,
    padding: 16,
    gap: 12,
    theme,
    layout: 'stack',
    columns: 1,
    deviceScaleFactor: scale,
  };

  const slides = scenes.map((scene, index) => {
    const block: StoryBlock = {
      id: `blk_geoscene_${index}`,
      blockType: 'geo_story',
      sortOrder: 0,
      data: {
        ...geoStory,
        autoplay: false,
        showControls: false,
        scenes: [scene],
      },
    };
    const slot = {
      id: `slot_geoscene_${index}`,
      blockType: 'geo_story' as const,
      sortOrder: 0,
      payload: { data: block.data as unknown as Record<string, unknown> },
      block,
    };
    return { index, slots: [slot], blocks: [block] };
  });

  const hydrated: HydratedTemplateResult = {
    ok: true,
    issues: [],
    resolvedData: {},
    canvas,
    brand: undefined,
    slots: slides.flatMap((s) => s.slots),
    blocks: slides.flatMap((s) => s.blocks),
    slides,
  };

  const asset = await exportHydratedTemplate(hydrated, {
    format,
    theme,
    width,
    height,
    deviceScaleFactor: scale,
    splitSlides: format !== 'pdf',
    quality: options.quality,
    timeoutMs: options.timeoutMs,
    title: geoStory.title,
  });

  if (format === 'pdf') {
    return [
      {
        sceneId: 'all',
        title: geoStory.title,
        index: 0,
        format: 'pdf',
        mimeType: asset.mimeType,
        buffer: asset.buffer,
        width: asset.width,
        height: asset.height ?? height,
      },
    ];
  }

  return (asset.slides ?? []).map((slideArt, i) => ({
    sceneId: scenes[i]?.id ?? `scene_${i + 1}`,
    title: scenes[i]?.title ?? `Scene ${i + 1}`,
    index: i,
    format,
    mimeType: slideArt.mimeType,
    buffer: slideArt.buffer,
    width: slideArt.width,
    height: slideArt.height,
  }));
}
