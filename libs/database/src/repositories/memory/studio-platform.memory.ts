import type {
  StudioDataSource,
  StudioRenderJob,
  StudioVersionResourceType,
  StudioVersionSnapshot,
} from '@ai-news/schemas';
import { canReadScopedRecord, type ResourceAccessScope } from '../../interfaces/resource-scope';
import type {
  IStudioApiKeyRepository,
  IStudioBrandKitRepository,
  IStudioDataSourceRepository,
  IStudioRenderJobRepository,
  IStudioVersionRepository,
  StudioApiKeyRecord,
  StudioBrandKitRecord,
} from '../../interfaces/studio-platform.repository';

function clone<T>(val: T): T {
  return structuredClone(val);
}

export class MemoryStudioBrandKitRepository implements IStudioBrandKitRepository {
  private kits = new Map<string, StudioBrandKitRecord>();

  async list(scope?: string | ResourceAccessScope): Promise<StudioBrandKitRecord[]> {
    return Array.from(this.kits.values())
      .filter((k) => canReadScopedRecord(k, scope))
      .map(clone);
  }

  async findByIdOrSlug(
    idOrSlug: string,
    scope?: string | ResourceAccessScope
  ): Promise<StudioBrandKitRecord | null> {
    const direct = this.kits.get(idOrSlug);
    if (direct && canReadScopedRecord(direct, scope)) return clone(direct);

    const userId = typeof scope === 'object' ? scope.userId : undefined;
    let fallback: StudioBrandKitRecord | null = null;
    for (const kit of this.kits.values()) {
      if (kit.slug !== idOrSlug) continue;
      if (!canReadScopedRecord(kit, scope)) continue;
      if (userId && kit.createdBy === userId) return clone(kit);
      if (!fallback) fallback = kit;
    }
    return fallback ? clone(fallback) : null;
  }

  async create(kit: StudioBrandKitRecord): Promise<StudioBrandKitRecord> {
    const copy = clone(kit);
    this.kits.set(copy.id, copy);
    return clone(copy);
  }

  async update(kit: StudioBrandKitRecord): Promise<StudioBrandKitRecord> {
    const merged = clone({ ...(this.kits.get(kit.id) ?? kit), ...kit });
    this.kits.set(merged.id, merged);
    return clone(merged);
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const existing = this.kits.get(id);
    if (!existing || !canReadScopedRecord(existing, scope)) return false;
    return this.kits.delete(id);
  }

  snapshot(): Map<string, StudioBrandKitRecord> {
    const snap = new Map<string, StudioBrandKitRecord>();
    for (const [k, v] of this.kits.entries()) snap.set(k, clone(v));
    return snap;
  }

  restore(snap: Map<string, StudioBrandKitRecord>): void {
    this.kits = new Map(snap);
  }

  clear(): void {
    this.kits.clear();
  }
}

export class MemoryStudioApiKeyRepository implements IStudioApiKeyRepository {
  private keys = new Map<string, StudioApiKeyRecord>();

  async list(scope?: ResourceAccessScope): Promise<StudioApiKeyRecord[]> {
    return Array.from(this.keys.values())
      .filter((k) => {
        if (!scope) return true;
        if (scope.organizationId && k.organizationId !== scope.organizationId) return false;
        if (scope.userId && !scope.isAdmin && k.createdBy !== scope.userId) return false;
        return true;
      })
      .map(clone);
  }

  async findById(id: string, scope?: ResourceAccessScope): Promise<StudioApiKeyRecord | null> {
    const k = this.keys.get(id);
    if (!k) return null;
    if (scope?.organizationId && k.organizationId !== scope.organizationId) return null;
    if (scope?.userId && !scope.isAdmin && k.createdBy !== scope.userId) return null;
    return clone(k);
  }

  async findByPrefix(keyPrefix: string): Promise<StudioApiKeyRecord | null> {
    for (const k of this.keys.values()) {
      if (k.keyPrefix === keyPrefix) return clone(k);
    }
    return null;
  }

  async create(record: StudioApiKeyRecord): Promise<StudioApiKeyRecord> {
    const copy = clone(record);
    this.keys.set(copy.id, copy);
    return clone(copy);
  }

  async markUsed(id: string, at: string): Promise<void> {
    const k = this.keys.get(id);
    if (k) {
      k.lastUsedAt = at;
      k.updatedAt = at;
    }
  }

  async revoke(id: string, revokedAt: string): Promise<StudioApiKeyRecord | null> {
    const k = this.keys.get(id);
    if (!k) return null;
    k.revokedAt = revokedAt;
    k.updatedAt = revokedAt;
    return clone(k);
  }

  snapshot(): Map<string, StudioApiKeyRecord> {
    const snap = new Map<string, StudioApiKeyRecord>();
    for (const [k, v] of this.keys.entries()) snap.set(k, clone(v));
    return snap;
  }

  restore(snap: Map<string, StudioApiKeyRecord>): void {
    this.keys = new Map(snap);
  }

  clear(): void {
    this.keys.clear();
  }
}

export class MemoryStudioVersionRepository implements IStudioVersionRepository {
  private versions = new Map<string, StudioVersionSnapshot>();

  private key(type: StudioVersionResourceType, id: string, version: number): string {
    return `${type}:${id}:${version}`;
  }

  async list(
    resourceType: StudioVersionResourceType,
    resourceId: string
  ): Promise<StudioVersionSnapshot[]> {
    return Array.from(this.versions.values())
      .filter((v) => v.resourceType === resourceType && v.resourceId === resourceId)
      .sort((a, b) => a.version - b.version)
      .map(clone);
  }

  async getVersion(
    resourceType: StudioVersionResourceType,
    resourceId: string,
    version: number
  ): Promise<StudioVersionSnapshot | null> {
    const found = this.versions.get(this.key(resourceType, resourceId, version));
    return found ? clone(found) : null;
  }

  async saveSnapshot(entry: StudioVersionSnapshot): Promise<StudioVersionSnapshot> {
    const copy = clone(entry);
    this.versions.set(this.key(copy.resourceType, copy.resourceId, copy.version), copy);
    return clone(copy);
  }

  snapshot(): Map<string, StudioVersionSnapshot> {
    const snap = new Map<string, StudioVersionSnapshot>();
    for (const [k, v] of this.versions.entries()) snap.set(k, clone(v));
    return snap;
  }

  restore(snap: Map<string, StudioVersionSnapshot>): void {
    this.versions = new Map(snap);
  }

  clear(): void {
    this.versions.clear();
  }
}

export class MemoryStudioRenderJobRepository implements IStudioRenderJobRepository {
  private jobs = new Map<string, StudioRenderJob>();

  async list(scope?: ResourceAccessScope): Promise<StudioRenderJob[]> {
    return Array.from(this.jobs.values())
      .filter((j) => {
        if (!scope) return true;
        if (scope.organizationId && j.organizationId !== scope.organizationId) return false;
        if (scope.userId && !scope.isAdmin && j.createdBy !== scope.userId) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async findById(id: string, scope?: ResourceAccessScope): Promise<StudioRenderJob | null> {
    const j = this.jobs.get(id);
    if (!j) return null;
    if (scope?.organizationId && j.organizationId !== scope.organizationId) return null;
    if (scope?.userId && !scope.isAdmin && j.createdBy !== scope.userId) return null;
    return clone(j);
  }

  async findByIdempotencyKey(
    createdBy: string,
    idempotencyKey: string
  ): Promise<StudioRenderJob | null> {
    for (const job of this.jobs.values()) {
      if (job.createdBy === createdBy && job.idempotencyKey === idempotencyKey) {
        return clone(job);
      }
    }
    return null;
  }

  async create(job: StudioRenderJob): Promise<StudioRenderJob> {
    const copy = clone(job);
    this.jobs.set(copy.id, copy);
    return clone(copy);
  }

  async update(job: StudioRenderJob): Promise<StudioRenderJob> {
    const merged = clone({ ...(this.jobs.get(job.id) ?? job), ...job });
    this.jobs.set(merged.id, merged);
    return clone(merged);
  }

  snapshot(): Map<string, StudioRenderJob> {
    const snap = new Map<string, StudioRenderJob>();
    for (const [k, v] of this.jobs.entries()) snap.set(k, clone(v));
    return snap;
  }

  restore(snap: Map<string, StudioRenderJob>): void {
    this.jobs = new Map(snap);
  }

  clear(): void {
    this.jobs.clear();
  }
}

export class MemoryStudioDataSourceRepository implements IStudioDataSourceRepository {
  private sources = new Map<string, StudioDataSource>();

  async list(scope?: string | ResourceAccessScope): Promise<StudioDataSource[]> {
    return Array.from(this.sources.values())
      .filter((s) => canReadScopedRecord(s, scope))
      .map(clone);
  }

  async findById(
    id: string,
    scope?: string | ResourceAccessScope
  ): Promise<StudioDataSource | null> {
    const found = this.sources.get(id);
    if (!found || !canReadScopedRecord(found, scope)) return null;
    return clone(found);
  }

  async create(source: StudioDataSource): Promise<StudioDataSource> {
    const copy = clone(source);
    this.sources.set(copy.id, copy);
    return clone(copy);
  }

  async update(source: StudioDataSource): Promise<StudioDataSource> {
    const merged = clone({ ...(this.sources.get(source.id) ?? source), ...source });
    this.sources.set(merged.id, merged);
    return clone(merged);
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const existing = this.sources.get(id);
    if (!existing || !canReadScopedRecord(existing, scope)) return false;
    return this.sources.delete(id);
  }

  snapshot(): Map<string, StudioDataSource> {
    const snap = new Map<string, StudioDataSource>();
    for (const [k, v] of this.sources.entries()) snap.set(k, clone(v));
    return snap;
  }

  restore(snap: Map<string, StudioDataSource>): void {
    this.sources = new Map(snap);
  }

  clear(): void {
    this.sources.clear();
  }
}
