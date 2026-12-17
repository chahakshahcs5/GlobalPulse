import type {
  CustomBlockCategory,
  CustomBlockField,
  CustomBlockRenderSpec,
  ResourceVisibility,
} from '@ai-news/schemas';
import { prismaVisibilityWhere, type ResourceAccessScope } from '../../interfaces/resource-scope';
import type {
  CustomBlockRecord,
  ICustomBlockRepository,
} from '../../interfaces/custom-block.repository';

interface PrismaCustomBlockRow {
  id: string;
  blockType: string;
  name: string;
  description: string;
  category: string;
  visibility: string;
  organizationId?: string | null;
  createdBy: string;
  version: number;
  fields: unknown;
  defaultData: unknown;
  renderSpec: unknown;
  recommendedFor?: string[] | null;
  createdAt: Date;
  updatedAt: Date;
}

export class PrismaCustomBlockRepository implements ICustomBlockRepository {
  constructor(private readonly prismaGetter: () => Record<string, unknown>) {}

  private get prisma(): Record<string, unknown> {
    return this.prismaGetter();
  }

  private get client():
    | {
        findMany: (args: {
          where?: Record<string, unknown>;
          orderBy?: Record<string, unknown> | Record<string, unknown>[];
        }) => Promise<PrismaCustomBlockRow[]>;
        findFirst: (args: {
          where: Record<string, unknown>;
        }) => Promise<PrismaCustomBlockRow | null>;
        create: (args: { data: Record<string, unknown> }) => Promise<PrismaCustomBlockRow>;
        update: (args: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => Promise<PrismaCustomBlockRow>;
        delete: (args: { where: Record<string, unknown> }) => Promise<PrismaCustomBlockRow>;
      }
    | undefined {
    return (this.prisma as Record<string, unknown>)?.customBlock as typeof this.client;
  }

  private mapRow(row: PrismaCustomBlockRow): CustomBlockRecord {
    const vis =
      row.visibility === 'public' ||
      row.visibility === 'organization' ||
      row.visibility === 'private'
        ? (row.visibility as ResourceVisibility)
        : 'private';

    return {
      id: row.id,
      blockType: row.blockType,
      name: row.name,
      description: row.description ?? '',
      category: (row.category as CustomBlockCategory) ?? 'specialized',
      visibility: vis,
      organizationId: row.organizationId ?? undefined,
      createdBy: row.createdBy,
      version: row.version ?? 1,
      fields: Array.isArray(row.fields) ? (row.fields as CustomBlockField[]) : [],
      defaultData:
        row.defaultData && typeof row.defaultData === 'object' && !Array.isArray(row.defaultData)
          ? (row.defaultData as Record<string, unknown>)
          : {},
      renderSpec: row.renderSpec as CustomBlockRenderSpec,
      recommendedFor: Array.isArray(row.recommendedFor) ? row.recommendedFor : undefined,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt ?? ''),
      updatedAt:
        row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt ?? ''),
    };
  }

  async list(
    category?: string,
    scope?: string | ResourceAccessScope
  ): Promise<CustomBlockRecord[]> {
    if (!this.client) return [];
    try {
      const rows = await this.client.findMany({
        where: {
          ...(category ? { category } : {}),
          ...prismaVisibilityWhere(scope),
        },
        orderBy: [{ name: 'asc' }],
      });
      return rows.map((row) => this.mapRow(row));
    } catch {
      return [];
    }
  }

  async findByIdOrType(
    idOrType: string,
    scope?: string | ResourceAccessScope
  ): Promise<CustomBlockRecord | null> {
    if (!this.client) return null;
    try {
      const rows = await this.client.findMany({
        where: {
          AND: [{ OR: [{ id: idOrType }, { blockType: idOrType }] }, prismaVisibilityWhere(scope)],
        },
      });
      if (rows.length === 0) return null;
      const userId = typeof scope === 'object' ? scope.userId : undefined;
      const preferred =
        rows.find((r) => r.id === idOrType) ??
        (userId ? rows.find((r) => r.createdBy === userId) : undefined) ??
        rows[0];
      return this.mapRow(preferred);
    } catch {
      return null;
    }
  }

  async create(block: CustomBlockRecord): Promise<CustomBlockRecord> {
    if (!this.client) return structuredClone(block);
    try {
      const row = await this.client.create({
        data: {
          id: block.id,
          blockType: block.blockType,
          name: block.name,
          description: block.description,
          category: block.category,
          visibility: block.visibility,
          organizationId: block.organizationId ?? null,
          createdBy: block.createdBy,
          version: block.version,
          fields: block.fields,
          defaultData: block.defaultData,
          renderSpec: block.renderSpec,
          recommendedFor: block.recommendedFor ?? [],
          createdAt: new Date(block.createdAt),
          updatedAt: new Date(block.updatedAt),
        },
      });
      return this.mapRow(row);
    } catch {
      return structuredClone(block);
    }
  }

  async update(block: CustomBlockRecord): Promise<CustomBlockRecord> {
    if (!this.client) return structuredClone(block);
    try {
      const row = await this.client.update({
        where: { id: block.id },
        data: {
          name: block.name,
          description: block.description,
          category: block.category,
          visibility: block.visibility,
          version: block.version,
          fields: block.fields,
          defaultData: block.defaultData,
          renderSpec: block.renderSpec,
          recommendedFor: block.recommendedFor ?? [],
          updatedAt: new Date(block.updatedAt),
        },
      });
      return this.mapRow(row);
    } catch {
      return structuredClone(block);
    }
  }

  async delete(id: string, scope?: string | ResourceAccessScope): Promise<boolean> {
    if (!this.client) return false;
    try {
      const existing = await this.client.findFirst({
        where: { AND: [{ id }, prismaVisibilityWhere(scope)] },
      });
      if (!existing) return false;
      await this.client.delete({ where: { id } });
      return true;
    } catch {
      return false;
    }
  }
}
