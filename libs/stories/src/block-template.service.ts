import type { DatabaseService, BlockTemplateRecord } from '@ai-news/database';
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
  type BlockTemplate,
  type BlockTemplateInput,
  type BlockTemplateUpdate,
} from '@ai-news/schemas';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  generateId,
} from '@ai-news/shared';

export interface BlockTemplateContext {
  organizationId?: string;
  authorId?: string;
}

/**
 * Service managing reusable multi-block templates (both canonical presets and
 * organization-saved templates), including strict schema validation and data
 * hydration.
 */
export class BlockTemplateService {
  constructor(private readonly db: DatabaseService) {}

  async list(category?: string, ctx?: BlockTemplateContext): Promise<BlockTemplate[]> {
    const builtIns = listCanonicalBlockTemplates()
      .filter((template) => !category || template.category === category)
      .map((template) => structuredClone(template));

    const savedRecords = await this.db.blockTemplates.list(category, ctx?.organizationId);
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

  async get(idOrSlug: string, ctx?: BlockTemplateContext): Promise<BlockTemplate | null> {
    const record = await this.db.blockTemplates.findById(idOrSlug, ctx?.organizationId);
    if (record) return this.toTemplate(record);

    const builtIn = getCanonicalBlockTemplate(idOrSlug);
    return builtIn ? structuredClone(builtIn) : null;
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

    const validation = validateBlockTemplate(parsed.data);
    if (!validation.ok) {
      const detail = validation.issues
        .map((issue) => `${issue.path || '(root)'}: ${issue.message}`)
        .join('; ');
      throw new ValidationError(`Invalid block template payload — ${detail}`);
    }

    const id = parsed.data.id ?? generateId('tpl');
    const baseSlug = parsed.data.slug ?? slugifyTemplateName(parsed.data.name);

    const existingId = await this.db.blockTemplates.findById(id, ctx?.organizationId);
    if (existingId || getCanonicalBlockTemplate(id)) {
      throw new ConflictError(`A block template with id "${id}" already exists.`);
    }

    let slug = baseSlug;
    const existingSlug = await this.db.blockTemplates.findById(slug, ctx?.organizationId);
    if (existingSlug || getCanonicalBlockTemplate(slug)) {
      slug = `${baseSlug}-${id.slice(-6)}`;
    }

    const now = new Date().toISOString();
    const record = await this.db.blockTemplates.create({
      id,
      slug,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      version: parsed.data.version,
      shared: parsed.data.shared,
      organizationId: ctx?.organizationId,
      createdBy: ctx?.authorId,
      canvas: parsed.data.canvas,
      variables: parsed.data.variables,
      blocks: parsed.data.blocks,
      createdAt: now,
      updatedAt: now,
    });

    return this.toTemplate(record);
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

    const existing = await this.db.blockTemplates.findById(idOrSlug, ctx?.organizationId);
    if (!existing) return null;

    if (!existing.shared && ctx?.organizationId && existing.organizationId !== ctx.organizationId) {
      throw new ForbiddenError('You do not have permission to update this template.');
    }

    const mergedInput: BlockTemplateInput = {
      id: existing.id,
      slug: update.slug ?? existing.slug,
      name: update.name ?? existing.name,
      description: update.description ?? existing.description,
      category: update.category ?? existing.category,
      version: existing.version + 1,
      shared: update.shared ?? existing.shared,
      canvas: update.canvas ? { ...existing.canvas, ...update.canvas } : existing.canvas,
      variables: update.variables ?? existing.variables,
      blocks: update.blocks ?? existing.blocks,
    };

    const validation = validateBlockTemplate(mergedInput);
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
      shared: mergedInput.shared,
      canvas: mergedInput.canvas,
      variables: mergedInput.variables,
      blocks: mergedInput.blocks,
      updatedAt: new Date().toISOString(),
    });

    return this.toTemplate(record);
  }

  async delete(idOrSlug: string, ctx?: BlockTemplateContext): Promise<boolean> {
    if (getCanonicalBlockTemplate(idOrSlug)) {
      throw new ForbiddenError(`Built-in canonical template "${idOrSlug}" cannot be deleted.`);
    }
    const existing = await this.db.blockTemplates.findById(idOrSlug, ctx?.organizationId);
    if (!existing) return false;
    return this.db.blockTemplates.delete(existing.id, ctx?.organizationId);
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
    return hydrateTemplate(template, data, options);
  }

  private toTemplate(record: BlockTemplateRecord): BlockTemplate {
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      description: record.description,
      category: record.category,
      version: record.version,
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
