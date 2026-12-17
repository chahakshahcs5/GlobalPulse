import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildSampleDataForTemplate, getCanonicalBlockTemplate } from '@ai-news/block-studio';
import {
  buildEmbedHtmlSnippet,
  compileTailwindForHtml,
  exportStoryBlocks,
  exportTemplate,
  extractClassCandidates,
} from '@ai-news/block-renderer';
import { runCli } from '../../../libs/block-renderer/src/cli';
import type { StoryBlock } from '@ai-news/schemas';

describe('Phase 2: Block Renderer HTML, Email HTML, CSS & SVG Unit Suite', () => {
  it('extracts utility candidates and compiles pure-JS Tailwind v4 CSS with dark variant', async () => {
    const sampleMarkup =
      '<div class="rounded-2xl bg-slate-900 text-white dark:bg-slate-800 p-6 sm:grid-cols-2"></div>';
    const candidates = extractClassCandidates(sampleMarkup);
    expect(candidates).toContain('bg-slate-900');
    expect(candidates).toContain('dark:bg-slate-800');
    expect(candidates).toContain('sm:grid-cols-2');

    const css = await compileTailwindForHtml(sampleMarkup);
    expect(css).toContain('bg-slate-900');
    expect(css).toContain('.dark');
    expect(css).toContain('border-radius');
  });

  it('exports explainer_architecture to self-contained static HTML with declarative diagram fallback and no scripts', async () => {
    const template = getCanonicalBlockTemplate('explainer_architecture')!;
    const data = buildSampleDataForTemplate(template);

    const exported = await exportTemplate(template, data, {
      format: 'html',
      flattenClientBlocks: false,
    });

    const html = exported.buffer.toString('utf8');
    expect(exported.mimeType).toContain('text/html');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<style>');
    expect(html).toContain('How Event-Driven Image Pipelines Scale');
    expect(html).toContain('<svg');
    expect(html).not.toContain('Compiling flowchart diagram');
    expect(html).not.toContain('<script');
  });

  it('exports weekly_newsletter_digest to 600px email-safe HTML table markup', async () => {
    const template = getCanonicalBlockTemplate('weekly_newsletter_digest')!;
    const data = buildSampleDataForTemplate(template);

    const exported = await exportTemplate(template, data, {
      format: 'email_html',
    });

    const html = exported.buffer.toString('utf8');
    expect(exported.width).toBe(600);
    expect(html).toContain('role="presentation"');
    expect(html).toContain('max-width:600px');
    expect(html).toContain('GlobalPulse Dispatch');
    expect(html).not.toContain('<script');
  });

  it('sanitizes untrusted brand HTML, URLs, and CSS backgrounds against XSS/injection', async () => {
    const template = structuredClone(getCanonicalBlockTemplate('social_og_card')!);
    template.canvas.background = {
      type: 'solid',
      value: '#000; background-image: url(https://evil.example/x)',
    };

    const exported = await exportTemplate(
      template,
      {
        publisher: '<script>alert("xss")</script>',
        headline: 'Safe Headline',
        metricValue: '99%',
        metricLabel: 'Uptime',
      },
      {
        format: 'html',
        brand: {
          logoUrl: 'javascript:alert(1)',
          footerText: '<img src=x onerror=alert(1)>',
        },
      }
    );

    const html = exported.buffer.toString('utf8');
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).not.toContain('https://evil.example');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('extracts standalone SVG directly from chart blocks without launching Chromium', async () => {
    const chartBlock: StoryBlock = {
      id: 'blk_chart_1',
      blockType: 'chart',
      sortOrder: 0,
      data: {
        chartType: 'bar',
        title: 'Direct SVG Chart',
        xAxis: { key: 'label', label: 'Label' },
        yAxis: { label: 'Value' },
        series: [{ name: 'Metric', key: 'value' }],
        values: [
          { label: 'Alpha', value: 12 },
          { label: 'Beta', value: 28 },
        ],
      },
    };

    const exported = await exportStoryBlocks(
      [chartBlock],
      { width: 900, theme: 'light' },
      { format: 'svg' }
    );

    const svg = exported.buffer.toString('utf8');
    expect(exported.mimeType).toContain('image/svg+xml');
    expect(svg).toContain('<svg');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('Direct SVG Chart');
  });

  it('exports structured multi-slide JSON for carousel templates and generates embed snippets', async () => {
    const carousel = getCanonicalBlockTemplate('carousel_5_slide')!;
    const data = buildSampleDataForTemplate(carousel);
    const exported = await exportTemplate(carousel, data, { format: 'json' });
    const parsed = JSON.parse(exported.buffer.toString('utf8')) as {
      slides: Array<{ index: number; blocks: StoryBlock[] }>;
    };
    expect(parsed.slides).toHaveLength(5);

    const snippet = buildEmbedHtmlSnippet({
      apiBaseUrl: 'https://studio.example.com',
      templateId: 'explainer_architecture',
      data: { title: 'Hello' },
    });
    expect(snippet).toContain('attachShadow');
    expect(snippet).toContain('/api/block-templates/explainer_architecture/render');
  });

  it('runs the standalone block-render CLI to list presets and write an HTML output file', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'block-render-cli-'));
    try {
      const outPath = path.join(tmpDir, 'og-card.html');
      const listCode = await runCli(['--list-presets']);
      expect(listCode).toBe(0);

      const renderCode = await runCli([
        '--template',
        'social_og_card',
        '--format',
        'html',
        '--out',
        outPath,
      ]);
      expect(renderCode).toBe(0);
      const written = fs.readFileSync(outPath, 'utf8');
      expect(written).toContain('<!doctype html>');
      expect(written).toContain('Grid Battery Storage Costs');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
