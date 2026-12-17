import { canReadScopedRecord, type ResourceAccessScope } from '../../interfaces/resource-scope';
import type {
  BlockVariantRecord,
  IBlockVariantRepository,
} from '../../interfaces/block-variant.repository';

/**
 * The variants kept in memory.
 *
 * Used when the platform runs without a database — in tests, and in a
 * development install that has not been set up yet. The behaviour is the
 * same as the database's, so a newsroom working in memory sees the same
 * variants it would see in production.
 */
export class MemoryBlockVariantRepository implements IBlockVariantRepository {
  private variants = new Map<string, BlockVariantRecord>();

  async list(
    blockType?: string,
    scope?: string | ResourceAccessScope
  ): Promise<BlockVariantRecord[]> {
    return Array.from(this.variants.values())
      .filter((variant) => !blockType || variant.blockType === blockType)
      .filter((variant) => canReadScopedRecord(variant, scope))
      .map((variant) => ({ ...variant, data: { ...variant.data } }));
  }

  async findById(
    id: string,
    scope?: string | ResourceAccessScope
  ): Promise<BlockVariantRecord | null> {
    const variant = this.variants.get(id);
    if (!variant) return null;
    if (!canReadScopedRecord(variant, scope)) return null;
    return { ...variant, data: { ...variant.data } };
  }

  async create(variant: BlockVariantRecord): Promise<BlockVariantRecord> {
    this.variants.set(variant.id, { ...variant, data: { ...variant.data } });
    return { ...variant, data: { ...variant.data } };
  }

  async update(variant: BlockVariantRecord): Promise<BlockVariantRecord> {
    const existing = this.variants.get(variant.id);
    if (!existing) return { ...variant, data: { ...variant.data } };
    const stored = { ...existing, ...variant, data: { ...variant.data } };
    this.variants.set(stored.id, stored);
    return { ...stored, data: { ...stored.data } };
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const variant = this.variants.get(id);
    if (!variant) return false;
    if (!canReadScopedRecord(variant, scope)) return false;
    return this.variants.delete(id);
  }

  snapshot(): Map<string, BlockVariantRecord> {
    return new Map(this.variants);
  }

  restore(snapshot: Map<string, BlockVariantRecord>): void {
    this.variants = new Map(snapshot);
  }

  clear(): void {
    this.variants.clear();
  }
}
