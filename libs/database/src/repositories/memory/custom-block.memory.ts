import { canReadScopedRecord, type ResourceAccessScope } from '../../interfaces/resource-scope';
import type {
  CustomBlockRecord,
  ICustomBlockRepository,
} from '../../interfaces/custom-block.repository';

function cloneRecord(record: CustomBlockRecord): CustomBlockRecord {
  return structuredClone(record);
}

export class MemoryCustomBlockRepository implements ICustomBlockRepository {
  private blocks = new Map<string, CustomBlockRecord>();

  async list(
    category?: string,
    scope?: string | ResourceAccessScope
  ): Promise<CustomBlockRecord[]> {
    return Array.from(this.blocks.values())
      .filter((block) => !category || block.category === category)
      .filter((block) => canReadScopedRecord(block, scope))
      .map(cloneRecord);
  }

  async findByIdOrType(
    idOrType: string,
    scope?: string | ResourceAccessScope
  ): Promise<CustomBlockRecord | null> {
    const byId = this.blocks.get(idOrType);
    if (byId && canReadScopedRecord(byId, scope)) {
      return cloneRecord(byId);
    }

    const userId = typeof scope === 'object' ? scope.userId : undefined;
    let fallback: CustomBlockRecord | null = null;
    for (const candidate of this.blocks.values()) {
      if (candidate.blockType !== idOrType) continue;
      if (!canReadScopedRecord(candidate, scope)) continue;
      if (userId && candidate.createdBy === userId) {
        return cloneRecord(candidate);
      }
      if (!fallback) fallback = candidate;
    }
    return fallback ? cloneRecord(fallback) : null;
  }

  async create(block: CustomBlockRecord): Promise<CustomBlockRecord> {
    const stored = cloneRecord(block);
    this.blocks.set(stored.id, stored);
    return cloneRecord(stored);
  }

  async update(block: CustomBlockRecord): Promise<CustomBlockRecord> {
    const existing = this.blocks.get(block.id);
    if (!existing) return cloneRecord(block);
    const merged = cloneRecord({ ...existing, ...block });
    this.blocks.set(merged.id, merged);
    return cloneRecord(merged);
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const existing = this.blocks.get(id);
    if (!existing) return false;
    if (!canReadScopedRecord(existing, scope)) return false;
    return this.blocks.delete(id);
  }

  snapshot(): Map<string, CustomBlockRecord> {
    const snap = new Map<string, CustomBlockRecord>();
    for (const [k, v] of this.blocks.entries()) {
      snap.set(k, cloneRecord(v));
    }
    return snap;
  }

  restore(snapshot: Map<string, CustomBlockRecord>): void {
    this.blocks = new Map();
    for (const [k, v] of snapshot.entries()) {
      this.blocks.set(k, cloneRecord(v));
    }
  }

  clear(): void {
    this.blocks.clear();
  }
}
