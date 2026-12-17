import type {
  BlockTemplateBrand,
  BlockTemplateCanvas,
  BlockTemplateCategory,
  BlockTemplateSlot,
  TemplateVariable,
} from '@ai-news/schemas';

export interface BlockTemplateRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: BlockTemplateCategory;
  version: number;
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
  list(category?: string, organizationId?: string): Promise<BlockTemplateRecord[]>;
  findById(idOrSlug: string, organizationId?: string): Promise<BlockTemplateRecord | null>;
  create(template: BlockTemplateRecord): Promise<BlockTemplateRecord>;
  update(template: BlockTemplateRecord): Promise<BlockTemplateRecord>;
  delete(id: string, organizationId?: string): Promise<boolean>;
}

export type BlockTemplateBrandSnapshot = BlockTemplateBrand;
