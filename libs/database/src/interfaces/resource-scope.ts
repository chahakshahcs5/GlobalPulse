import type { ResourceVisibility } from '@ai-news/schemas';

export interface ResourceAccessScope {
  organizationId?: string;
  userId?: string;
  isAdmin?: boolean;
}

export function normalizeRecordVisibility(
  visibility: ResourceVisibility | undefined,
  shared: boolean | undefined,
  fallback: ResourceVisibility = 'organization'
): ResourceVisibility {
  if (visibility === 'private' || visibility === 'organization' || visibility === 'public') {
    return visibility;
  }
  if (shared === true) return 'public';
  if (shared === false) return 'organization';
  return fallback;
}

export function canReadScopedRecord(
  record: {
    visibility?: ResourceVisibility;
    shared?: boolean;
    organizationId?: string;
    createdBy?: string;
  },
  scope?: string | ResourceAccessScope
): boolean {
  if (!scope) return true;
  const ctx: ResourceAccessScope = typeof scope === 'string' ? { organizationId: scope } : scope;
  const vis = normalizeRecordVisibility(record.visibility, record.shared, 'organization');

  if (vis === 'public') return true;
  if (vis === 'private') {
    if (ctx.userId && record.createdBy) {
      return record.createdBy === ctx.userId;
    }
    return false;
  }
  if (!ctx.organizationId || !record.organizationId) return true;
  return record.organizationId === ctx.organizationId;
}

export function canMutateScopedRecord(
  record: {
    visibility?: ResourceVisibility;
    shared?: boolean;
    organizationId?: string;
    createdBy?: string;
  },
  scope?: ResourceAccessScope
): boolean {
  if (!scope) return true;
  const vis = normalizeRecordVisibility(record.visibility, record.shared, 'organization');
  if (vis === 'private') {
    return Boolean(scope.userId && record.createdBy === scope.userId);
  }
  if (
    record.organizationId &&
    scope.organizationId &&
    record.organizationId !== scope.organizationId
  ) {
    return false;
  }
  if (scope.userId && record.createdBy) {
    if (record.createdBy === scope.userId) return true;
    return Boolean(
      scope.isAdmin && (!record.organizationId || record.organizationId === scope.organizationId)
    );
  }
  if (!scope.userId && scope.organizationId && vis === 'organization') {
    return !record.organizationId || record.organizationId === scope.organizationId;
  }
  return Boolean(scope.isAdmin);
}

export function prismaVisibilityWhere(
  scope?: string | ResourceAccessScope
): Record<string, unknown> {
  if (!scope) return {};
  const ctx: ResourceAccessScope = typeof scope === 'string' ? { organizationId: scope } : scope;
  const clauses: Array<Record<string, unknown>> = [{ visibility: 'public' }];
  if (ctx.organizationId) {
    clauses.push({ visibility: 'organization', organizationId: ctx.organizationId });
  }
  if (ctx.userId) {
    clauses.push({ visibility: 'private', createdBy: ctx.userId });
  }
  return { OR: clauses };
}
