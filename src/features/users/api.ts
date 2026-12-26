import { ApiError } from '@/shared/api/errors';
import { http, post, put } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import type {
  CreatedUser,
  CreateUserInput,
  IdentityProvider,
  ScopeConnection,
  ScopeKind,
  ScopeOption,
  UpdateUserInput,
  User,
  UserDetail,
  UserFilters,
  UserPage,
  UserRole,
  UserAuditPage,
} from './types';
import { assertCreatableRole } from './userPolicy';

const scopePageSize = 20;

// Only request history metadata. Raw old/new JSON can contain contact details
// or authentication data and must not enter the table or its query cache.
const userAuditQuery = (pageSize: number) => `
  query UserAuditHistory($userId: UUID!, $after: String) {
    entities {
      auditLogs(
        first: ${pageSize}
        after: $after
        where: { entityName: { eq: "UserAccount" }, entityId: { eq: $userId } }
        order: [{ createdAt: DESC }, { id: DESC }]
      ) {
        totalCount
        nodes { id userAccountId action reason createdAt }
        pageInfo { endCursor hasNextPage }
      }
    }
  }
`;

interface RetailerOptionsPage {
  items: ScopeOption[];
  totalCount: number;
}

interface RawUserItem {
  id?: string;
  userId?: string;
  email?: string;
  phone?: string;
  loginName?: string;
  fullName?: string;
  name?: string;
  role?: UserRole;
  isActive?: boolean;
  lockedUntil?: string | null;
  status?: string;
  identityProvider?: IdentityProvider;
  createdAt?: string;
  updatedAt?: string;
}

interface RawUserPage {
  items?: RawUserItem[];
  page?: number;
  pageSize?: number;
  size?: number;
  totalCount?: number;
  total?: number;
}

function normalizeUser(u: RawUserItem): User {
  return {
    id: String(u.id ?? u.userId ?? ''),
    email: String(u.email ?? u.loginName ?? ''),
    phone: String(u.phone ?? ''),
    fullName: String(u.fullName ?? u.name ?? u.email ?? ''),
    role: (u.role ?? 'Sales') as UserRole,
    isActive: typeof u.isActive === 'boolean' ? u.isActive : u.status === 'Active',
    lockedUntil: u.lockedUntil,
    identityProvider: (u.identityProvider ?? 'Local') as IdentityProvider,
    createdAt: u.createdAt ?? new Date().toISOString(),
    updatedAt: u.updatedAt ?? new Date().toISOString(),
  };
}

function normalizeUserPage(raw: RawUserPage | RawUserItem[] | null | undefined, filters: UserFilters): UserPage {
  if (Array.isArray(raw)) {
    return {
      items: raw.map(normalizeUser),
      page: filters.page,
      pageSize: filters.pageSize,
      totalCount: raw.length,
    };
  }
  const items = Array.isArray(raw?.items) ? raw.items.map(normalizeUser) : [];
  return {
    items,
    page: Number(raw?.page) || filters.page,
    pageSize: Number(raw?.pageSize ?? raw?.size) || filters.pageSize,
    totalCount: Number(raw?.totalCount ?? raw?.total) || items.length,
  };
}

export const userApi = {
  list: async (filters: UserFilters): Promise<UserPage> => {
    const variables = { search: filters.search.trim() || undefined, role: filters.role || undefined, isActive: filters.activity === '' ? undefined : filters.activity === 'active', temporarilyLocked: filters.temporarilyLocked, page: filters.page, pageSize: filters.pageSize, sort: filters.sort };
    const data = await graphql<{ entities: { userReads: RawUserPage } }>(`query UserReads($search: String, $role: String, $isActive: Boolean, $temporarilyLocked: Boolean, $page: Int!, $pageSize: Int!, $sort: String!) { entities { userReads(search: $search, role: $role, isActive: $isActive, temporarilyLocked: $temporarilyLocked, page: $page, pageSize: $pageSize, sort: $sort) { items { id email phone fullName role isActive identityProvider createdAt updatedAt lockedUntil } page pageSize totalCount } } }`, variables);
    const raw = data.entities.userReads;
    return normalizeUserPage(raw, filters);
  },

  get: async (id: string): Promise<UserDetail> => {
    const data = await graphql<{ entities: { userRead: UserDetail & { roleCode?: string } } }>(
      `query User($id: UUID!) { entities { userRead(id: $id) {
        id email fullName role roleCode roleDefinitionId isActive mustChangePassword lockedUntil
        scope { warehouseIds regionIds salesGroupIds retailerIds }
      } } }`, { id });
    const user = data.entities.userRead;
    return { ...user, businessRole: user.role, role: user.roleCode ?? user.role };
  },

  audit: async (userId: string, after: string | null, pageSize = 20): Promise<UserAuditPage> => {
    if (![10, 20, 50].includes(pageSize)) throw new ApiError(400, 'Số dòng lịch sử mỗi trang phải là 10, 20 hoặc 50.');
    const data = await graphql<{ entities: { auditLogs: UserAuditPage } }>(
      userAuditQuery(pageSize), { userId, after },
    );
    const page = data.entities?.auditLogs;
    if (!page || !Number.isInteger(page.totalCount) || page.totalCount < 0 || !Array.isArray(page.nodes) || !page.pageInfo ||
        typeof page.pageInfo.hasNextPage !== 'boolean' ||
        (page.pageInfo.hasNextPage && !page.pageInfo.endCursor)) {
      throw new ApiError(502, 'Phản hồi lịch sử tài khoản không hợp lệ.');
    }
    const ids = [...new Set(page.nodes.flatMap(entry => entry.userAccountId ? [entry.userAccountId] : []))];
    if (!ids.length) return page;
    const actors = await graphql<{ entities: { userAccounts: { nodes: { id: string; fullName: string }[] } } }>(`
      query UserAuditActors($ids: [UUID!]!) {
        entities { userAccounts(first: ${pageSize}, where: { id: { in: $ids } }) { nodes { id fullName } } }
      }`, { ids });
    const names = new Map(actors.entities.userAccounts.nodes.map(actor => [actor.id, actor.fullName]));
    return { ...page, nodes: page.nodes.map(entry => ({
      ...entry, actorName: entry.userAccountId ? names.get(entry.userAccountId) ?? null : null,
    })) };
  },

  async create(
    input: CreateUserInput,
  ): Promise<CreatedUser> {
    assertCreatableRole(input.role);

    return post<CreatedUser>('/users', {
      email: input.email,
      fullName: input.fullName,
      role: input.role,
      phone: input.phone,
      password: input.password.trim(),
    });
  },

  update: ({
    id,
    email,
    fullName,
  }: UpdateUserInput) =>
    put<UserDetail>(
      `/users/${encodeURIComponent(id)}`,
      {
        email,
        fullName,
      },
    ),

  async setStatus(input: { id: string; isActive: boolean; reason?: string }) {
    await http.patch(
      `/users/${encodeURIComponent(input.id)}/status`,
      { isActive: input.isActive, reason: input.reason },
    );
  },

  async assignRole(id: string, role: string): Promise<void> {
    assertCreatableRole(role);
    await http.patch(`/users/${encodeURIComponent(id)}/role`, { role });
  },

  async unlockLogin(input: { id: string; reason: string; expectedLockedUntil: string }) {
    await post(`/users/${encodeURIComponent(input.id)}/login-lockout/unlock`, {
      reason: input.reason, expectedLockedUntil: input.expectedLockedUntil,
    });
  },

  async scopeOptions(
    kind: ScopeKind,
    search: string,
    after: string | null,
  ): Promise<ScopeConnection> {
    // The retailer resolver uses numbered pages behind the picker cursor.
    const page = after === null ? 1 : Number(after);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new ApiError(400, 'Trang phân quyền không hợp lệ.');
    }

    let nodes: ScopeOption[];
    let hasNextPage: boolean;

    if (kind === 'retailers') {
      const data = await graphql<{ entities: { retailerProfiles: RetailerOptionsPage } }>(`
        query RetailerScopeOptions($search: String, $page: Int!) {
          entities { retailerProfiles(status: "Active", search: $search, page: $page, pageSize: ${scopePageSize}) {
            totalCount items { id code name }
          } }
        }
      `, { search: search.trim() || undefined, page });
      const result = data.entities.retailerProfiles;
      nodes = result.items;
      hasNextPage = page * scopePageSize < result.totalCount;
    } else {
      const result = await loadDirectoryScopeOptions(kind);
      const term = search.trim().toLocaleLowerCase('vi-VN');
      const matching = result.filter((item) =>
        !term ||
        item.name.toLocaleLowerCase('vi-VN').includes(term) ||
        item.code.toLocaleLowerCase('vi-VN').includes(term),
      );
      const offset = (page - 1) * scopePageSize;
      nodes = matching.slice(offset, offset + scopePageSize);
      hasNextPage = offset + scopePageSize < matching.length;
    }

    return {
      nodes,
      pageInfo: {
        endCursor: hasNextPage ? String(page + 1) : null,
        hasNextPage,
      },
    };
  },

  async changeScope(input: {
    userId: string;
    kind: ScopeKind;
    scopeId: string;
    remove: boolean;
  }) {
    const path =
      `/users/${encodeURIComponent(input.userId)}` +
      `/scope/${input.kind}/${encodeURIComponent(input.scopeId)}`;

    if (input.remove) {
      await http.delete(path);
    } else {
      await http.put(path);
    }
  },
};

async function loadDirectoryScopeOptions(kind: Exclude<ScopeKind, 'retailers'>): Promise<ScopeOption[]> {
  if (kind === 'warehouses') {
    const data = await graphql<{ entities: { warehouseProfiles: ScopeOption[] } }>(
      'query WarehouseScopeOptions { entities { warehouseProfiles { id code name } } }',
    );
    return data.entities.warehouseProfiles;
  }
  if (kind === 'regions') {
    const data = await graphql<{ regionReads: ScopeOption[] }>(
      'query RegionScopeOptions { regionReads(includeInactive: false) { id code name } }',
    );
    return data.regionReads;
  }
  const data = await graphql<{ salesGroupReads: ScopeOption[] }>(
    'query GroupScopeOptions { salesGroupReads(includeInactive: false) { id code name } }',
  );
  return data.salesGroupReads;
}

export async function getAssignmentNames(
  kind: ScopeKind,
  ids: string[],
): Promise<ScopeOption[]> {
  const unique = [...new Set(ids)];
  const field = kind === 'sales-groups' ? 'salesGroups' : kind;
  const rows = new Map<string, ScopeOption>();
  for (let offset = 0; offset < unique.length; offset += 100) {
    const batch = unique.slice(offset, offset + 100);
    let after: string | null = null;
    const cursors = new Set<string>();
    for (;;) {
      const data: { entities: Record<string, ScopeConnection> } = await graphql(`
        query AssignmentNames($ids: [UUID!]!, $after: String) { entities {
          ${field}(first: 100, after: $after, where: { id: { in: $ids } }, order: [{ id: ASC }]) {
            nodes { id code name } pageInfo { hasNextPage endCursor }
          }
        } }`, { ids: batch, after });
      const page = data.entities?.[field];
      if (!Array.isArray(page?.nodes) || !page.pageInfo) throw new ApiError(502, 'Không tải được tên phân công.');
      for (const row of page.nodes) {
        if (!batch.includes(row.id) || rows.has(row.id)) throw new ApiError(502, 'Dữ liệu phân công không khớp.');
        rows.set(row.id, row);
      }
      if (!page.pageInfo.hasNextPage) break;
      const next = page.pageInfo.endCursor;
      if (!next || cursors.has(next)) throw new ApiError(502, 'Phân trang phân công không hợp lệ.');
      cursors.add(next); after = next;
    }
  }
  return unique.map(id => {
    const row = rows.get(id);
    if (!row) throw new ApiError(502, 'Không tải đầy đủ tên phân công.');
    return row;
  });
}
