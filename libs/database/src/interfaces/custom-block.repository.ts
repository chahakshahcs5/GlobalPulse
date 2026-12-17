import type {
  CustomBlockCategory,
  CustomBlockField,
  CustomBlockRenderSpec,
  ResourceVisibility,
} from '@ai-news/schemas';
import type { ResourceAccessScope } from './resource-scope';

export interface CustomBlockRecord {
  id: string;
  blockType: string;
  name: string;
  description: string;
  category: CustomBlockCategory;
  visibility: ResourceVisibility;
  organizationId?: string;
  createdBy: string;
  version: number;
  fields: CustomBlockField[];
  defaultData: Record<string, unknown>;
  renderSpec: CustomBlockRenderSpec;
  recommendedFor?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ICustomBlockRepository {
  list(category?: string, scope?: string | ResourceAccessScope): Promise<CustomBlockRecord[]>;
  findByIdOrType(
    idOrType: string,
    scope?: string | ResourceAccessScope
  ): Promise<CustomBlockRecord | null>;
  create(block: CustomBlockRecord): Promise<CustomBlockRecord>;
  update(block: CustomBlockRecord): Promise<CustomBlockRecord>;
  delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean>;
}
