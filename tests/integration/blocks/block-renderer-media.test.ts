import { describe, it, expect, afterAll } from 'vitest';
import { buildSampleDataForTemplate, getCanonicalBlockTemplate } from '@ai-news/block-studio';
import {
  exportTemplate,
  shutdownBrowserRenderer,
  uploadExportedAsset,
} from '@ai-news/block-renderer';
import { detectMediaType, s3Storage, sharedMediaRegistry } from '@ai-news/media';

describe('Phase 2: Headless Chromium Renderer (PNG, WebP, JPEG, PDF, Multi-Slide & Upload)', () => {
  afterAll(async () => {
    await shutdownBrowserRenderer();
  });

  it('renders explainer_architecture with real Mermaid SVG to PNG and flattened HTML', async () => {
    const template = getCanonicalBlockTemplate('explainer_architecture')!;
    const data = buildSampleDataForTemplate(template);

    const pngExport = await exportTemplate(template, data, {
      format: 'png',
      deviceScaleFactor: 2,
    });

    const detected = detectMediaType(pngExport.buffer);
    expect(detected?.mimeType).toBe('image/png');
    expect(pngExport.buffer.length).toBeGreaterThan(20_000);
    expect(pngExport.width).toBe(2400);
    expect(pngExport.height).toBeGreaterThan(400);

    const flattenedHtml = await exportTemplate(template, data, {
      format: 'html',
      flattenClientBlocks: true,
    });
    const htmlStr = flattenedHtml.buffer.toString('utf8');
    expect(htmlStr).toContain('data-mermaid-rendered="true"');
    expect(htmlStr).not.toContain('<script');
    expect(htmlStr).toContain('<svg');
  });

  it('renders social_og_card to JPEG and WebP with verified binary signatures', async () => {
    const ogCard = getCanonicalBlockTemplate('social_og_card')!;
    const data = buildSampleDataForTemplate(ogCard);

    const jpegExport = await exportTemplate(ogCard, data, {
      format: 'jpeg',
      deviceScaleFactor: 1,
    });
    expect(detectMediaType(jpegExport.buffer)?.mimeType).toBe('image/jpeg');
    expect(jpegExport.width).toBe(1200);
    expect(jpegExport.height).toBe(630);

    const webpExport = await exportTemplate(ogCard, data, {
      format: 'webp',
      deviceScaleFactor: 1,
    });
    expect(detectMediaType(webpExport.buffer)?.mimeType).toBe('image/webp');
  });

  it('renders executive_kpi_report to a valid A4 PDF document', async () => {
    const report = getCanonicalBlockTemplate('executive_kpi_report')!;
    const data = buildSampleDataForTemplate(report);

    const pdfExport = await exportTemplate(report, data, { format: 'pdf' });
    expect(detectMediaType(pdfExport.buffer)?.mimeType).toBe('application/pdf');
    expect(pdfExport.buffer.length).toBeGreaterThan(10_000);
  });

  it('renders carousel_5_slide into 5 separate slide PNGs and uploads to object storage', async () => {
    const carousel = getCanonicalBlockTemplate('carousel_5_slide')!;
    const data = buildSampleDataForTemplate(carousel);

    const exported = await exportTemplate(carousel, data, {
      format: 'png',
      splitSlides: true,
      deviceScaleFactor: 1,
    });

    expect(exported.slides).toBeDefined();
    expect(exported.slides).toHaveLength(5);
    for (const slide of exported.slides!) {
      expect(detectMediaType(slide.buffer)?.mimeType).toBe('image/png');
      expect(slide.width).toBe(1080);
      expect(slide.height).toBe(1350);
    }

    const uploaded = await uploadExportedAsset(exported, {
      organizationId: 'org_test_renders',
      filenamePrefix: 'carousel-test',
      altText: '5-slide carousel explainer',
    });

    expect(uploaded.url).toContain('renders/org_test_renders/');
    expect(uploaded.slides).toHaveLength(5);
    expect(sharedMediaRegistry.get(uploaded.id)?.url).toBe(uploaded.url);

    expect(uploaded.url).toBe(s3Storage.getPublicUrl(uploaded.key));
    expect(uploaded.bytes).toBe(exported.buffer.length);
    const downloadUrl = await s3Storage.getDownloadUrl(uploaded.key);
    expect(downloadUrl).toContain(uploaded.key);
  });
});
