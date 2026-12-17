import { canReadScopedRecord, type ResourceAccessScope } from '../../interfaces/resource-scope';
import type {
  BlockTemplateRecord,
  IBlockTemplateRepository,
} from '../../interfaces/block-template.repository';

function cloneRecord(record: BlockTemplateRecord): BlockTemplateRecord {
  return structuredClone(record);
}

export class MemoryBlockTemplateRepository implements IBlockTemplateRepository {
  private templates = new Map<string, BlockTemplateRecord>();

  async list(
    category?: string,
    scope?: string | ResourceAccessScope
  ): Promise<BlockTemplateRecord[]> {
    return Array.from(this.templates.values())
      .filter((template) => !category || template.category === category)
      .filter((template) => canReadScopedRecord(template, scope))
      .map(cloneRecord);
  }

  async findById(
    idOrSlug: string,
    scope?: string | ResourceAccessScope
  ): Promise<BlockTemplateRecord | null> {
    const byId = this.templates.get(idOrSlug);
    if (byId && canReadScopedRecord(byId, scope)) {
      return cloneRecord(byId);
    }

    for (const candidate of this.templates.values()) {
      if (candidate.slug === idOrSlug && canReadScopedRecord(candidate, scope)) {
        return cloneRecord(candidate);
      }
    }
    return null;
  }

  async create(template: BlockTemplateRecord): Promise<BlockTemplateRecord> {
    const stored = cloneRecord(template);
    this.templates.set(stored.id, stored);
    return cloneRecord(stored);
  }

  async update(template: BlockTemplateRecord): Promise<BlockTemplateRecord> {
    const existing = this.templates.get(template.id);
    if (!existing) return cloneRecord(template);
    const merged = cloneRecord({ ...existing, ...template });
    this.templates.set(merged.id, merged);
    return cloneRecord(merged);
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    const existing = this.templates.get(id);
    if (!existing) return false;
    if (!canReadScopedRecord(existing, scope)) return false;
    return this.templates.delete(id);
  }

  snapshot(): Map<string, BlockTemplateRecord> {
    const snap = new Map<string, BlockTemplateRecord>();
    for (const [k, v] of this.templates.entries()) {
      snap.set(k, cloneRecord(v));
    }
    return snap;
  }

  restore(snapshot: Map<string, BlockTemplateRecord>): void {
    this.templates = new Map();
    for (const [k, v] of snapshot.entries()) {
      this.templates.set(k, cloneRecord(v));
    }
  }

  clear(): void {
    this.templates.clear();
  }
}
