import {
  canMutateScopedRecord,
  type BlockTemplateRecord,
  type DatabaseService,
  type ResourceAccessScope,
} from '@ai-news/database';
import {
  getCanonicalBlockTemplate,
  hydrateTemplate,
  listCanonicalBlockTemplates,
  slugifyTemplateName,
  validateBlockTemplate,
  type HydrateTemplateOptions,
  type HydratedTemplateResult,
} from '@ai-news/block-studio';
import {
  BlockTemplateInputSchema,
  resolveResourceVisibility,
  type BlockTemplate,
  type BlockTemplateInput,
  type BlockTemplateUpdate,
  type CustomBlockDefinition,
} from '@ai-news/schemas';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  generateId,
} from '@ai-news/shared';
import { StudioVersionService } from './studio-platform.service';

export interface BlockTemplateContext {
  organizationId?: string;
  userId?: string;
  authorId?: string;
  isAdmin?: boolean;
}

function toScope(ctx?: BlockTemplateContext): ResourceAccessScope | undefined {
  if (!ctx) return undefined;
  return {
    organizationId: ctx.organizationId,
    userId: ctx.userId ?? ctx.authorId,
    isAdmin: ctx.isAdmin,
  };
}

/**
 * Service managing reusable multi-block templates (global canonical presets plus
 * user-specific or organization-shared custom templates), with strict owner-level
 * access checks and custom block resolution.
 */
export class BlockTemplateService {
  private readonly versions: StudioVersionService;

  constructor(private readonly db: DatabaseService) {
    this.versions = new StudioVersionService(db);
  }

  private async resolveCustomBlocks(ctx?: BlockTemplateContext): Promise<CustomBlockDefinition[]> {
    const records = await this.db.customBlocks.list(undefined, toScope(ctx));
    return records.map((r) => ({ ...r, builtIn: false }));
  }

  async list(category?: string, ctx?: BlockTemplateContext): Promise<BlockTemplate[]> {
    const builtIns = listCanonicalBlockTemplates()
      .filter((template) => !category || template.category === category)
      .map((template) => structuredClone(template));

    const savedRecords = await this.db.blockTemplates.list(category, toScope(ctx));
    const saved = savedRecords.map((record) => this.toTemplate(record));

    const byId = new Map<string, BlockTemplate>();
    for (const template of builtIns) {
      byId.set(template.id, template);
    }
    for (const template of saved) {
      byId.set(template.id, template);
    }
    return Array.from(byId.values());
  }

  async get(
    idOrSlug: string,
    ctx?: BlockTemplateContext,
    version?: number
  ): Promise<BlockTemplate | null> {
    const record = await this.db.blockTemplates.findById(idOrSlug, toScope(ctx));
    if (record) {
      if (version !== undefined && version !== record.version) {
        const snap = await this.versions.getVersion('block_template', record.id, version);
        if (!snap) return null;
        return structuredClone(snap.snapshot) as unknown as BlockTemplate;
      }
      return this.toTemplate(record);
    }

    const builtIn = getCanonicalBlockTemplate(idOrSlug);
    if (!builtIn) return null;
    if (version !== undefined && version !== builtIn.version) return null;
    return structuredClone(builtIn);
  }

  async create(input: BlockTemplateInput, ctx?: BlockTemplateContext): Promise<BlockTemplate> {
    const parsed = BlockTemplateInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid block template: ${parsed.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join(', ')}`
      );
    }

    const customBlocks = await this.resolveCustomBlocks(ctx);
    const validation = validateBlockTemplate(parsed.data, undefined, { customBlocks });
    if (!validation.ok) {
      const detail = validation.issues
        .map((issue) => `${issue.path || '(root)'}: ${issue.message}`)
        .join('; ');
      throw new ValidationError(`Invalid block template payload — ${detail}`);
    }

    const scope = toScope(ctx);
    const id = parsed.data.id ?? generateId('tpl');
    const baseSlug = parsed.data.slug ?? slugifyTemplateName(parsed.data.name);

    const existingId = await this.db.blockTemplates.findById(id, scope);
    if (existingId || getCanonicalBlockTemplate(id)) {
      throw new ConflictError(`A block template with id "${id}" already exists.`);
    }

    let slug = baseSlug;
    // Check both visible templates and any global slug collision before creating
    const existingSlug = await this.db.blockTemplates.findById(slug);
    if (existingSlug || getCanonicalBlockTemplate(slug)) {
      slug = `${baseSlug}-${id.slice(-6)}`;
    }

    const visibility = resolveResourceVisibility(
      parsed.data.visibility,
      parsed.data.shared,
      'private'
    );
    const shared =
      visibility !== 'private' ? (parsed.data.shared ?? visibility === 'public') : false;

    const now = new Date().toISOString();
    const record = await this.db.blockTemplates.create({
      id,
      slug,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      version: parsed.data.version,
      visibility,
      shared,
      organizationId: ctx?.organizationId,
      createdBy: ctx?.userId ?? ctx?.authorId,
      canvas: parsed.data.canvas,
      variables: parsed.data.variables,
      blocks: parsed.data.blocks,
      createdAt: now,
      updatedAt: now,
    });

    const created = this.toTemplate(record);
    await this.versions.recordTemplateSnapshot(created, 'Initial template version');
    return created;
  }

  async update(
    idOrSlug: string,
    update: BlockTemplateUpdate,
    ctx?: BlockTemplateContext
  ): Promise<BlockTemplate | null> {
    if (getCanonicalBlockTemplate(idOrSlug)) {
      throw new ForbiddenError(
        `Built-in canonical template "${idOrSlug}" cannot be modified directly. Create a new template instead.`
      );
    }

    const scope = toScope(ctx);
    const existing = await this.db.blockTemplates.findById(idOrSlug, scope);
    if (!existing) return null;

    if (!canMutateScopedRecord(existing, scope)) {
      throw new ForbiddenError('You do not have permission to update this template.');
    }

    const nextVisibility =
      update.visibility !== undefined || update.shared !== undefined
        ? resolveResourceVisibility(update.visibility, update.shared, existing.visibility)
        : existing.visibility;
    const nextShared =
      nextVisibility !== 'private'
        ? (update.shared ?? (nextVisibility === 'public' ? true : existing.shared))
        : false;

    const mergedInput: BlockTemplateInput = {
      id: existing.id,
      slug: update.slug ?? existing.slug,
      name: update.name ?? existing.name,
      description: update.description ?? existing.description,
      category: update.category ?? existing.category,
      version: existing.version + 1,
      visibility: nextVisibility,
      shared: nextShared,
      canvas: update.canvas ? { ...existing.canvas, ...update.canvas } : existing.canvas,
      variables: update.variables ?? existing.variables,
      blocks: update.blocks ?? existing.blocks,
    };

    const customBlocks = await this.resolveCustomBlocks(ctx);
    const validation = validateBlockTemplate(mergedInput, undefined, { customBlocks });
    if (!validation.ok) {
      const detail = validation.issues
        .map((issue) => `${issue.path || '(root)'}: ${issue.message}`)
        .join('; ');
      throw new ValidationError(`Invalid block template update — ${detail}`);
    }

    const record = await this.db.blockTemplates.update({
      ...existing,
      slug: mergedInput.slug ?? existing.slug,
      name: mergedInput.name,
      description: mergedInput.description,
      category: mergedInput.category,
      version: mergedInput.version,
      visibility: nextVisibility,
      shared: nextShared,
      canvas: mergedInput.canvas,
      variables: mergedInput.variables,
      blocks: mergedInput.blocks,
      updatedAt: new Date().toISOString(),
    });

    const updated = this.toTemplate(record);
    await this.versions.recordTemplateSnapshot(updated, `Updated to version ${updated.version}`);
    return updated;
  }

  async delete(idOrSlug: string, ctx?: BlockTemplateContext): Promise<boolean> {
    if (getCanonicalBlockTemplate(idOrSlug)) {
      throw new ForbiddenError(`Built-in canonical template "${idOrSlug}" cannot be deleted.`);
    }
    const scope = toScope(ctx);
    const existing = await this.db.blockTemplates.findById(idOrSlug, scope);
    if (!existing) return false;
    if (!canMutateScopedRecord(existing, scope)) {
      throw new ForbiddenError('You do not have permission to delete this template.');
    }
    return this.db.blockTemplates.delete(existing.id, scope);
  }

  async hydrate(
    idOrSlug: string,
    data: Record<string, unknown>,
    options?: HydrateTemplateOptions,
    ctx?: BlockTemplateContext
  ): Promise<HydratedTemplateResult> {
    const template = await this.get(idOrSlug, ctx);
    if (!template) {
      throw new NotFoundError('BlockTemplate', idOrSlug);
    }
    const customBlocks = options?.customBlocks ?? (await this.resolveCustomBlocks(ctx));
    return hydrateTemplate(template, data, { ...options, customBlocks });
  }

  private toTemplate(record: BlockTemplateRecord): BlockTemplate {
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      description: record.description,
      category: record.category,
      version: record.version,
      visibility: record.visibility,
      shared: record.shared,
      builtIn: false,
      organizationId: record.organizationId,
      createdBy: record.createdBy,
      canvas: structuredClone(record.canvas),
      variables: structuredClone(record.variables),
      blocks: structuredClone(record.blocks),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
