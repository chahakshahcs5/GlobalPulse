import type { AuthenticatedPrincipal, NewsScope, UserRole } from '@ai-news/auth';
import {
  generateStudioApiKey,
  parseStudioApiKeyPrefix,
  verifyStudioApiKeyHash,
} from '@ai-news/auth';
import {
  canMutateScopedRecord,
  type DatabaseService,
  type ResourceAccessScope,
  type StudioBrandKitRecord,
} from '@ai-news/database';
import {
  StudioApiKeyInputSchema,
  StudioBrandKitInputSchema,
  StudioBrandKitUpdateSchema,
  diffVersionSnapshots,
  type BlockTemplate,
  type CustomBlockDefinition,
  type StudioApiKey,
  type StudioApiKeyCreated,
  type StudioApiKeyInput,
  type StudioBrandKit,
  type StudioBrandKitInput,
  type StudioBrandKitUpdate,
  type StudioVersionDiff,
  type StudioVersionResourceType,
  type StudioVersionSnapshot,
} from '@ai-news/schemas';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  generateId,
} from '@ai-news/shared';

export interface StudioAccessContext {
  organizationId?: string;
  userId?: string;
  authorId?: string;
  isAdmin?: boolean;
}

function toScope(ctx?: StudioAccessContext): ResourceAccessScope | undefined {
  if (!ctx) return undefined;
  return {
    organizationId: ctx.organizationId,
    userId: ctx.userId ?? ctx.authorId,
    isAdmin: ctx.isAdmin,
  };
}

function slugifyKitName(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return s.length >= 2 ? s : 'brand-kit';
}

/**
 * Manages reusable Brand Kits (fonts, palettes, logos, watermarks, locale/RTL defaults)
 * strictly scoped per user (`visibility: 'private'` default) or organization/public.
 */
export class StudioBrandKitService {
  constructor(private readonly db: DatabaseService) {}

  async list(ctx?: StudioAccessContext): Promise<StudioBrandKit[]> {
    const records = await this.db.studioBrandKits.list(toScope(ctx));
    return records.map((r) => this.toPublic(r));
  }

  async get(idOrSlug: string, ctx?: StudioAccessContext): Promise<StudioBrandKit | null> {
    const record = await this.db.studioBrandKits.findByIdOrSlug(idOrSlug, toScope(ctx));
    return record ? this.toPublic(record) : null;
  }

  async create(input: StudioBrandKitInput, ctx?: StudioAccessContext): Promise<StudioBrandKit> {
    const parsed = StudioBrandKitInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid brand kit: ${parsed.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        parsed.error.issues
      );
    }

    const ownerId = ctx?.userId ?? ctx?.authorId ?? 'usr_anonymous';
    const id = parsed.data.id ?? generateId('bkit');
    let slug = parsed.data.slug ?? slugifyKitName(parsed.data.name);

    const existingMine = await this.db.studioBrandKits.findByIdOrSlug(slug, {
      userId: ownerId,
      organizationId: ctx?.organizationId,
    });
    if (existingMine && existingMine.createdBy === ownerId) {
      slug = `${slug}-${id.slice(-5)}`;
    }

    const now = new Date().toISOString();
    const record: StudioBrandKitRecord = {
      id,
      slug,
      name: parsed.data.name,
      description: parsed.data.description,
      visibility: parsed.data.visibility,
      organizationId: ctx?.organizationId,
      createdBy: ownerId,
      brand: parsed.data.brand,
      locale: parsed.data.locale,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.db.studioBrandKits.create(record);
    return this.toPublic(created);
  }

  async update(
    idOrSlug: string,
    update: StudioBrandKitUpdate,
    ctx?: StudioAccessContext
  ): Promise<StudioBrandKit | null> {
    const parsed = StudioBrandKitUpdateSchema.safeParse(update);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid brand kit update: ${parsed.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        parsed.error.issues
      );
    }

    const scope = toScope(ctx);
    const existing = await this.db.studioBrandKits.findByIdOrSlug(idOrSlug, scope);
    if (!existing) return null;

    if (!canMutateScopedRecord({ ...existing, shared: existing.visibility === 'public' }, scope)) {
      throw new ForbiddenError('You do not have permission to update this brand kit.');
    }

    const updated = await this.db.studioBrandKits.update({
      ...existing,
      name: parsed.data.name ?? existing.name,
      description: parsed.data.description ?? existing.description,
      visibility: parsed.data.visibility ?? existing.visibility,
      brand: parsed.data.brand ? { ...existing.brand, ...parsed.data.brand } : existing.brand,
      locale: parsed.data.locale ?? existing.locale,
      updatedAt: new Date().toISOString(),
    });
    return this.toPublic(updated);
  }

  async delete(idOrSlug: string, ctx?: StudioAccessContext): Promise<boolean> {
    const scope = toScope(ctx);
    const existing = await this.db.studioBrandKits.findByIdOrSlug(idOrSlug, scope);
    if (!existing) return false;
    if (!canMutateScopedRecord({ ...existing, shared: existing.visibility === 'public' }, scope)) {
      throw new ForbiddenError('You do not have permission to delete this brand kit.');
    }
    return this.db.studioBrandKits.delete(existing.id, scope);
  }

  private toPublic(record: StudioBrandKitRecord): StudioBrandKit {
    return structuredClone(record);
  }
}

/**
 * Manages immutable version history & structural diffs for user templates and custom blocks.
 */
export class StudioVersionService {
  constructor(private readonly db: DatabaseService) {}

  async recordTemplateSnapshot(template: BlockTemplate, changelog?: string): Promise<void> {
    await this.db.studioVersions.saveSnapshot({
      id: generateId('ver'),
      resourceType: 'block_template',
      resourceId: template.id,
      version: template.version,
      snapshot: structuredClone(template) as unknown as Record<string, unknown>,
      createdBy: template.createdBy ?? 'usr_system',
      changelog,
      createdAt: new Date().toISOString(),
    });
  }

  async recordCustomBlockSnapshot(def: CustomBlockDefinition, changelog?: string): Promise<void> {
    await this.db.studioVersions.saveSnapshot({
      id: generateId('ver'),
      resourceType: 'custom_block',
      resourceId: def.id,
      version: def.version,
      snapshot: structuredClone(def) as unknown as Record<string, unknown>,
      createdBy: def.createdBy,
      changelog,
      createdAt: new Date().toISOString(),
    });
  }

  async listVersions(
    resourceType: StudioVersionResourceType,
    resourceId: string
  ): Promise<StudioVersionSnapshot[]> {
    return this.db.studioVersions.list(resourceType, resourceId);
  }

  async getVersion(
    resourceType: StudioVersionResourceType,
    resourceId: string,
    version: number
  ): Promise<StudioVersionSnapshot | null> {
    return this.db.studioVersions.getVersion(resourceType, resourceId, version);
  }

  async diffVersions(
    resourceType: StudioVersionResourceType,
    resourceId: string,
    fromVersion: number,
    toVersion: number
  ): Promise<StudioVersionDiff> {
    const [fromSnap, toSnap] = await Promise.all([
      this.db.studioVersions.getVersion(resourceType, resourceId, fromVersion),
      this.db.studioVersions.getVersion(resourceType, resourceId, toVersion),
    ]);
    if (!fromSnap) {
      throw new NotFoundError(`Version ${fromVersion} (${resourceType})`, resourceId);
    }
    if (!toSnap) {
      throw new NotFoundError(`Version ${toVersion} (${resourceType})`, resourceId);
    }

    return {
      resourceType,
      resourceId,
      fromVersion,
      toVersion,
      changes: diffVersionSnapshots(fromSnap.snapshot, toSnap.snapshot),
    };
  }
}

interface RateWindowBucket {
  count: number;
  resetAt: number;
}

const sharedApiKeyRateBuckets = new WeakMap<DatabaseService, Map<string, RateWindowBucket>>();

/**
 * Manages long-lived project/user API keys (`gp_studio_<prefix>.<secret>`) for external apps,
 * with per-key scope ceilings, template allow-lists, and per-minute rate limiting.
 */
export class StudioApiKeyService {
  private get rateBuckets(): Map<string, RateWindowBucket> {
    let map = sharedApiKeyRateBuckets.get(this.db);
    if (!map) {
      map = new Map();
      sharedApiKeyRateBuckets.set(this.db, map);
    }
    return map;
  }

  constructor(private readonly db: DatabaseService) {}

  async listKeys(ctx: StudioAccessContext): Promise<StudioApiKey[]> {
    const rows = await this.db.studioApiKeys.list(toScope(ctx));
    return rows.map(({ keyHash: _omit, ...pub }) => pub);
  }

  async createKey(
    input: StudioApiKeyInput,
    principal: AuthenticatedPrincipal
  ): Promise<StudioApiKeyCreated> {
    const parsed = StudioApiKeyInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid API key request: ${parsed.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        parsed.error.issues
      );
    }

    // Prevent privilege escalation: minted key cannot hold scopes the caller lacks (unless admin)
    const isAdmin = principal.role === 'admin' || principal.scopes.includes('news:admin');
    for (const reqScope of parsed.data.scopes) {
      if (!isAdmin && !principal.scopes.includes(reqScope as NewsScope)) {
        throw new ForbiddenError(`Cannot grant scope "${reqScope}" not held by caller.`);
      }
    }

    const generated = generateStudioApiKey();
    const existing = await this.db.studioApiKeys.findByPrefix(generated.keyPrefix);
    if (existing) {
      throw new ConflictError('Generated key prefix collided, please retry.');
    }

    const now = new Date().toISOString();
    const expiresAt = parsed.data.expiresInDays
      ? new Date(Date.now() + parsed.data.expiresInDays * 86400 * 1000).toISOString()
      : undefined;

    const record = await this.db.studioApiKeys.create({
      id: generateId('key'),
      name: parsed.data.name,
      keyPrefix: generated.keyPrefix,
      keyHash: generated.keyHash,
      role: principal.role,
      organizationId: principal.organizationId,
      createdBy: principal.id,
      scopes: parsed.data.scopes,
      allowedTemplates: parsed.data.allowedTemplates ?? [],
      rateLimitPerMin: parsed.data.rateLimitPerMin,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    const { keyHash: _omit, ...pub } = record;
    return {
      ...pub,
      plainTextKey: generated.plainTextKey,
    };
  }

  async revokeKey(id: string, ctx: StudioAccessContext): Promise<StudioApiKey | null> {
    const scope = toScope(ctx);
    const existing = await this.db.studioApiKeys.findById(id, scope);
    if (!existing) return null;
    if (scope?.userId && !scope.isAdmin && existing.createdBy !== scope.userId) {
      throw new ForbiddenError('You do not have permission to revoke this API key.');
    }
    const revoked = await this.db.studioApiKeys.revoke(existing.id, new Date().toISOString());
    if (!revoked) return null;
    const { keyHash: _omit, ...pub } = revoked;
    return pub;
  }

  async authenticateKey(plainTextKey: string): Promise<{
    principal: AuthenticatedPrincipal;
    apiKey: StudioApiKey;
  }> {
    const prefix = parseStudioApiKeyPrefix(plainTextKey);
    if (!prefix) {
      throw new UnauthorizedError('Invalid Studio API key format.');
    }

    const record = await this.db.studioApiKeys.findByPrefix(prefix);
    if (!record || !verifyStudioApiKeyHash(plainTextKey, record.keyHash)) {
      throw new UnauthorizedError('Invalid Studio API key.');
    }
    if (record.revokedAt) {
      throw new UnauthorizedError('Studio API key has been revoked.');
    }
    if (record.expiresAt && Date.now() > Date.parse(record.expiresAt)) {
      throw new UnauthorizedError('Studio API key has expired.');
    }

    const nowMs = Date.now();
    const bucket = this.rateBuckets.get(record.id);
    if (!bucket || nowMs >= bucket.resetAt) {
      this.rateBuckets.set(record.id, { count: 1, resetAt: nowMs + 60_000 });
    } else if (bucket.count >= record.rateLimitPerMin) {
      throw new ConflictError(`API key rate limit (${record.rateLimitPerMin}/min) exceeded.`);
    } else {
      bucket.count += 1;
    }

    await this.db.studioApiKeys.markUsed(record.id, new Date(nowMs).toISOString());

    const { keyHash: _omit, ...pub } = record;
    const principal: AuthenticatedPrincipal = {
      id: record.createdBy,
      organizationId: record.organizationId,
      role: record.role as UserRole,
      clientType: 'internal_service',
      scopes: record.scopes as NewsScope[],
      agentMetadata: {
        agentName: `api-key:${record.name}`,
        model: 'api-key',
        provider: 'custom',
      },
    };

    return { principal, apiKey: pub };
  }
}
