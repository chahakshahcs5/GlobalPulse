import type {
  BlockTemplateBrand,
  BlockTemplateCanvas,
  BlockTemplateCategory,
  BlockTemplateSlot,
  ResourceVisibility,
  TemplateVariable,
} from '@ai-news/schemas';
import type { ResourceAccessScope } from './resource-scope';

export interface BlockTemplateRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: BlockTemplateCategory;
  version: number;
  visibility: ResourceVisibility;
  shared: boolean;
  organizationId?: string;
  createdBy?: string;
  canvas: BlockTemplateCanvas;
  variables: TemplateVariable[];
  blocks: BlockTemplateSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface IBlockTemplateRepository {
  list(category?: string, scope?: string | ResourceAccessScope): Promise<BlockTemplateRecord[]>;
  findById(
    idOrSlug: string,
    scope?: string | ResourceAccessScope
  ): Promise<BlockTemplateRecord | null>;
  create(template: BlockTemplateRecord): Promise<BlockTemplateRecord>;
  update(template: BlockTemplateRecord): Promise<BlockTemplateRecord>;
  delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean>;
}

export type BlockTemplateBrandSnapshot = BlockTemplateBrand;
