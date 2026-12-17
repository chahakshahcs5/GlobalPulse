import {
  canMutateScopedRecord,
  normalizeRecordVisibility,
  type DatabaseService,
  type ResourceAccessScope,
} from '@ai-news/database';
import {
  validateVariantPayload,
  type BlockVariant,
  type BlockVariantInput,
  type BlockVariantUpdate,
} from '@ai-news/schemas';
import { ForbiddenError, ValidationError, generateId } from '@ai-news/shared';

export interface BlockVariantContext {
  organizationId?: string;
  userId?: string;
  authorId?: string;
  isAdmin?: boolean;
}

function toScope(ctx?: BlockVariantContext): ResourceAccessScope | undefined {
  if (!ctx) return undefined;
  return {
    organizationId: ctx.organizationId,
    userId: ctx.userId ?? ctx.authorId,
    isAdmin: ctx.isAdmin,
  };
}

export class BlockVariantService {
  constructor(private readonly db: DatabaseService) {}

  async list(blockType?: string, ctx?: BlockVariantContext): Promise<BlockVariant[]> {
    const records = await this.db.blockVariants.list(blockType, toScope(ctx));
    return records.map((record) => this.toVariant(record));
  }

  async get(id: string, ctx?: BlockVariantContext): Promise<BlockVariant | null> {
    const record = await this.db.blockVariants.findById(id, toScope(ctx));
    return record ? this.toVariant(record) : null;
  }

  async create(input: BlockVariantInput, ctx?: BlockVariantContext): Promise<BlockVariant> {
    this.assertPayloadIsValid(input.blockType, input.data);

    const visibility = normalizeRecordVisibility(input.visibility, input.shared, 'organization');
    const now = new Date().toISOString();
    const record = await this.db.blockVariants.create({
      id: generateId('var'),
      blockType: input.blockType,
      label: input.label,
      description: input.description,
      data: input.data ?? {},
      visibility,
      shared: visibility !== 'private' ? (input.shared ?? visibility === 'public') : false,
      organizationId: ctx?.organizationId,
      createdBy: ctx?.userId ?? ctx?.authorId,
      createdAt: now,
      updatedAt: now,
    });

    return this.toVariant(record);
  }

  async update(
    id: string,
    update: BlockVariantUpdate,
    ctx?: BlockVariantContext
  ): Promise<BlockVariant | null> {
    const scope = toScope(ctx);
    const existing = await this.db.blockVariants.findById(id, scope);
    if (!existing) return null;
    if (!canMutateScopedRecord(existing, scope)) {
      throw new ForbiddenError('You do not have permission to update this variant.');
    }

    const data = update.data ?? existing.data;
    this.assertPayloadIsValid(existing.blockType, data);

    const visibility = normalizeRecordVisibility(
      update.visibility ?? existing.visibility,
      update.shared ?? existing.shared,
      'organization'
    );

    const record = await this.db.blockVariants.update({
      ...existing,
      label: update.label ?? existing.label,
      description: update.description ?? existing.description,
      data,
      visibility,
      shared: visibility !== 'private' ? (update.shared ?? existing.shared) : false,
      updatedAt: new Date().toISOString(),
    });

    return this.toVariant(record);
  }

  async delete(id: string, ctx?: BlockVariantContext): Promise<boolean> {
    const scope = toScope(ctx);
    const existing = await this.db.blockVariants.findById(id, scope);
    if (!existing) return false;
    if (!canMutateScopedRecord(existing, scope)) {
      throw new ForbiddenError('You do not have permission to delete this variant.');
    }
    return this.db.blockVariants.delete(id, scope);
  }

  /**
   * Refuse a payload the block type would reject.
   *
   * The same schema the platform stores, and the same one the studio's
   * form is generated from, so a variant can never preview a block that
   * the platform would refuse to publish.
   */
  private assertPayloadIsValid(blockType: string, data: unknown): void {
    const result = validateVariantPayload(blockType, data);
    if (result.ok) return;

    const detail = result.issues
      .map((issue) => `${issue.path || '(root)'}: ${issue.message}`)
      .join('; ');

    throw new ValidationError(`Invalid payload for a "${blockType}" variant — ${detail}`);
  }

  private toVariant(record: {
    id: string;
    blockType: string;
    label: string;
    description?: string;
    data: Record<string, unknown>;
    visibility?: 'private' | 'organization' | 'public';
    shared: boolean;
    organizationId?: string;
    createdBy?: string;
    createdAt: string;
    updatedAt: string;
  }): BlockVariant {
    return {
      id: record.id,
      blockType: record.blockType,
      label: record.label,
      description: record.description,
      data: { ...record.data },
      visibility: record.visibility,
      shared: record.shared,
      organizationId: record.organizationId,
      createdBy: record.createdBy,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
