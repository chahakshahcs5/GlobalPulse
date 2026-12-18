import {
  canMutateScopedRecord,
  type CustomBlockRecord,
  type DatabaseService,
  type ResourceAccessScope,
} from '@ai-news/database';
import {
  CustomBlockDefinitionInputSchema,
  CustomBlockDefinitionUpdateSchema,
  getBlockDefinition,
  validateCustomBlockData,
  type CustomBlockDefinition,
  type CustomBlockDefinitionInput,
  type CustomBlockDefinitionUpdate,
} from '@ai-news/schemas';
import { ConflictError, ForbiddenError, ValidationError, generateId } from '@ai-news/shared';
import { StudioVersionService } from './studio-platform.service';

export interface CustomBlockContext {
  organizationId?: string;
  userId?: string;
  authorId?: string;
  isAdmin?: boolean;
}

function toAccessScope(ctx?: CustomBlockContext): ResourceAccessScope | undefined {
  if (!ctx) return undefined;
  return {
    organizationId: ctx.organizationId,
    userId: ctx.userId ?? ctx.authorId,
    isAdmin: ctx.isAdmin,
  };
}

/**
 * Service managing user-specific custom block definitions created by external
 * applications, AI agents, and Block Studio authors.
 *
 * Custom blocks with `visibility: 'private'` are strictly isolated to the
 * owning `createdBy` principal, coexisting cleanly with all built-in blocks.
 */
export class CustomBlockService {
  private readonly versions: StudioVersionService;

  constructor(private readonly db: DatabaseService) {
    this.versions = new StudioVersionService(db);
  }

  async list(category?: string, ctx?: CustomBlockContext): Promise<CustomBlockDefinition[]> {
    const records = await this.db.customBlocks.list(category, toAccessScope(ctx));
    return records.map((r) => this.toDefinition(r));
  }

  async get(
    idOrType: string,
    ctx?: CustomBlockContext,
    version?: number
  ): Promise<CustomBlockDefinition | null> {
    const record = await this.db.customBlocks.findByIdOrType(idOrType, toAccessScope(ctx));
    if (!record) return null;
    if (version !== undefined && version !== record.version) {
      const snap = await this.versions.getVersion('custom_block', record.id, version);
      if (!snap) return null;
      return structuredClone(snap.snapshot) as unknown as CustomBlockDefinition;
    }
    return this.toDefinition(record);
  }

  async create(
    input: CustomBlockDefinitionInput,
    ctx?: CustomBlockContext
  ): Promise<CustomBlockDefinition> {
    const parsed = CustomBlockDefinitionInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid custom block definition: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    if (getBlockDefinition(parsed.data.blockType)) {
      throw new ConflictError(
        `Block type "${parsed.data.blockType}" is reserved by a built-in block.`
      );
    }

    const ownerId = ctx?.userId ?? ctx?.authorId ?? 'usr_anonymous';
    const scope = toAccessScope(ctx);
    const existingMine = await this.db.customBlocks.findByIdOrType(parsed.data.blockType, {
      userId: ownerId,
      organizationId: ctx?.organizationId,
    });
    if (existingMine && existingMine.createdBy === ownerId) {
      throw new ConflictError(
        `You already have a custom block with blockType "${parsed.data.blockType}".`
      );
    }

    if (parsed.data.id) {
      const existingId = await this.db.customBlocks.findByIdOrType(parsed.data.id, scope);
      if (existingId) {
        throw new ConflictError(`Custom block "${parsed.data.id}" already exists.`);
      }
    }

    const validation = validateCustomBlockData(
      {
        blockType: parsed.data.blockType,
        fields: parsed.data.fields,
        defaultData: parsed.data.defaultData,
      },
      parsed.data.defaultData,
      { allowMissingRequired: true }
    );
    if (!validation.ok) {
      throw new ValidationError(
        `Invalid custom block defaultData: ${validation.issues.map((i) => i.message).join('; ')}`,
        validation.issues
      );
    }

    const now = new Date().toISOString();
    const record = await this.db.customBlocks.create({
      id: parsed.data.id ?? generateId('cblk'),
      blockType: parsed.data.blockType,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      visibility: parsed.data.visibility,
      organizationId: ctx?.organizationId,
      createdBy: ownerId,
      version: 1,
      fields: parsed.data.fields,
      defaultData: validation.resolvedData,
      renderSpec: parsed.data.renderSpec,
      recommendedFor: parsed.data.recommendedFor,
      createdAt: now,
      updatedAt: now,
    });

    const created = this.toDefinition(record);
    await this.versions.recordCustomBlockSnapshot(created, 'Initial custom block version');
    return created;
  }

  async update(
    idOrType: string,
    update: CustomBlockDefinitionUpdate,
    ctx?: CustomBlockContext
  ): Promise<CustomBlockDefinition | null> {
    const parsed = CustomBlockDefinitionUpdateSchema.safeParse(update);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid custom block update: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const scope = toAccessScope(ctx);
    const existing = await this.db.customBlocks.findByIdOrType(idOrType, scope);
    if (!existing) return null;

    if (!canMutateScopedRecord({ ...existing, shared: existing.visibility === 'public' }, scope)) {
      throw new ForbiddenError('You do not have permission to update this custom block.');
    }

    const nextFields = parsed.data.fields ?? existing.fields;
    const nextDefaultData = parsed.data.defaultData ?? existing.defaultData;
    const validation = validateCustomBlockData(
      { blockType: existing.blockType, fields: nextFields, defaultData: nextDefaultData },
      nextDefaultData,
      { allowMissingRequired: true }
    );
    if (!validation.ok) {
      throw new ValidationError(
        `Invalid custom block payload: ${validation.issues.map((i) => i.message).join('; ')}`,
        validation.issues
      );
    }

    const record = await this.db.customBlocks.update({
      ...existing,
      name: parsed.data.name ?? existing.name,
      description: parsed.data.description ?? existing.description,
      category: parsed.data.category ?? existing.category,
      visibility: parsed.data.visibility ?? existing.visibility,
      version: existing.version + 1,
      fields: nextFields,
      defaultData: validation.resolvedData,
      renderSpec: parsed.data.renderSpec ?? existing.renderSpec,
      recommendedFor: parsed.data.recommendedFor ?? existing.recommendedFor,
      updatedAt: new Date().toISOString(),
    });

    const updated = this.toDefinition(record);
    await this.versions.recordCustomBlockSnapshot(updated, `Updated to version ${updated.version}`);
    return updated;
  }

  async delete(idOrType: string, ctx?: CustomBlockContext): Promise<boolean> {
    const scope = toAccessScope(ctx);
    const existing = await this.db.customBlocks.findByIdOrType(idOrType, scope);
    if (!existing) return false;
    if (!canMutateScopedRecord({ ...existing, shared: existing.visibility === 'public' }, scope)) {
      throw new ForbiddenError('You do not have permission to delete this custom block.');
    }
    return this.db.customBlocks.delete(existing.id, scope);
  }

  private toDefinition(record: CustomBlockRecord): CustomBlockDefinition {
    return {
      id: record.id,
      blockType: record.blockType,
      name: record.name,
      description: record.description,
      category: record.category,
      visibility: record.visibility,
      organizationId: record.organizationId,
      createdBy: record.createdBy,
      version: record.version,
      fields: structuredClone(record.fields),
      defaultData: structuredClone(record.defaultData),
      renderSpec: structuredClone(record.renderSpec),
      recommendedFor: record.recommendedFor ? [...record.recommendedFor] : undefined,
      builtIn: false,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
