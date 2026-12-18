import { computeStudioWebhookSignature } from '@ai-news/auth';
import {
  exportCustomBlock,
  exportTemplate,
  exportTemplateSlots,
  uploadExportedAsset,
} from '@ai-news/block-renderer';
import { buildCustomBlockSampleData } from '@ai-news/block-studio';
import {
  canMutateScopedRecord,
  type DatabaseService,
  type ResourceAccessScope,
} from '@ai-news/database';
import {
  CustomBlockDefinitionInputSchema,
  BlockTemplateInputSchema,
  StudioBatchRenderRequestSchema,
  StudioDataSourceInputSchema,
  StudioDataSourceUpdateSchema,
  StudioStarterPackSchema,
  mergeBrandWithKit,
  type BlockTemplate,
  type BlockTemplateSlot,
  type CustomBlockDefinition,
  type StudioBatchRenderItem,
  type StudioBatchRenderItemResult,
  type StudioBatchRenderRequest,
  type StudioBrandKit,
  type StudioDataSource,
  type StudioDataSourceInput,
  type StudioDataSourceUpdate,
  type StudioRenderJob,
  type StudioStarterPack,
  type TemplateExportFormat,
} from '@ai-news/schemas';
import { ForbiddenError, NotFoundError, ValidationError, generateId } from '@ai-news/shared';
import { BlockTemplateService } from './block-template.service';
import { CustomBlockService } from './custom-block.service';
import { StudioBrandKitService, type StudioAccessContext } from './studio-platform.service';

function toScope(ctx?: StudioAccessContext): ResourceAccessScope | undefined {
  if (!ctx) return undefined;
  return {
    organizationId: ctx.organizationId,
    userId: ctx.userId ?? ctx.authorId,
    isAdmin: ctx.isAdmin,
  };
}

export function assertSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ValidationError(`Invalid URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError(`Disallowed URL protocol "${parsed.protocol}" (only http/https).`);
  }
  if (process.env.STUDIO_ALLOW_PRIVATE_URLS !== 'true') {
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      throw new ValidationError(`Blocked private or internal host "${host}".`);
    }
  }
  return parsed;
}

function getDotPath(obj: unknown, dotPath: string): unknown {
  let cur: unknown = obj;
  for (const seg of dotPath.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

/**
 * Executes async batch multi-format render jobs with idempotency keys,
 * status polling, and SSRF-safe HMAC-SHA256 signed webhook notifications.
 */
export class StudioRenderJobService {
  private readonly templates: BlockTemplateService;
  private readonly customBlocks: CustomBlockService;
  private readonly brandKits: StudioBrandKitService;

  constructor(private readonly db: DatabaseService) {
    this.templates = new BlockTemplateService(db);
    this.customBlocks = new CustomBlockService(db);
    this.brandKits = new StudioBrandKitService(db);
  }

  async list(ctx: StudioAccessContext): Promise<StudioRenderJob[]> {
    return this.db.studioRenderJobs.list(toScope(ctx));
  }

  async get(id: string, ctx: StudioAccessContext): Promise<StudioRenderJob | null> {
    return this.db.studioRenderJobs.findById(id, toScope(ctx));
  }

  async submitBatch(
    request: StudioBatchRenderRequest,
    ctx: StudioAccessContext,
    options: { runInline?: boolean } = {}
  ): Promise<StudioRenderJob> {
    const parsed = StudioBatchRenderRequestSchema.safeParse(request);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid batch render request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    if (parsed.data.webhookUrl) {
      assertSafeExternalUrl(parsed.data.webhookUrl);
    }

    const ownerId = ctx.userId ?? ctx.authorId ?? 'usr_anonymous';
    if (parsed.data.idempotencyKey) {
      const existing = await this.db.studioRenderJobs.findByIdempotencyKey(
        ownerId,
        parsed.data.idempotencyKey
      );
      if (existing) return existing;
    }

    const now = new Date().toISOString();
    const job: StudioRenderJob = await this.db.studioRenderJobs.create({
      id: generateId('rjob'),
      idempotencyKey: parsed.data.idempotencyKey,
      organizationId: ctx.organizationId || 'org_default',
      createdBy: ownerId,
      status: 'queued',
      items: parsed.data.items,
      results: [],
      webhookUrl: parsed.data.webhookUrl,
      webhookSecret: parsed.data.webhookSecret,
      totalCount: parsed.data.items.length,
      completedCount: 0,
      failedCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (options.runInline) {
      return this.processJob(job.id, ctx);
    }

    setImmediate(() => {
      void this.processJob(job.id, ctx);
    });
    return job;
  }

  async processJob(jobId: string, ctx: StudioAccessContext): Promise<StudioRenderJob> {
    const job = await this.db.studioRenderJobs.findById(jobId);
    if (!job) {
      throw new NotFoundError('StudioRenderJob', jobId);
    }

    await this.db.studioRenderJobs.update({
      ...job,
      status: 'processing',
      updatedAt: new Date().toISOString(),
    });

    const userCustomBlocks = await this.customBlocks.list(undefined, ctx);
    const results: StudioBatchRenderItemResult[] = [];
    let completedCount = 0;
    let failedCount = 0;

    const executeItem = async (
      item: StudioBatchRenderItem,
      index: number
    ): Promise<StudioBatchRenderItemResult> => {
      const itemId = item.itemId || `item_${index + 1}`;
      try {
        const brandKit = item.brandId ? await this.brandKits.get(item.brandId, ctx) : null;
        const effectiveLocale = item.locale ?? brandKit?.locale?.locale;
        const format = item.format as TemplateExportFormat;
        let asset;

        if (item.kind === 'custom_block') {
          if (!item.targetId)
            throw new ValidationError('targetId is required for custom_block item.');
          const def = await this.customBlocks.get(item.targetId, ctx, item.version);
          if (!def) throw new NotFoundError('CustomBlock', item.targetId);
          const merged = { ...buildCustomBlockSampleData(def), ...item.data };
          asset = await exportCustomBlock(
            def,
            merged,
            {
              ...(item.width ? { width: item.width } : {}),
              ...(item.height !== undefined ? { height: item.height } : {}),
              ...(item.theme ? { theme: item.theme } : {}),
              ...(item.deviceScaleFactor ? { deviceScaleFactor: item.deviceScaleFactor } : {}),
            },
            {
              format,
              theme: item.theme,
              width: item.width,
              height: item.height,
              deviceScaleFactor: item.deviceScaleFactor,
              brand: mergeBrandWithKit(undefined, brandKit),
              locale: effectiveLocale,
              version: item.version ?? def.version,
            }
          );
        } else if (item.kind === 'blocks') {
          if (!item.blocks || item.blocks.length === 0) {
            throw new ValidationError('blocks array is required for blocks item.');
          }
          asset = await exportTemplateSlots(
            item.blocks as unknown as BlockTemplateSlot[],
            item.data,
            {
              ...(item.width ? { width: item.width } : {}),
              ...(item.height !== undefined ? { height: item.height } : {}),
              ...(item.theme ? { theme: item.theme } : {}),
              ...(item.deviceScaleFactor ? { deviceScaleFactor: item.deviceScaleFactor } : {}),
              ...(brandKit?.brand ? { brand: brandKit.brand } : {}),
            },
            {
              format,
              locale: effectiveLocale,
              customBlocks: userCustomBlocks,
            }
          );
        } else {
          if (!item.targetId) throw new ValidationError('targetId is required for template item.');
          const tpl = await this.templates.get(item.targetId, ctx, item.version);
          if (!tpl) throw new NotFoundError('BlockTemplate', item.targetId);
          asset = await exportTemplate(tpl, item.data, {
            format,
            version: item.version ?? tpl.version,
            theme: item.theme,
            width: item.width,
            height: item.height,
            deviceScaleFactor: item.deviceScaleFactor,
            brand: mergeBrandWithKit(tpl.canvas.brand, brandKit),
            locale: effectiveLocale,
            customBlocks: userCustomBlocks,
          });
        }

        if (item.delivery === 'upload') {
          const uploaded = await uploadExportedAsset(asset, {
            organizationId: job.organizationId,
            filenamePrefix: item.filename || itemId,
          });
          return {
            itemId,
            status: 'completed',
            format: asset.format,
            mimeType: uploaded.mimeType,
            width: uploaded.width,
            height: uploaded.height,
            url: uploaded.url,
            key: uploaded.key,
            durationMs: asset.durationMs,
          };
        }

        return {
          itemId,
          status: 'completed',
          format: asset.format,
          mimeType: asset.mimeType,
          width: asset.width,
          height: asset.height,
          bufferBase64: asset.buffer.toString('base64'),
          durationMs: asset.durationMs,
        };
      } catch (err) {
        return {
          itemId,
          status: 'failed',
          format: item.format,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    };

    for (let i = 0; i < job.items.length; i += 2) {
      const pair = job.items.slice(i, i + 2);
      const settled = await Promise.all(pair.map((item, j) => executeItem(item, i + j)));
      for (const res of settled) {
        results.push(res);
        if (res.status === 'completed') completedCount += 1;
        else failedCount += 1;
      }
    }

    const finalStatus: StudioRenderJob['status'] =
      failedCount === 0 ? 'completed' : completedCount === 0 ? 'failed' : 'partial';

    let webhookDeliveredAt: string | undefined;
    if (job.webhookUrl) {
      try {
        const body = JSON.stringify({
          event: 'studio.render_job.completed',
          jobId: job.id,
          status: finalStatus,
          totalCount: job.totalCount,
          completedCount,
          failedCount,
          results,
        });
        const sig = computeStudioWebhookSignature(body, job.webhookSecret || 'gp-webhook');
        const resp = await fetch(job.webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-GlobalPulse-Signature': sig,
            'X-GlobalPulse-Event': 'studio.render_job.completed',
          },
          body,
        });
        if (resp.ok) {
          webhookDeliveredAt = new Date().toISOString();
        }
      } catch {
        // Webhook failure is non-fatal to job result storage
      }
    }

    return this.db.studioRenderJobs.update({
      ...job,
      status: finalStatus,
      results,
      completedCount,
      failedCount,
      webhookDeliveredAt,
      updatedAt: new Date().toISOString(),
    });
  }
}

/**
 * Manages live external HTTP JSON/CSV/GeoJSON connectors with strict SSRF protection,
 * dot-path field mapping, and TTL caching for automated reports & schedules.
 */
export class StudioDataSourceService {
  constructor(private readonly db: DatabaseService) {}

  async list(ctx?: StudioAccessContext): Promise<StudioDataSource[]> {
    return this.db.studioDataSources.list(toScope(ctx));
  }

  async get(id: string, ctx?: StudioAccessContext): Promise<StudioDataSource | null> {
    return this.db.studioDataSources.findById(id, toScope(ctx));
  }

  async create(input: StudioDataSourceInput, ctx?: StudioAccessContext): Promise<StudioDataSource> {
    const parsed = StudioDataSourceInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid data source: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    assertSafeExternalUrl(parsed.data.url);
    if (parsed.data.webhookUrl) {
      assertSafeExternalUrl(parsed.data.webhookUrl);
    }

    const now = new Date().toISOString();
    return this.db.studioDataSources.create({
      id: parsed.data.id ?? generateId('dsrc'),
      name: parsed.data.name,
      description: parsed.data.description,
      visibility: parsed.data.visibility,
      organizationId: ctx?.organizationId,
      createdBy: ctx?.userId ?? ctx?.authorId ?? 'usr_anonymous',
      sourceType: parsed.data.sourceType,
      url: parsed.data.url,
      headers: parsed.data.headers,
      mapping: parsed.data.mapping,
      ttlSeconds: parsed.data.ttlSeconds,
      scheduleCron: parsed.data.scheduleCron,
      targetTemplateId: parsed.data.targetTemplateId,
      targetFormat: parsed.data.targetFormat,
      webhookUrl: parsed.data.webhookUrl,
      createdAt: now,
      updatedAt: now,
    });
  }

  async update(
    id: string,
    update: StudioDataSourceUpdate,
    ctx?: StudioAccessContext
  ): Promise<StudioDataSource | null> {
    const parsed = StudioDataSourceUpdateSchema.safeParse(update);
    if (!parsed.success) {
      throw new ValidationError('Invalid data source update.', parsed.error.issues);
    }
    if (parsed.data.url) assertSafeExternalUrl(parsed.data.url);
    if (parsed.data.webhookUrl) assertSafeExternalUrl(parsed.data.webhookUrl);

    const scope = toScope(ctx);
    const existing = await this.db.studioDataSources.findById(id, scope);
    if (!existing) return null;
    if (!canMutateScopedRecord({ ...existing, shared: existing.visibility === 'public' }, scope)) {
      throw new ForbiddenError('You do not have permission to update this data source.');
    }

    return this.db.studioDataSources.update({
      ...existing,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    });
  }

  async delete(id: string, ctx?: StudioAccessContext): Promise<boolean> {
    const scope = toScope(ctx);
    const existing = await this.db.studioDataSources.findById(id, scope);
    if (!existing) return false;
    if (!canMutateScopedRecord({ ...existing, shared: existing.visibility === 'public' }, scope)) {
      throw new ForbiddenError('You do not have permission to delete this data source.');
    }
    return this.db.studioDataSources.delete(existing.id, scope);
  }

  async fetchAndMap(
    id: string,
    ctx?: StudioAccessContext,
    options: { forceRefresh?: boolean } = {}
  ): Promise<{ source: StudioDataSource; data: Record<string, unknown>; cached: boolean }> {
    const source = await this.db.studioDataSources.findById(id, toScope(ctx));
    if (!source) throw new NotFoundError('StudioDataSource', id);

    if (
      !options.forceRefresh &&
      source.lastData &&
      source.lastFetchedAt &&
      Date.now() - Date.parse(source.lastFetchedAt) < source.ttlSeconds * 1000
    ) {
      return { source, data: source.lastData, cached: true };
    }

    assertSafeExternalUrl(source.url);
    const resp = await fetch(source.url, {
      headers: source.headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      const msg = `Remote source responded with HTTP ${resp.status}`;
      await this.db.studioDataSources.update({
        ...source,
        lastError: msg,
        updatedAt: new Date().toISOString(),
      });
      throw new ValidationError(msg);
    }

    const text = await resp.text();
    if (text.length > 2 * 1024 * 1024) {
      throw new ValidationError('Remote payload exceeds 2 MB safety limit.');
    }

    let rawPayload: unknown;
    if (source.sourceType === 'csv_url') {
      rawPayload = {
        rows: text
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => line.split(',').map((v) => v.trim())),
      };
    } else {
      rawPayload = JSON.parse(text) as unknown;
    }

    const mapped: Record<string, unknown> = {};
    if (Object.keys(source.mapping).length > 0) {
      for (const [targetKey, sourcePath] of Object.entries(source.mapping)) {
        mapped[targetKey] = getDotPath(rawPayload, sourcePath);
      }
    } else if (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) {
      Object.assign(mapped, rawPayload as Record<string, unknown>);
    } else {
      mapped.items = rawPayload;
    }

    const now = new Date().toISOString();
    const updated = await this.db.studioDataSources.update({
      ...source,
      lastFetchedAt: now,
      lastData: mapped,
      lastError: undefined,
      updatedAt: now,
    });

    return { source: updated, data: mapped, cached: false };
  }
}

export const BUILTIN_STARTER_PACKS: StudioStarterPack[] = [
  {
    packVersion: '1.0',
    id: 'saas_release_pack',
    name: 'SaaS Metrics & Release Kit',
    description:
      'User-scoped KPI tile custom block, changelog brief template, and product brand kit.',
    category: 'product',
    brandKits: [
      {
        slug: 'saas-product-brand',
        name: 'SaaS Release Theme',
        description: 'Clean dark sapphire design tokens for release graphics',
        visibility: 'private',
        brand: {
          name: 'Product Ops',
          accentColor: '#38bdf8',
          primaryColor: '#0f172a',
          headerText: 'RELEASE NOTES',
          footerText: 'Generated automatically from release pipeline',
        },
      },
    ],
    customBlocks: [
      {
        blockType: 'pack_release_stat',
        name: 'Release Latency Stat',
        description: 'Compact release benchmark readout card.',
        category: 'data',
        visibility: 'private',
        fields: [
          { key: 'title', label: 'Title', type: 'string', required: true, example: 'Edge P95' },
          { key: 'value', label: 'Value', type: 'string', required: false, example: '42 ms' },
        ],
        defaultData: { value: '42 ms' },
        renderSpec: {
          mode: 'html_template',
          htmlTemplate: '<div class="rel"><span>{{title}}</span><strong>{{value}}</strong></div>',
          css: '.rel{padding:16px;border-radius:10px;border:1px solid rgba(56,189,248,0.35);background:#0f172a;color:#f8fafc;display:flex;justify-content:space-between;align-items:center;}',
        },
      },
    ],
    templates: [
      {
        name: 'Release Highlight Card',
        category: 'social',
        visibility: 'private',
        canvas: {
          preset: 'og_image',
          width: 1200,
          height: 630,
          padding: 36,
          gap: 20,
          theme: 'dark',
          layout: 'stack',
          columns: 1,
          deviceScaleFactor: 2,
        },
        variables: [
          {
            key: 'headline',
            label: 'Headline',
            type: 'string',
            required: true,
            example: 'v4.5 Shipped',
          },
        ],
        blocks: [
          {
            id: 'h1',
            blockType: 'heading',
            sortOrder: 0,
            payload: { data: { level: 1, style: 'plain', text: '{{headline}}' } },
          },
          {
            id: 'stat',
            blockType: 'pack_release_stat',
            sortOrder: 1,
            payload: { data: { title: '{{headline}}', value: '99.99%' } },
          },
        ],
      },
    ],
  },
];

/**
 * Exports or imports portable Starter Packs bundling Brand Kits, Custom Blocks,
 * and Templates into the calling user's strictly isolated workspace.
 */
export class StudioPackService {
  private readonly brandKits: StudioBrandKitService;
  private readonly customBlocks: CustomBlockService;
  private readonly templates: BlockTemplateService;

  constructor(db: DatabaseService) {
    this.brandKits = new StudioBrandKitService(db);
    this.customBlocks = new CustomBlockService(db);
    this.templates = new BlockTemplateService(db);
  }

  listBuiltinPacks(): StudioStarterPack[] {
    return structuredClone(BUILTIN_STARTER_PACKS);
  }

  async exportUserWorkspacePack(
    ctx: StudioAccessContext,
    name = 'Exported Studio Pack'
  ): Promise<StudioStarterPack> {
    const [kits, blocks, tpls] = await Promise.all([
      this.brandKits.list(ctx),
      this.customBlocks.list(undefined, ctx),
      this.templates.list(undefined, ctx),
    ]);
    return {
      packVersion: '1.0',
      id: generateId('pack'),
      name,
      description:
        'Portable workspace export containing user Brand Kits, Custom Blocks, and Templates.',
      category: 'custom',
      brandKits: kits.map((k: StudioBrandKit) => ({
        slug: k.slug,
        name: k.name,
        description: k.description,
        visibility: 'private',
        brand: k.brand,
        locale: k.locale,
      })),
      customBlocks: blocks.map((cb: CustomBlockDefinition) => ({
        blockType: cb.blockType,
        name: cb.name,
        description: cb.description,
        category: cb.category,
        visibility: 'private',
        fields: cb.fields,
        defaultData: cb.defaultData,
        renderSpec: cb.renderSpec,
      })),
      templates: tpls
        .filter((t: BlockTemplate) => !t.builtIn)
        .map((t: BlockTemplate) => ({
          name: t.name,
          description: t.description,
          category: t.category,
          visibility: 'private',
          canvas: t.canvas,
          variables: t.variables,
          blocks: t.blocks,
        })),
    };
  }

  async importPack(
    packInput: unknown,
    ctx: StudioAccessContext
  ): Promise<{
    importedBrandKits: number;
    importedCustomBlocks: number;
    importedTemplates: number;
  }> {
    const parsed = StudioStarterPackSchema.safeParse(packInput);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid starter pack: ${parsed.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        parsed.error.issues
      );
    }

    let importedBrandKits = 0;
    let importedCustomBlocks = 0;
    let importedTemplates = 0;

    for (const bk of parsed.data.brandKits) {
      try {
        await this.brandKits.create({ ...bk, visibility: 'private' }, ctx);
        importedBrandKits += 1;
      } catch {
        // Ignore duplicate slugs safely
      }
    }

    for (const rawCb of parsed.data.customBlocks) {
      const validCb = CustomBlockDefinitionInputSchema.safeParse({
        ...rawCb,
        visibility: 'private',
      });
      if (!validCb.success) continue;
      try {
        await this.customBlocks.create(validCb.data, ctx);
        importedCustomBlocks += 1;
      } catch {
        // Already exists for this user
      }
    }

    for (const rawTpl of parsed.data.templates) {
      const validTpl = BlockTemplateInputSchema.safeParse({
        ...rawTpl,
        visibility: 'private',
        shared: false,
      });
      if (!validTpl.success) continue;
      try {
        await this.templates.create(validTpl.data, ctx);
        importedTemplates += 1;
      } catch {
        // Ignore conflict
      }
    }

    return { importedBrandKits, importedCustomBlocks, importedTemplates };
  }
}
