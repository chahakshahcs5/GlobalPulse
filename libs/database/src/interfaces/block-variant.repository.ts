import type { ResourceVisibility } from '@ai-news/schemas';
import type { ResourceAccessScope } from './resource-scope';

/**
 * A saved variant of a block type, as it is stored.
 *
 * The shape is deliberately flat: a variant is a named payload, and nothing
 * else about it needs a table of its own.
 */
export interface BlockVariantRecord {
  id: string;
  blockType: string;
  label: string;
  description?: string;
  data: Record<string, unknown>;
  visibility?: ResourceVisibility;
  shared: boolean;
  organizationId?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IBlockVariantRepository {
  /**
   * Every variant, or the variants of one block type.
   */
  list(blockType?: string, scope?: string | ResourceAccessScope): Promise<BlockVariantRecord[]>;
  findById(id: string, scope?: string | ResourceAccessScope): Promise<BlockVariantRecord | null>;
  create(variant: BlockVariantRecord): Promise<BlockVariantRecord>;
  update(variant: BlockVariantRecord): Promise<BlockVariantRecord>;
  delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean>;
}
