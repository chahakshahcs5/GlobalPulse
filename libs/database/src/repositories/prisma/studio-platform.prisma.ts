import type {
  ExtendedBrandTokens,
  ResourceVisibility,
  StudioBatchRenderItem,
  StudioBatchRenderItemResult,
  StudioDataSource,
  StudioLocaleConfig,
  StudioRenderJob,
  StudioVersionResourceType,
  StudioVersionSnapshot,
} from '@ai-news/schemas';
import { prismaVisibilityWhere, type ResourceAccessScope } from '../../interfaces/resource-scope';
import type {
  IStudioApiKeyRepository,
  IStudioBrandKitRepository,
  IStudioDataSourceRepository,
  IStudioRenderJobRepository,
  IStudioVersionRepository,
  StudioApiKeyRecord,
  StudioBrandKitRecord,
} from '../../interfaces/studio-platform.repository';

interface GenericPrismaDelegate {
  findMany: (args?: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>;
  findFirst: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  update: (args: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }) => Promise<Record<string, unknown>>;
  upsert?: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  delete: (args: { where: Record<string, unknown> }) => Promise<Record<string, unknown>>;
}

function asIso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : String(v ?? new Date().toISOString());
}

function asVis(v: unknown): ResourceVisibility {
  return v === 'public' || v === 'organization' || v === 'private' ? v : 'private';
}

export class PrismaStudioBrandKitRepository implements IStudioBrandKitRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get client(): GenericPrismaDelegate | undefined {
    return this.prismaGetter()?.studioBrandKit as GenericPrismaDelegate | undefined;
  }

  private map(row: Record<string, unknown>): StudioBrandKitRecord {
    return {
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      description: String(row.description ?? ''),
      visibility: asVis(row.visibility),
      organizationId: row.organizationId ? String(row.organizationId) : undefined,
      createdBy: String(row.createdBy),
      brand: (row.brand as ExtendedBrandTokens) ?? {},
      locale: row.locale ? (row.locale as StudioLocaleConfig) : undefined,
      createdAt: asIso(row.createdAt),
      updatedAt: asIso(row.updatedAt),
    };
  }

  async list(scope?: string | ResourceAccessScope): Promise<StudioBrandKitRecord[]> {
    const c = this.client;
    if (!c) return [];
    const rows = await c.findMany({
      where: prismaVisibilityWhere(scope),
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.map(r));
  }

  async findByIdOrSlug(
    idOrSlug: string,
    scope?: string | ResourceAccessScope
  ): Promise<StudioBrandKitRecord | null> {
    const c = this.client;
    if (!c) return null;
    const vis = prismaVisibilityWhere(scope);
    const userId = typeof scope === 'object' ? scope.userId : undefined;
    const rows = await c.findMany({
      where: {
        AND: [{ OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, vis],
      },
    });
    if (rows.length === 0) return null;
    const own = userId ? rows.find((r) => String(r.createdBy) === userId) : undefined;
    return this.map(own ?? rows[0]);
  }

  async create(kit: StudioBrandKitRecord): Promise<StudioBrandKitRecord> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioBrandKit');
    const row = await c.create({
      data: {
        id: kit.id,
        slug: kit.slug,
        name: kit.name,
        description: kit.description,
        visibility: kit.visibility,
        organizationId: kit.organizationId ?? null,
        createdBy: kit.createdBy,
        brand: kit.brand,
        locale: kit.locale ?? null,
      },
    });
    return this.map(row);
  }

  async update(kit: StudioBrandKitRecord): Promise<StudioBrandKitRecord> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioBrandKit');
    const row = await c.update({
      where: { id: kit.id },
      data: {
        name: kit.name,
        description: kit.description,
        visibility: kit.visibility,
        brand: kit.brand,
        locale: kit.locale ?? null,
      },
    });
    return this.map(row);
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const found = await this.findByIdOrSlug(id, scope);
    if (!found) return false;
    const c = this.client;
    if (!c) return false;
    await c.delete({ where: { id: found.id } });
    return true;
  }
}

export class PrismaStudioApiKeyRepository implements IStudioApiKeyRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get client(): GenericPrismaDelegate | undefined {
    return this.prismaGetter()?.studioApiKey as GenericPrismaDelegate | undefined;
  }

  private map(row: Record<string, unknown>): StudioApiKeyRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      keyPrefix: String(row.keyPrefix),
      keyHash: String(row.keyHash),
      role: (row.role as StudioApiKeyRecord['role']) ?? 'editor',
      organizationId: String(row.organizationId),
      createdBy: String(row.createdBy),
      scopes: Array.isArray(row.scopes) ? (row.scopes as string[]) : [],
      allowedTemplates: Array.isArray(row.allowedTemplates)
        ? (row.allowedTemplates as string[])
        : [],
      rateLimitPerMin: Number(row.rateLimitPerMin ?? 120),
      lastUsedAt: row.lastUsedAt ? asIso(row.lastUsedAt) : undefined,
      expiresAt: row.expiresAt ? asIso(row.expiresAt) : undefined,
      revokedAt: row.revokedAt ? asIso(row.revokedAt) : undefined,
      createdAt: asIso(row.createdAt),
      updatedAt: asIso(row.updatedAt),
    };
  }

  async list(scope?: ResourceAccessScope): Promise<StudioApiKeyRecord[]> {
    const c = this.client;
    if (!c) return [];
    const where: Record<string, unknown> = {};
    if (scope?.organizationId) where.organizationId = scope.organizationId;
    if (scope?.userId && !scope.isAdmin) where.createdBy = scope.userId;
    const rows = await c.findMany({ where, orderBy: { createdAt: 'desc' } });
    return rows.map((r) => this.map(r));
  }

  async findById(id: string, scope?: ResourceAccessScope): Promise<StudioApiKeyRecord | null> {
    const c = this.client;
    if (!c) return null;
    const where: Record<string, unknown> = { id };
    if (scope?.organizationId) where.organizationId = scope.organizationId;
    if (scope?.userId && !scope.isAdmin) where.createdBy = scope.userId;
    const row = await c.findFirst({ where });
    return row ? this.map(row) : null;
  }

  async findByPrefix(keyPrefix: string): Promise<StudioApiKeyRecord | null> {
    const c = this.client;
    if (!c) return null;
    const row = await c.findUnique({ where: { keyPrefix } });
    return row ? this.map(row) : null;
  }

  async create(record: StudioApiKeyRecord): Promise<StudioApiKeyRecord> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioApiKey');
    const row = await c.create({
      data: {
        id: record.id,
        name: record.name,
        keyPrefix: record.keyPrefix,
        keyHash: record.keyHash,
        role: record.role,
        organizationId: record.organizationId,
        createdBy: record.createdBy,
        scopes: record.scopes,
        allowedTemplates: record.allowedTemplates,
        rateLimitPerMin: record.rateLimitPerMin,
        expiresAt: record.expiresAt ? new Date(record.expiresAt) : null,
      },
    });
    return this.map(row);
  }

  async markUsed(id: string, at: string): Promise<void> {
    const c = this.client;
    if (!c) return;
    await c.update({ where: { id }, data: { lastUsedAt: new Date(at) } });
  }

  async revoke(id: string, revokedAt: string): Promise<StudioApiKeyRecord | null> {
    const c = this.client;
    if (!c) return null;
    const row = await c.update({ where: { id }, data: { revokedAt: new Date(revokedAt) } });
    return this.map(row);
  }
}

export class PrismaStudioVersionRepository implements IStudioVersionRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get client(): GenericPrismaDelegate | undefined {
    return this.prismaGetter()?.studioVersionSnapshot as GenericPrismaDelegate | undefined;
  }

  private map(row: Record<string, unknown>): StudioVersionSnapshot {
    return {
      id: String(row.id),
      resourceType: row.resourceType as StudioVersionResourceType,
      resourceId: String(row.resourceId),
      version: Number(row.version),
      snapshot: (row.snapshot as Record<string, unknown>) ?? {},
      createdBy: String(row.createdBy),
      changelog: row.changelog ? String(row.changelog) : undefined,
      createdAt: asIso(row.createdAt),
    };
  }

  async list(
    resourceType: StudioVersionResourceType,
    resourceId: string
  ): Promise<StudioVersionSnapshot[]> {
    const c = this.client;
    if (!c) return [];
    const rows = await c.findMany({
      where: { resourceType, resourceId },
      orderBy: { version: 'asc' },
    });
    return rows.map((r) => this.map(r));
  }

  async getVersion(
    resourceType: StudioVersionResourceType,
    resourceId: string,
    version: number
  ): Promise<StudioVersionSnapshot | null> {
    const c = this.client;
    if (!c) return null;
    const row = await c.findFirst({ where: { resourceType, resourceId, version } });
    return row ? this.map(row) : null;
  }

  async saveSnapshot(entry: StudioVersionSnapshot): Promise<StudioVersionSnapshot> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioVersionSnapshot');
    const row = c.upsert
      ? await c.upsert({
          where: {
            resourceType_resourceId_version: {
              resourceType: entry.resourceType,
              resourceId: entry.resourceId,
              version: entry.version,
            },
          },
          update: { snapshot: entry.snapshot, changelog: entry.changelog ?? null },
          create: {
            id: entry.id,
            resourceType: entry.resourceType,
            resourceId: entry.resourceId,
            version: entry.version,
            snapshot: entry.snapshot,
            createdBy: entry.createdBy,
            changelog: entry.changelog ?? null,
          },
        })
      : await c.create({
          data: {
            id: entry.id,
            resourceType: entry.resourceType,
            resourceId: entry.resourceId,
            version: entry.version,
            snapshot: entry.snapshot,
            createdBy: entry.createdBy,
            changelog: entry.changelog ?? null,
          },
        });
    return this.map(row);
  }
}

export class PrismaStudioRenderJobRepository implements IStudioRenderJobRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get client(): GenericPrismaDelegate | undefined {
    return this.prismaGetter()?.studioRenderJob as GenericPrismaDelegate | undefined;
  }

  private map(row: Record<string, unknown>): StudioRenderJob {
    return {
      id: String(row.id),
      idempotencyKey: row.idempotencyKey ? String(row.idempotencyKey) : undefined,
      organizationId: String(row.organizationId),
      createdBy: String(row.createdBy),
      status: (row.status as StudioRenderJob['status']) ?? 'queued',
      items: Array.isArray(row.items) ? (row.items as StudioBatchRenderItem[]) : [],
      results: Array.isArray(row.results) ? (row.results as StudioBatchRenderItemResult[]) : [],
      webhookUrl: row.webhookUrl ? String(row.webhookUrl) : undefined,
      webhookSecret: row.webhookSecret ? String(row.webhookSecret) : undefined,
      webhookDeliveredAt: row.webhookDeliveredAt ? asIso(row.webhookDeliveredAt) : undefined,
      totalCount: Number(row.totalCount ?? 0),
      completedCount: Number(row.completedCount ?? 0),
      failedCount: Number(row.failedCount ?? 0),
      error: row.error ? String(row.error) : undefined,
      createdAt: asIso(row.createdAt),
      updatedAt: asIso(row.updatedAt),
    };
  }

  async list(scope?: ResourceAccessScope): Promise<StudioRenderJob[]> {
    const c = this.client;
    if (!c) return [];
    const where: Record<string, unknown> = {};
    if (scope?.organizationId) where.organizationId = scope.organizationId;
    if (scope?.userId && !scope.isAdmin) where.createdBy = scope.userId;
    const rows = await c.findMany({ where, orderBy: { createdAt: 'desc' } });
    return rows.map((r) => this.map(r));
  }

  async findById(id: string, scope?: ResourceAccessScope): Promise<StudioRenderJob | null> {
    const c = this.client;
    if (!c) return null;
    const where: Record<string, unknown> = { id };
    if (scope?.organizationId) where.organizationId = scope.organizationId;
    if (scope?.userId && !scope.isAdmin) where.createdBy = scope.userId;
    const row = await c.findFirst({ where });
    return row ? this.map(row) : null;
  }

  async findByIdempotencyKey(
    createdBy: string,
    idempotencyKey: string
  ): Promise<StudioRenderJob | null> {
    const c = this.client;
    if (!c) return null;
    const row = await c.findFirst({ where: { createdBy, idempotencyKey } });
    return row ? this.map(row) : null;
  }

  async create(job: StudioRenderJob): Promise<StudioRenderJob> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioRenderJob');
    const row = await c.create({
      data: {
        id: job.id,
        idempotencyKey: job.idempotencyKey ?? null,
        organizationId: job.organizationId,
        createdBy: job.createdBy,
        status: job.status,
        items: job.items,
        results: job.results,
        webhookUrl: job.webhookUrl ?? null,
        webhookSecret: job.webhookSecret ?? null,
        totalCount: job.totalCount,
        completedCount: job.completedCount,
        failedCount: job.failedCount,
      },
    });
    return this.map(row);
  }

  async update(job: StudioRenderJob): Promise<StudioRenderJob> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioRenderJob');
    const row = await c.update({
      where: { id: job.id },
      data: {
        status: job.status,
        results: job.results,
        webhookDeliveredAt: job.webhookDeliveredAt ? new Date(job.webhookDeliveredAt) : null,
        completedCount: job.completedCount,
        failedCount: job.failedCount,
        error: job.error ?? null,
      },
    });
    return this.map(row);
  }
}

export class PrismaStudioDataSourceRepository implements IStudioDataSourceRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get client(): GenericPrismaDelegate | undefined {
    return this.prismaGetter()?.studioDataSource as GenericPrismaDelegate | undefined;
  }

  private map(row: Record<string, unknown>): StudioDataSource {
    return {
      id: String(row.id),
      name: String(row.name),
      description: String(row.description ?? ''),
      visibility: asVis(row.visibility),
      organizationId: row.organizationId ? String(row.organizationId) : undefined,
      createdBy: String(row.createdBy),
      sourceType: (row.sourceType as StudioDataSource['sourceType']) ?? 'json_url',
      url: String(row.url),
      headers: (row.headers as Record<string, string>) ?? {},
      mapping: (row.mapping as Record<string, string>) ?? {},
      ttlSeconds: Number(row.ttlSeconds ?? 300),
      scheduleCron: row.scheduleCron ? String(row.scheduleCron) : undefined,
      targetTemplateId: row.targetTemplateId ? String(row.targetTemplateId) : undefined,
      targetFormat: row.targetFormat ? String(row.targetFormat) : undefined,
      webhookUrl: row.webhookUrl ? String(row.webhookUrl) : undefined,
      lastFetchedAt: row.lastFetchedAt ? asIso(row.lastFetchedAt) : undefined,
      lastData:
        row.lastData && typeof row.lastData === 'object'
          ? (row.lastData as Record<string, unknown>)
          : undefined,
      lastError: row.lastError ? String(row.lastError) : undefined,
      createdAt: asIso(row.createdAt),
      updatedAt: asIso(row.updatedAt),
    };
  }

  async list(scope?: string | ResourceAccessScope): Promise<StudioDataSource[]> {
    const c = this.client;
    if (!c) return [];
    const rows = await c.findMany({
      where: prismaVisibilityWhere(scope),
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.map(r));
  }

  async findById(
    id: string,
    scope?: string | ResourceAccessScope
  ): Promise<StudioDataSource | null> {
    const c = this.client;
    if (!c) return null;
    const row = await c.findFirst({ where: { AND: [{ id }, prismaVisibilityWhere(scope)] } });
    return row ? this.map(row) : null;
  }

  async create(source: StudioDataSource): Promise<StudioDataSource> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioDataSource');
    const row = await c.create({
      data: {
        id: source.id,
        name: source.name,
        description: source.description,
        visibility: source.visibility,
        organizationId: source.organizationId ?? null,
        createdBy: source.createdBy,
        sourceType: source.sourceType,
        url: source.url,
        headers: source.headers,
        mapping: source.mapping,
        ttlSeconds: source.ttlSeconds,
        scheduleCron: source.scheduleCron ?? null,
        targetTemplateId: source.targetTemplateId ?? null,
        targetFormat: source.targetFormat ?? null,
        webhookUrl: source.webhookUrl ?? null,
      },
    });
    return this.map(row);
  }

  async update(source: StudioDataSource): Promise<StudioDataSource> {
    const c = this.client;
    if (!c) throw new Error('Prisma client missing studioDataSource');
    const row = await c.update({
      where: { id: source.id },
      data: {
        name: source.name,
        description: source.description,
        visibility: source.visibility,
        sourceType: source.sourceType,
        url: source.url,
        headers: source.headers,
        mapping: source.mapping,
        ttlSeconds: source.ttlSeconds,
        scheduleCron: source.scheduleCron ?? null,
        targetTemplateId: source.targetTemplateId ?? null,
        targetFormat: source.targetFormat ?? null,
        webhookUrl: source.webhookUrl ?? null,
        lastFetchedAt: source.lastFetchedAt ? new Date(source.lastFetchedAt) : null,
        lastData: source.lastData ?? null,
        lastError: source.lastError ?? null,
      },
    });
    return this.map(row);
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const found = await this.findById(id, scope);
    if (!found) return false;
    const c = this.client;
    if (!c) return false;
    await c.delete({ where: { id: found.id } });
    return true;
  }
}
