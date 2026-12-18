import http from 'node:http';
import { createHmac } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AuthService,
  computeStudioWebhookSignature,
  getStudioRenderSigningSecret,
  type AuthenticatedPrincipal,
} from '@ai-news/auth';
import { createDatabaseService } from '@ai-news/database';
import { detectMediaType } from '@ai-news/media';
import { isFfmpegAvailable, shutdownBrowserRenderer } from '@ai-news/block-renderer';
import { buildServer } from '../../../apps/api/src/server';
import { registerBlockTemplateTools } from '../../../apps/mcp-server/src/tools/block-template.tools';

function parseMcpJson<T>(res: unknown): T {
  const { content } = (res ?? {}) as { content?: Array<{ text?: string }> };
  return JSON.parse(content?.[0]?.text ?? '{}') as T;
}

describe('Studio Platform Capabilities E2E (Phases 1-5: Cache, Signed URLs, Keys, Brand Kits, Versioning, Preflight, Video/Office, GeoJoin, Batch, DataSources, Packs & MCP)', () => {
  let app: FastifyInstance;
  let tokenA: string;
  let tokenB: string;

  let mcpServer: McpServer;
  let mcpClient: Client;

  beforeAll(async () => {
    app = buildServer();
    await app.ready();

    tokenA = AuthService.generateToken({
      id: 'usr_studio_a',
      email: 'studio-a@example.com',
      role: 'editor',
      organizationId: 'org_studio_shared',
      scopes: ['news:read', 'news:write', 'news:media'],
    });
    tokenB = AuthService.generateToken({
      id: 'usr_studio_b',
      email: 'studio-b@example.com',
      role: 'editor',
      organizationId: 'org_studio_shared',
      scopes: ['news:read', 'news:write', 'news:media'],
    });

    const mcpDb = createDatabaseService({ memory: true });
    const mcpPrincipal: AuthenticatedPrincipal = {
      id: 'usr_mcp_studio',
      organizationId: 'org_mcp_studio',
      role: 'ai_agent',
      clientType: 'custom_mcp',
      scopes: ['news:read', 'news:write', 'news:media'],
    };
    mcpServer = new McpServer({ name: 'studio-platform-mcp', version: '1.0.0' });
    registerBlockTemplateTools(mcpServer, mcpDb, () => mcpPrincipal);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    mcpClient = new Client({ name: 'mcp-studio-client', version: '1.0.0' }, { capabilities: {} });
    await mcpServer.connect(serverTransport);
    await mcpClient.connect(clientTransport);
  });

  afterAll(async () => {
    await shutdownBrowserRenderer();
    await mcpClient.close();
    await mcpServer.close();
    await app.close();
  });

  it('Phase 1: isolates private Brand Kits, merges typography/logo/watermark, formats RTL + locale + print bleed', async () => {
    const createKit = await app.inject({
      method: 'POST',
      url: '/api/brand-kits',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Al-Noor Arabic Editorial',
        visibility: 'private',
        brand: {
          name: 'Al-Noor Press',
          accentColor: '#10b981',
          watermarkText: 'CONFIDENTIAL DRAFT',
          logoSvg: '<svg width="16" height="16"><circle cx="8" cy="8" r="6" fill="#10b981"/></svg>',
        },
        locale: {
          locale: 'ar-SA',
          rtl: true,
        },
      },
    });
    expect(createKit.statusCode).toBe(201);
    const kit = createKit.json() as { id: string; slug: string };

    // User B in same org cannot access User A's private Brand Kit
    const listB = await app.inject({
      method: 'GET',
      url: '/api/brand-kits',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(listB.statusCode).toBe(200);
    expect((listB.json() as Array<{ id: string }>).some((k) => k.id === kit.id)).toBe(false);

    const getB = await app.inject({
      method: 'GET',
      url: `/api/brand-kits/${kit.id}`,
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(getB.statusCode).toBe(404);

    // Create a template using locale formatting helpers ({{currency:val}} / {{num:val}})
    const createTpl = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Brand Localized Brief',
        category: 'report',
        visibility: 'private',
        canvas: {
          preset: 'og_image',
          width: 1200,
          height: 630,
          padding: 36,
          gap: 16,
          theme: 'dark',
          layout: 'stack',
          columns: 1,
          deviceScaleFactor: 1,
        },
        variables: [
          {
            key: 'headline',
            label: 'Headline',
            type: 'string',
            required: true,
            example: 'Budget Update',
          },
          { key: 'amount', label: 'Amount', type: 'number', required: false, example: 1250000 },
        ],
        blocks: [
          {
            id: 'h1',
            blockType: 'heading',
            sortOrder: 0,
            payload: {
              data: {
                level: 1,
                style: 'plain',
                text: '{{headline}} — {{currency:amount:USD}}',
              },
            },
          },
        ],
      },
    });
    expect(createTpl.statusCode).toBe(201);
    const tpl = createTpl.json() as { id: string };

    // Render with brandId + print bleed/cropMarks to HTML & verify RTL + watermark + locale formatting + crop CSS
    const htmlRes = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tpl.id}/render`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        format: 'html',
        delivery: 'binary',
        brandId: kit.id,
        bleedMm: 3,
        cropMarks: true,
        data: { headline: 'Q4 Fiscal Report', amount: 1250000 },
      },
    });
    expect(htmlRes.statusCode).toBe(200);
    expect(htmlRes.headers.etag).toBeTruthy();
    expect(htmlRes.headers['x-render-cache']).toBe('MISS');
    const html = htmlRes.body;
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('lang="ar-SA"');
    expect(html).toContain('CONFIDENTIAL DRAFT');
    expect(html).toContain('@page');
    expect(html).toContain('bleed: 3mm');
    expect(html).toContain('marks: crop');

    // Second identical render hits cache cleanly and honors ETag If-None-Match -> 304
    const etag = htmlRes.headers.etag as string;
    const hitRes = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tpl.id}/render`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        format: 'html',
        delivery: 'binary',
        brandId: kit.id,
        bleedMm: 3,
        cropMarks: true,
        data: { headline: 'Q4 Fiscal Report', amount: 1250000 },
      },
    });
    expect(hitRes.statusCode).toBe(200);
    expect(hitRes.headers['x-render-cache']).toBe('HIT');
    expect(hitRes.headers.etag).toBe(etag);

    const notModifiedRes = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tpl.id}/render`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'if-none-match': etag,
      },
      payload: {
        format: 'html',
        delivery: 'binary',
        brandId: kit.id,
        bleedMm: 3,
        cropMarks: true,
        data: { headline: 'Q4 Fiscal Report', amount: 1250000 },
      },
    });
    expect(notModifiedRes.statusCode).toBe(304);
  });

  it('Phase 1: enforces version snapshots (?version=1 vs v2), structural diff, project API keys (403 allowedTemplates + 429 rate limit), and signed public URLs + oEmbed', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Versioned Metric Brief',
        slug: 'versioned-metric-brief',
        category: 'explainer',
        visibility: 'private',
        canvas: {
          preset: 'og_image',
          width: 1200,
          height: 630,
          padding: 36,
          gap: 16,
          theme: 'dark',
          layout: 'stack',
          columns: 1,
          deviceScaleFactor: 1,
        },
        variables: [
          { key: 'headline', label: 'Headline', type: 'string', required: true, example: 'V1' },
        ],
        blocks: [
          {
            id: 'h',
            blockType: 'heading',
            sortOrder: 0,
            payload: { data: { level: 1, style: 'plain', text: '{{headline}}' } },
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const tpl = createRes.json() as { id: string; slug: string; version: number };
    expect(tpl.version).toBe(1);

    // Update template to v2
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/block-templates/${tpl.id}`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Versioned Metric Brief v2',
        canvas: { theme: 'light' },
      },
    });
    expect(updateRes.statusCode).toBe(200);
    expect((updateRes.json() as { version: number }).version).toBe(2);

    // List versions & diff v1 vs v2
    const versionsRes = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tpl.id}/versions`,
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(versionsRes.statusCode).toBe(200);
    expect((versionsRes.json() as Array<{ version: number }>).map((v) => v.version)).toEqual([
      1, 2,
    ]);

    const diffRes = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tpl.id}/versions/diff?from=1&to=2`,
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(diffRes.statusCode).toBe(200);
    const diffJson = diffRes.json() as { changes: Array<{ path: string }> };
    expect(diffJson.changes.some((c) => c.path === 'canvas.theme' || c.path === 'name')).toBe(true);

    // Pinned version v1 fetch preserves dark theme, User B still denied
    const v1Res = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tpl.id}?version=1`,
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(v1Res.statusCode).toBe(200);
    expect((v1Res.json() as { canvas: { theme: string } }).canvas.theme).toBe('dark');

    const diffDenied = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tpl.id}/versions/diff?from=1&to=2`,
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(diffDenied.statusCode).toBe(404);

    // Mint a signed public render URL & fetch without any Auth header!
    const mintRes = await app.inject({
      method: 'POST',
      url: '/api/renders/signed-url',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        kind: 'template',
        targetId: tpl.id,
        version: 1,
        format: 'png',
        data: { headline: 'Public Signed PNG' },
      },
    });
    expect(mintRes.statusCode).toBe(201);
    const signed = mintRes.json() as {
      token: string;
      publicPath: string;
      embedPath: string;
      oEmbedUrl: string;
      iframeHtml: string;
    };
    expect(signed.iframeHtml).toContain('<iframe');

    const pubPng = await app.inject({ method: 'GET', url: signed.publicPath });
    expect(pubPng.statusCode).toBe(200);
    expect(pubPng.headers['content-type']).toContain('image/png');
    expect(detectMediaType(pubPng.rawPayload)?.mimeType).toBe('image/png');
    const pubEtag = pubPng.headers.etag as string;
    expect(pubEtag).toBeTruthy();

    // 304 on public ETag revalidation
    const pub304 = await app.inject({
      method: 'GET',
      url: signed.publicPath,
      headers: { 'if-none-match': pubEtag },
    });
    expect(pub304.statusCode).toBe(304);

    // Embed & oEmbed without auth headers
    const pubEmbed = await app.inject({ method: 'GET', url: signed.embedPath });
    expect(pubEmbed.statusCode).toBe(200);
    expect(pubEmbed.body).toContain('Public Signed PNG');

    const oembedRes = await app.inject({
      method: 'GET',
      url: `/api/oembed?url=${encodeURIComponent(`http://localhost:4000${signed.publicPath}`)}`,
    });
    expect(oembedRes.statusCode).toBe(200);
    expect((oembedRes.json() as { type: string; html: string }).type).toBe('rich');

    // Tampered signature or expired token rejected with 401
    const tampered = `${signed.token.slice(0, -4)}xxxx`;
    const tamperedRes = await app.inject({ method: 'GET', url: `/api/r/${tampered}` });
    expect(tamperedRes.statusCode).toBe(401);

    const expiredClaims = Buffer.from(
      JSON.stringify({
        kind: 'template',
        targetId: tpl.id,
        organizationId: 'org_studio_shared',
        createdBy: 'usr_studio_a',
        data: {},
        format: 'html',
        exp: Math.floor(Date.now() / 1000) - 120,
      }),
      'utf8'
    ).toString('base64url');
    const expiredSig = createHmac('sha256', getStudioRenderSigningSecret())
      .update(expiredClaims, 'utf8')
      .digest('base64url');
    const expiredRes = await app.inject({
      method: 'GET',
      url: `/api/r/${expiredClaims}.${expiredSig}`,
    });
    expect(expiredRes.statusCode).toBe(401);

    // Mint scoped API key restricted to tpl.id and rateLimitPerMin: 2
    const keyRes = await app.inject({
      method: 'POST',
      url: '/api/studio-keys',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'CI Export Bot',
        scopes: ['news:read'],
        allowedTemplates: [tpl.id],
        rateLimitPerMin: 2,
      },
    });
    expect(keyRes.statusCode).toBe(201);
    const createdKey = keyRes.json() as { id: string; plainTextKey: string };
    expect(createdKey.plainTextKey.startsWith('gp_studio_')).toBe(true);

    // Allowed template succeeds (1/2)
    const keyOk = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tpl.id}`,
      headers: { 'x-api-key': createdKey.plainTextKey },
    });
    expect(keyOk.statusCode).toBe(200);

    // Unlisted canonical template denied with 403 (2/2)
    const keyForbidden = await app.inject({
      method: 'GET',
      url: '/api/block-templates/social_og_card',
      headers: { 'x-api-key': createdKey.plainTextKey },
    });
    expect(keyForbidden.statusCode).toBe(403);

    // 3rd request in same minute triggers 429 Too Many Requests!
    const key429 = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tpl.id}`,
      headers: { 'x-api-key': createdKey.plainTextKey },
    });
    expect(key429.statusCode).toBe(429);

    // Revoke key cleans up
    const delKey = await app.inject({
      method: 'DELETE',
      url: `/api/studio-keys/${createdKey.id}`,
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(delKey.statusCode).toBe(204);
  });

  it('Phase 2: runs Chromium preflight verification (overflow, broken img, console error), auto-pagination, blueprint audit, codegen & HTML import', async () => {
    // 1. HTML Snippet -> Custom Block import
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks/import-html',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Snippet Banner',
        html: '<div class="banner"><h2>{{headline}}</h2><span>{{metric_count}}</span>{{#if active}}<b>LIVE</b>{{/if}}</div>',
        css: '.banner{padding:20px;background:#111827;color:#f8fafc;}',
        save: true,
      },
    });
    expect(importRes.statusCode).toBe(200);
    const imported = importRes.json() as {
      saved: boolean;
      customBlock: { blockType: string; fields: Array<{ key: string; type: string }> };
    };
    expect(imported.saved).toBe(true);
    expect(
      imported.customBlock.fields.some((f) => f.key === 'metric_count' && f.type === 'number')
    ).toBe(true);

    // 2. Preflight verify catches broken image, overflow, and console errors on ad-hoc sandbox block
    await app.inject({
      method: 'POST',
      url: '/api/custom-blocks',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        blockType: 'preflight_buggy_widget',
        name: 'Buggy Preflight Widget',
        category: 'interactive',
        visibility: 'private',
        fields: [{ key: 'label', label: 'Label', type: 'string', example: 'Test' }],
        renderSpec: {
          mode: 'sandbox',
          html: '<div style="width:920px;background:#111;color:#fff">Wide Overflow</div><img src="data:image/png;base64,notvalid" />',
          script: 'console.error("intentional agent bug");',
          allowScripts: true,
          height: 160,
        },
      },
    });

    const badVerify = await app.inject({
      method: 'POST',
      url: '/api/renders/verify',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        canvas: { width: 360, padding: 20, gap: 12, theme: 'dark' },
        blocks: [
          {
            id: 'b1',
            blockType: 'preflight_buggy_widget',
            sortOrder: 0,
            payload: { data: { label: 'X' } },
          },
        ],
        includePreviewThumbnail: true,
      },
    });
    expect(badVerify.statusCode).toBe(200);
    const badReport = badVerify.json() as {
      ok: boolean;
      documentScrollWidth: number;
      viewportWidth: number;
      brokenImageCount: number;
      consoleErrors: string[];
      issues: Array<{ code: string }>;
      previewThumbnailBase64?: string;
    };
    expect(badReport.ok).toBe(false);
    expect(badReport.documentScrollWidth).toBeGreaterThan(badReport.viewportWidth);
    expect(badReport.brokenImageCount).toBeGreaterThanOrEqual(1);
    expect(badReport.consoleErrors.some((e) => e.includes('intentional agent bug'))).toBe(true);
    expect(badReport.previewThumbnailBase64).toBeTruthy();

    // Clean canonical template passes preflight cleanly
    const goodVerify = await app.inject({
      method: 'POST',
      url: '/api/renders/verify',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        templateId: 'social_og_card',
        data: {
          headline: 'Clean Preflight Render',
          metricValue: '98%',
          metricLabel: 'Reliability',
        },
      },
    });
    expect(goodVerify.statusCode).toBe(200);
    expect((goodVerify.json() as { ok: boolean }).ok).toBe(true);

    // 3. Audit Blueprint + Auto-Paginate + SDK Codegen (TS, Python, Zod)
    const auditRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates/audit',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Low Contrast Dense Deck',
        category: 'report',
        canvas: {
          preset: 'a4_portrait',
          width: 794,
          height: 1123,
          padding: 40,
          gap: 20,
          theme: 'light',
          background: { type: 'solid', value: '#ffffff' },
          brand: { textColor: '#e2e8f0' },
        },
        variables: [{ key: 'missingSample', label: 'Req', type: 'string', required: true }],
        blocks: Array.from({ length: 6 }, (_, i) => ({
          id: `c_${i}`,
          blockType: 'chart',
          sortOrder: i,
          payload: {
            data: {
              title: `Chart ${i + 1}`,
              chartType: 'bar',
              labels: ['A', 'B'],
              series: [{ name: 'S1', values: [10, 20] }],
            },
          },
        })),
      },
    });
    expect(auditRes.statusCode).toBe(200);
    const auditJson = auditRes.json() as { ok: boolean; suggestions: Array<{ code: string }> };
    expect(auditJson.suggestions.some((s) => s.code === 'LOW_WCAG_CONTRAST')).toBe(true);
    expect(auditJson.suggestions.some((s) => s.code === 'MISSING_SAMPLE_DATA')).toBe(true);
    expect(auditJson.suggestions.some((s) => s.code === 'NEEDS_PAGINATION')).toBe(true);

    const createDense = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Auto Paginate Report',
        category: 'report',
        visibility: 'private',
        canvas: {
          preset: 'a4_portrait',
          width: 794,
          height: 1123,
          padding: 40,
          gap: 20,
          theme: 'dark',
          layout: 'stack',
          columns: 1,
          deviceScaleFactor: 1,
        },
        variables: [],
        blocks: Array.from({ length: 5 }, (_, i) => ({
          id: `p_${i}`,
          blockType: 'map',
          sortOrder: i,
          payload: { data: { title: `Map ${i + 1}`, center: [78.96, 20.59], zoom: 3 } },
        })),
      },
    });
    const denseId = (createDense.json() as { id: string }).id;
    const pagRes = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${denseId}/auto-paginate`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: { apply: true },
    });
    expect(pagRes.statusCode).toBe(200);
    const paginatedTpl = pagRes.json() as { blocks: Array<{ pageBreakAfter?: boolean }> };
    expect(paginatedTpl.blocks.some((b) => b.pageBreakAfter === true)).toBe(true);

    for (const lang of ['typescript', 'python', 'zod'] as const) {
      const sdkRes = await app.inject({
        method: 'POST',
        url: '/api/studio/codegen',
        headers: { Authorization: `Bearer ${tokenA}` },
        payload: { language: lang, templateIds: ['social_og_card'] },
      });
      expect(sdkRes.statusCode).toBe(200);
      const body = sdkRes.json() as { language: string; code: string };
      expect(body.code.length).toBeGreaterThan(80);
    }
  }, 60_000);

  it('Phase 3: exports editable PowerPoint PPTX, Word DOCX, and animated MP4 / GIF videos', async () => {
    const templatePayload = {
      name: 'Office and Video Deck',
      category: 'carousel',
      visibility: 'private',
      canvas: {
        preset: 'slide_16_9',
        width: 960,
        height: 540,
        padding: 32,
        gap: 16,
        theme: 'dark',
        layout: 'stack',
        columns: 1,
        deviceScaleFactor: 1,
      },
      variables: [
        { key: 'title', label: 'Title', type: 'string', required: true, example: 'Q4 Insights' },
      ],
      blocks: [
        {
          id: 's1_h',
          blockType: 'heading',
          sortOrder: 0,
          payload: { data: { level: 1, style: 'plain', text: '{{title}}' } },
        },
        {
          id: 's1_t',
          blockType: 'table',
          sortOrder: 1,
          pageBreakAfter: true,
          payload: {
            data: {
              headers: ['Metric', 'Value'],
              rows: [
                ['Latency', '42 ms'],
                ['Uptime', '99.98%'],
              ],
            },
          },
        },
        {
          id: 's2_m',
          blockType: 'map',
          sortOrder: 2,
          payload: {
            data: {
              title: 'India Grid Overview',
              style: 'dark',
              center: [78.96, 20.59],
              zoom: 3.4,
            },
          },
        },
      ],
    };

    const tplRes = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: templatePayload,
    });
    expect(tplRes.statusCode).toBe(201);
    const tplId = (tplRes.json() as { id: string }).id;

    // PPTX ZIP archive
    const pptxRes = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tplId}/render`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: { format: 'pptx', delivery: 'binary', data: { title: 'Annual Office Export' } },
    });
    expect(pptxRes.statusCode).toBe(200);
    expect(pptxRes.headers['content-type']).toContain('presentationml.presentation');
    expect(pptxRes.rawPayload.subarray(0, 2).toString('ascii')).toBe('PK');

    // DOCX ZIP archive
    const docxRes = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tplId}/render`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: { format: 'docx', delivery: 'binary', data: { title: 'Annual Word Report' } },
    });
    expect(docxRes.statusCode).toBe(200);
    expect(docxRes.headers['content-type']).toContain('wordprocessingml.document');
    expect(docxRes.rawPayload.subarray(0, 2).toString('ascii')).toBe('PK');

    if (isFfmpegAvailable()) {
      const gifRes = await app.inject({
        method: 'POST',
        url: `/api/block-templates/${tplId}/render`,
        headers: { Authorization: `Bearer ${tokenA}` },
        payload: {
          format: 'gif',
          delivery: 'binary',
          fps: 6,
          durationMs: 1000,
          data: { title: 'Animated Briefing' },
        },
      });
      expect(gifRes.statusCode).toBe(200);
      expect(gifRes.rawPayload.subarray(0, 3).toString('ascii')).toBe('GIF');

      const mp4Res = await app.inject({
        method: 'POST',
        url: `/api/block-templates/${tplId}/render`,
        headers: { Authorization: `Bearer ${tokenA}` },
        payload: {
          format: 'mp4',
          delivery: 'binary',
          fps: 6,
          durationMs: 1000,
          data: { title: 'Animated Briefing MP4' },
        },
      });
      expect(mp4Res.statusCode).toBe(200);
      expect(mp4Res.rawPayload.subarray(4, 8).toString('ascii')).toBe('ftyp');
    }
  }, 60_000);

  it('Phase 4: joins CSV to GeoJSON boundaries, enforces SSRF blocks & live HTTP connectors, delivers HMAC batch webhooks, and imports Starter Packs', async () => {
    // 1. CSV-to-GeoJSON Boundary Auto-Joiner
    const joinRes = await app.inject({
      method: 'POST',
      url: '/api/geo/join',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        csv: 'country,renewable_pct\nIN,44\nUS,24\nDE,56\n',
        propertyName: 'renewable_pct',
      },
    });
    expect(joinRes.statusCode).toBe(200);
    const joined = joinRes.json() as {
      matchedCount: number;
      geojson: { type: string; features: Array<{ properties?: Record<string, unknown> }> };
      suggestedCamera: { longitude: number; latitude: number; zoom: number };
    };
    expect(joined.matchedCount).toBe(3);
    expect(joined.geojson.type).toBe('FeatureCollection');

    // 2. Starter Pack list, export, and user-isolated import
    const listPacks = await app.inject({
      method: 'GET',
      url: '/api/packs',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(listPacks.statusCode).toBe(200);
    const packs = listPacks.json() as Array<{ id: string }>;
    expect(packs.some((p) => p.id === 'saas_release_pack')).toBe(true);

    const importPack = await app.inject({
      method: 'POST',
      url: '/api/packs/import',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: packs[0],
    });
    expect(importPack.statusCode).toBe(200);
    expect(
      (importPack.json() as { importedCustomBlocks: number }).importedCustomBlocks
    ).toBeGreaterThanOrEqual(1);

    // 3. SSRF blocking rejects private loopback & IMDS URLs when flag unset
    const ssrfLoopback = await app.inject({
      method: 'POST',
      url: '/api/data-sources',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        name: 'Blocked Metadata Probe',
        sourceType: 'json_url',
        url: 'http://169.254.169.254/latest/meta-data/',
      },
    });
    expect(ssrfLoopback.statusCode).toBe(422);

    // 4. Local test HTTP server for Live Connector + HMAC Webhook verification
    const receivedWebhooks: Array<{ signature: string; body: string }> = [];
    const server = http.createServer((req, res) => {
      if (req.url === '/metrics.json' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ stats: { headline: 'Live API Pulse', score: 97 } }));
        return;
      }
      if (req.url === '/webhook' && req.method === 'POST') {
        let raw = '';
        req.on('data', (c) => {
          raw += String(c);
        });
        req.on('end', () => {
          receivedWebhooks.push({
            signature: String(req.headers['x-globalpulse-signature'] ?? ''),
            body: raw,
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{"ok":true}');
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    process.env.STUDIO_ALLOW_PRIVATE_URLS = 'true';
    try {
      const dsRes = await app.inject({
        method: 'POST',
        url: '/api/data-sources',
        headers: { Authorization: `Bearer ${tokenA}` },
        payload: {
          name: 'Local Test JSON Connector',
          sourceType: 'json_url',
          url: `http://127.0.0.1:${port}/metrics.json`,
          mapping: { headline: 'stats.headline', score: 'stats.score' },
          ttlSeconds: 300,
        },
      });
      expect(dsRes.statusCode).toBe(201);
      const ds = dsRes.json() as { id: string };

      const fetch1 = await app.inject({
        method: 'POST',
        url: `/api/data-sources/${ds.id}/fetch`,
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      expect(fetch1.statusCode).toBe(200);
      expect(fetch1.json()).toMatchObject({
        cached: false,
        data: { headline: 'Live API Pulse', score: 97 },
      });

      const fetch2 = await app.inject({
        method: 'POST',
        url: `/api/data-sources/${ds.id}/fetch`,
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      expect(fetch2.statusCode).toBe(200);
      expect((fetch2.json() as { cached: boolean }).cached).toBe(true);

      // Batch render job with idempotencyKey + HMAC-SHA256 signed webhook
      const webhookSecret = 'super-secret-webhook-signing-token';
      const batchRes = await app.inject({
        method: 'POST',
        url: '/api/renders/batch?inline=true',
        headers: { Authorization: `Bearer ${tokenA}` },
        payload: {
          idempotencyKey: 'batch-idemp-key-001',
          webhookUrl: `http://127.0.0.1:${port}/webhook`,
          webhookSecret,
          items: [
            {
              itemId: 'card_1',
              kind: 'template',
              targetId: 'social_og_card',
              format: 'png',
              delivery: 'base64',
              data: { headline: 'Batch Item One', metricValue: '99.9%', metricLabel: 'Uptime' },
            },
          ],
        },
      });
      expect(batchRes.statusCode).toBe(202);
      const job = batchRes.json() as {
        id: string;
        status: string;
        completedCount: number;
        results: Array<{ status: string; bufferBase64?: string }>;
      };
      expect(job.status).toBe('completed');
      expect(job.completedCount).toBe(1);
      expect(job.results[0].bufferBase64).toBeTruthy();

      // Re-submitting with same idempotencyKey returns the exact same job ID
      const replayRes = await app.inject({
        method: 'POST',
        url: '/api/renders/batch?inline=true',
        headers: { Authorization: `Bearer ${tokenA}` },
        payload: {
          idempotencyKey: 'batch-idemp-key-001',
          items: [
            {
              kind: 'template',
              targetId: 'social_og_card',
              format: 'png',
              delivery: 'base64',
              data: { headline: 'Ignored Duplicate', metricValue: '0%', metricLabel: 'Unused' },
            },
          ],
        },
      });
      expect((replayRes.json() as { id: string }).id).toBe(job.id);

      // Webhook signature verified cleanly
      expect(receivedWebhooks.length).toBe(1);
      expect(receivedWebhooks[0].signature).toBe(
        computeStudioWebhookSignature(receivedWebhooks[0].body, webhookSecret)
      );
    } finally {
      delete process.env.STUDIO_ALLOW_PRIVATE_URLS;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('Phase 5: executes new MCP platform tools (join_tabular_to_geojson, verify_rendered_output, generate_typed_sdk, convert_html_to_custom_block, create_brand_kit, mint_signed_render_url, import_starter_pack)', async () => {
    const geoJoinMcp = await mcpClient.callTool({
      name: 'join_tabular_to_geojson',
      arguments: {
        rows: [
          { country: 'India', gdpGrowth: 6.8 },
          { country: 'Brazil', gdpGrowth: 2.9 },
        ],
        regionKey: 'country',
        valueKey: 'gdpGrowth',
      },
    });
    const geoJoinJson = parseMcpJson<{ matchedCount: number }>(geoJoinMcp);
    expect(geoJoinJson.matchedCount).toBe(2);

    const htmlConvertMcp = await mcpClient.callTool({
      name: 'convert_html_to_custom_block',
      arguments: {
        name: 'MCP Alert Card',
        html: '<div class="alert">{{title}} — {{severity}}</div>',
        save: true,
      },
    });
    const converted = parseMcpJson<{ saved: boolean; customBlock: { blockType: string } }>(
      htmlConvertMcp
    );
    expect(converted.saved).toBe(true);

    const sdkMcp = await mcpClient.callTool({
      name: 'generate_typed_sdk',
      arguments: { language: 'typescript', customBlockTypes: [converted.customBlock.blockType] },
    });
    const sdkJson = parseMcpJson<{ code: string }>(sdkMcp);
    expect(sdkJson.code).toContain('McpAlertCard');

    const kitMcp = await mcpClient.callTool({
      name: 'create_brand_kit',
      arguments: {
        input: {
          name: 'MCP Agent Brand',
          visibility: 'private',
          brand: { accentColor: '#8b5cf6', name: 'MCP Media' },
        },
      },
    });
    const kitJson = parseMcpJson<{ id: string }>(kitMcp);
    expect(kitJson.id).toBeTruthy();

    const listKitsMcp = await mcpClient.callTool({ name: 'list_brand_kits', arguments: {} });
    expect(parseMcpJson<{ count: number }>(listKitsMcp).count).toBeGreaterThanOrEqual(1);

    const signMcp = await mcpClient.callTool({
      name: 'mint_signed_render_url',
      arguments: {
        request: {
          kind: 'template',
          targetId: 'social_og_card',
          format: 'png',
          data: { headline: 'MCP Signed Card', metricValue: '42 ms', metricLabel: 'Latency' },
        },
      },
    });
    expect(parseMcpJson<{ publicUrl: string }>(signMcp).publicUrl).toContain('/api/r/');

    const verifyMcp = await mcpClient.callTool({
      name: 'verify_rendered_output',
      arguments: {
        templateId: 'social_og_card',
        data: { headline: 'MCP Preflight Check', metricValue: '42 ms', metricLabel: 'Latency' },
      },
    });
    expect(parseMcpJson<{ ok: boolean }>(verifyMcp).ok).toBe(true);

    const packMcp = await mcpClient.callTool({
      name: 'import_starter_pack',
      arguments: { packId: 'saas_release_pack' },
    });
    expect(parseMcpJson<{ imported: boolean; importedTemplates: number }>(packMcp).imported).toBe(
      true
    );
  }, 60_000);
});
