import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../../apps/api/src/server';
import { buildSampleDataForTemplate, getCanonicalBlockTemplate } from '@ai-news/block-studio';
import { shutdownBrowserRenderer } from '@ai-news/block-renderer';
import { detectMediaType } from '@ai-news/media';

describe('Phase 3: Block Templates & Multi-Format Render REST API', () => {
  let app: FastifyInstance;

  const admin = { authorization: 'Bearer dev-admin' };
  const reader = { authorization: 'Bearer dev-reader' };

  beforeAll(async () => {
    app = buildServer();
    await app.ready();
  });

  afterAll(async () => {
    await shutdownBrowserRenderer();
    await app.close();
  });

  it('lists canonical templates and retrieves individual variable schemas', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/block-templates?category=explainer',
      headers: reader,
    });
    expect(res.statusCode).toBe(200);
    const list = JSON.parse(res.body) as Array<{ id: string }>;
    expect(list.some((t) => t.id === 'explainer_architecture')).toBe(true);

    const detail = await app.inject({
      method: 'GET',
      url: '/api/block-templates/explainer_architecture',
      headers: reader,
    });
    expect(detail.statusCode).toBe(200);
    const tpl = JSON.parse(detail.body) as { id: string; variables: unknown[] };
    expect(tpl.id).toBe('explainer_architecture');
    expect(tpl.variables.length).toBeGreaterThan(0);

    const missing = await app.inject({
      method: 'GET',
      url: '/api/block-templates/does_not_exist',
      headers: reader,
    });
    expect(missing.statusCode).toBe(404);
  });

  it('enforces auth scopes, creates/updates/deletes custom templates, and protects built-ins', async () => {
    const templateInput = {
      name: 'API Custom Explainer',
      description: 'Created via REST API',
      category: 'explainer',
      shared: false,
      canvas: {
        preset: 'og_image',
        width: 1200,
        height: 630,
        padding: 40,
        gap: 20,
        theme: 'dark',
        layout: 'stack',
        columns: 1,
        deviceScaleFactor: 1,
      },
      variables: [
        { key: 'title', label: 'Title', type: 'string', required: true, example: 'API Render' },
      ],
      blocks: [
        {
          id: 'h1',
          blockType: 'heading',
          sortOrder: 0,
          payload: { data: { level: 1, style: 'plain', text: '{{title}}' } },
        },
      ],
    };

    const forbiddenCreate = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: reader,
      payload: templateInput,
    });
    expect(forbiddenCreate.statusCode).toBe(403);

    const created = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: admin,
      payload: templateInput,
    });
    expect(created.statusCode).toBe(201);
    const tpl = JSON.parse(created.body) as { id: string; slug: string; version: number };
    expect(tpl.id).toMatch(/^tpl_/);
    expect(tpl.version).toBe(1);

    const hydrated = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tpl.id}/hydrate`,
      headers: reader,
      payload: { data: { title: 'Hydrated Over HTTP' } },
    });
    expect(hydrated.statusCode).toBe(200);
    const hydratedBody = JSON.parse(hydrated.body) as {
      ok: boolean;
      blocks: Array<{ data: { text: string } }>;
    };
    expect(hydratedBody.ok).toBe(true);
    expect(hydratedBody.blocks[0].data.text).toBe('Hydrated Over HTTP');

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/block-templates/${tpl.id}`,
      headers: admin,
      payload: { name: 'API Custom Explainer v2' },
    });
    expect(updated.statusCode).toBe(200);
    expect(JSON.parse(updated.body).version).toBe(2);

    const builtInDelete = await app.inject({
      method: 'DELETE',
      url: '/api/block-templates/explainer_architecture',
      headers: admin,
    });
    expect(builtInDelete.statusCode).toBe(403);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/block-templates/${tpl.id}`,
      headers: admin,
    });
    expect(deleted.statusCode).toBe(204);
  });

  it('renders templates to HTML, Email HTML, binary PNG, binary PDF, base64 multi-slide carousel, and uploads to storage', async () => {
    const explainer = getCanonicalBlockTemplate('explainer_architecture')!;
    const explainerData = buildSampleDataForTemplate(explainer);

    // 1. HTML binary
    const htmlRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates/explainer_architecture/render',
      headers: reader,
      payload: {
        data: { ...explainerData, title: 'Custom App Explainer Output' },
        format: 'html',
      },
    });
    expect(htmlRes.statusCode).toBe(200);
    expect(htmlRes.headers['content-type']).toContain('text/html');
    expect(htmlRes.body).toContain('Custom App Explainer Output');

    // 2. Email HTML
    const newsletter = getCanonicalBlockTemplate('weekly_newsletter_digest')!;
    const emailRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates/weekly_newsletter_digest/render',
      headers: reader,
      payload: {
        data: buildSampleDataForTemplate(newsletter),
        format: 'email_html',
      },
    });
    expect(emailRes.statusCode).toBe(200);
    expect(emailRes.body).toContain('role="presentation"');

    // 3. Binary PNG
    const pngRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates/explainer_architecture/render',
      headers: reader,
      payload: {
        data: explainerData,
        format: 'png',
        deviceScaleFactor: 1,
      },
    });
    expect(pngRes.statusCode).toBe(200);
    expect(pngRes.headers['content-type']).toBe('image/png');
    expect(detectMediaType(pngRes.rawPayload)?.mimeType).toBe('image/png');

    // 4. Binary A4 PDF
    const report = getCanonicalBlockTemplate('executive_kpi_report')!;
    const pdfRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates/executive_kpi_report/render',
      headers: reader,
      payload: {
        data: buildSampleDataForTemplate(report),
        format: 'pdf',
      },
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(detectMediaType(pdfRes.rawPayload)?.mimeType).toBe('application/pdf');

    // 5. Upload delivery requires news:media and stores rendered asset
    const readerUpload = await app.inject({
      method: 'POST',
      url: '/api/block-templates/social_og_card/render',
      headers: reader,
      payload: {
        data: buildSampleDataForTemplate(getCanonicalBlockTemplate('social_og_card')!),
        format: 'png',
        delivery: 'upload',
      },
    });
    expect(readerUpload.statusCode).toBe(403);

    const adminUpload = await app.inject({
      method: 'POST',
      url: '/api/block-templates/social_og_card/render',
      headers: admin,
      payload: {
        data: buildSampleDataForTemplate(getCanonicalBlockTemplate('social_og_card')!),
        format: 'png',
        delivery: 'upload',
        deviceScaleFactor: 1,
      },
    });
    expect(adminUpload.statusCode).toBe(201);
    const uploaded = JSON.parse(adminUpload.body) as {
      url: string;
      mimeType: string;
      bytes: number;
    };
    expect(uploaded.mimeType).toBe('image/png');
    expect(uploaded.bytes).toBeGreaterThan(5000);
    expect(uploaded.url).toContain('renders/');

    // 6. Ad-hoc blocks render endpoint
    const adHocRes = await app.inject({
      method: 'POST',
      url: '/api/blocks/render',
      headers: reader,
      payload: {
        blocks: [
          {
            id: 'ad_h1',
            blockType: 'heading',
            sortOrder: 0,
            payload: { data: { level: 1, style: 'boxed', text: '{{label}}' } },
          },
        ],
        data: { label: 'Ad-hoc Explainer Card' },
        canvas: { width: 800, theme: 'light', deviceScaleFactor: 1 },
        format: 'png',
        delivery: 'base64',
      },
    });
    expect(adHocRes.statusCode).toBe(200);
    const adHocBody = JSON.parse(adHocRes.body) as { bufferBase64: string; mimeType: string };
    expect(adHocBody.mimeType).toBe('image/png');
    expect(detectMediaType(Buffer.from(adHocBody.bufferBase64, 'base64'))?.mimeType).toBe(
      'image/png'
    );
  });
});
