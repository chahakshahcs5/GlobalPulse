import type {
  ResourceVisibility,
  StudioApiKey,
  StudioBrandKit,
  StudioDataSource,
  StudioRenderJob,
  StudioVersionResourceType,
  StudioVersionSnapshot,
} from '@ai-news/schemas';
import type { ResourceAccessScope } from './resource-scope';

export interface StudioBrandKitRecord extends StudioBrandKit {
  visibility: ResourceVisibility;
}

export interface IStudioBrandKitRepository {
  list(scope?: string | ResourceAccessScope): Promise<StudioBrandKitRecord[]>;
  findByIdOrSlug(
    idOrSlug: string,
    scope?: string | ResourceAccessScope
  ): Promise<StudioBrandKitRecord | null>;
  create(kit: StudioBrandKitRecord): Promise<StudioBrandKitRecord>;
  update(kit: StudioBrandKitRecord): Promise<StudioBrandKitRecord>;
  delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean>;
}

export interface StudioApiKeyRecord extends StudioApiKey {
  keyHash: string;
}

export interface IStudioApiKeyRepository {
  list(scope?: ResourceAccessScope): Promise<StudioApiKeyRecord[]>;
  findById(id: string, scope?: ResourceAccessScope): Promise<StudioApiKeyRecord | null>;
  findByPrefix(keyPrefix: string): Promise<StudioApiKeyRecord | null>;
  create(record: StudioApiKeyRecord): Promise<StudioApiKeyRecord>;
  markUsed(id: string, at: string): Promise<void>;
  revoke(id: string, revokedAt: string): Promise<StudioApiKeyRecord | null>;
}

export interface IStudioVersionRepository {
  list(
    resourceType: StudioVersionResourceType,
    resourceId: string
  ): Promise<StudioVersionSnapshot[]>;
  getVersion(
    resourceType: StudioVersionResourceType,
    resourceId: string,
    version: number
  ): Promise<StudioVersionSnapshot | null>;
  saveSnapshot(entry: StudioVersionSnapshot): Promise<StudioVersionSnapshot>;
}

export interface IStudioRenderJobRepository {
  list(scope?: ResourceAccessScope): Promise<StudioRenderJob[]>;
  findById(id: string, scope?: ResourceAccessScope): Promise<StudioRenderJob | null>;
  findByIdempotencyKey(createdBy: string, idempotencyKey: string): Promise<StudioRenderJob | null>;
  create(job: StudioRenderJob): Promise<StudioRenderJob>;
  update(job: StudioRenderJob): Promise<StudioRenderJob>;
}

export interface IStudioDataSourceRepository {
  list(scope?: string | ResourceAccessScope): Promise<StudioDataSource[]>;
  findById(id: string, scope?: string | ResourceAccessScope): Promise<StudioDataSource | null>;
  create(source: StudioDataSource): Promise<StudioDataSource>;
  update(source: StudioDataSource): Promise<StudioDataSource>;
  delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean>;
}
