import type {
  BlockTemplateCanvas,
  BlockTemplateCategory,
  BlockTemplateSlot,
  TemplateVariable,
} from '@ai-news/schemas';
import type {
  BlockTemplateRecord,
  IBlockTemplateRepository,
} from '../../interfaces/block-template.repository';

interface PrismaBlockTemplateRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  version: number;
  shared: boolean;
  organizationId?: string | null;
  createdBy?: string | null;
  canvas: unknown;
  variables: unknown;
  blocks: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export class PrismaBlockTemplateRepository implements IBlockTemplateRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get prisma(): Record<string, unknown> {
    return this.prismaGetter();
  }

  private get templateClient():
    | {
        findMany: (args: {
          where?: Record<string, unknown>;
          orderBy?: Record<string, unknown> | Record<string, unknown>[];
        }) => Promise<PrismaBlockTemplateRow[]>;
        findFirst: (args: {
          where: Record<string, unknown>;
        }) => Promise<PrismaBlockTemplateRow | null>;
        create: (args: { data: Record<string, unknown> }) => Promise<PrismaBlockTemplateRow>;
        update: (args: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => Promise<PrismaBlockTemplateRow>;
        delete: (args: { where: Record<string, unknown> }) => Promise<PrismaBlockTemplateRow>;
      }
    | undefined {
    return (this.prisma as Record<string, unknown>)?.blockTemplate as typeof this.templateClient;
  }

  private mapTemplate(row: PrismaBlockTemplateRow): BlockTemplateRecord {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description ?? '',
      category: (row.category as BlockTemplateCategory) ?? 'custom',
      version: row.version ?? 1,
      shared: row.shared ?? true,
      organizationId: row.organizationId ?? undefined,
      createdBy: row.createdBy ?? undefined,
      canvas: row.canvas as BlockTemplateCanvas,
      variables: Array.isArray(row.variables) ? (row.variables as TemplateVariable[]) : [],
      blocks: Array.isArray(row.blocks) ? (row.blocks as BlockTemplateSlot[]) : [],
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt ?? ''),
      updatedAt:
        row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt ?? ''),
    };
  }

  private visibleWhere(organizationId?: string): Record<string, unknown> {
    if (!organizationId) return {};
    return {
      OR: [{ shared: true }, { organizationId }],
    };
  }

  async list(category?: string, organizationId?: string): Promise<BlockTemplateRecord[]> {
    if (!this.templateClient) return [];
    try {
      const rows = await this.templateClient.findMany({
        where: {
          ...(category ? { category } : {}),
          ...this.visibleWhere(organizationId),
        },
        orderBy: [{ name: 'asc' }],
      });
      return rows.map((row) => this.mapTemplate(row));
    } catch {
      return [];
    }
  }

  async findById(idOrSlug: string, organizationId?: string): Promise<BlockTemplateRecord | null> {
    if (!this.templateClient) return null;
    try {
      const row = await this.templateClient.findFirst({
        where: {
          AND: [{ OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, this.visibleWhere(organizationId)],
        },
      });
      return row ? this.mapTemplate(row) : null;
    } catch {
      return null;
    }
  }

  async create(template: BlockTemplateRecord): Promise<BlockTemplateRecord> {
    if (!this.templateClient) return structuredClone(template);
    try {
      const row = await this.templateClient.create({
        data: {
          id: template.id,
          slug: template.slug,
          name: template.name,
          description: template.description,
          category: template.category,
          version: template.version,
          shared: template.shared,
          organizationId: template.organizationId ?? null,
          createdBy: template.createdBy ?? null,
          canvas: template.canvas,
          variables: template.variables,
          blocks: template.blocks,
          createdAt: new Date(template.createdAt),
          updatedAt: new Date(template.updatedAt),
        },
      });
      return this.mapTemplate(row);
    } catch {
      return structuredClone(template);
    }
  }

  async update(template: BlockTemplateRecord): Promise<BlockTemplateRecord> {
    if (!this.templateClient) return structuredClone(template);
    try {
      const row = await this.templateClient.update({
        where: { id: template.id },
        data: {
          slug: template.slug,
          name: template.name,
          description: template.description,
          category: template.category,
          version: template.version,
          shared: template.shared,
          canvas: template.canvas,
          variables: template.variables,
          blocks: template.blocks,
          updatedAt: new Date(template.updatedAt),
        },
      });
      return this.mapTemplate(row);
    } catch {
      return structuredClone(template);
    }
  }

  async delete(id: string, organizationId?: string): Promise<boolean> {
    if (!this.templateClient) return false;
    try {
      const existing = await this.templateClient.findFirst({
        where: { id, ...this.visibleWhere(organizationId) },
      });
      if (!existing) return false;
      await this.templateClient.delete({ where: { id } });
      return true;
    } catch {
      return false;
    }
  }
}
