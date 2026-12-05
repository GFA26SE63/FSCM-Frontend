/**
 * Retailers via GraphQL `entities.retailers` (HotChocolate cursor pagination).
 *
 * Fields confirmed safe from the Retailer domain entity (FSCM-Backend
 * src/FSCM.Domain/Entities/Retailer.cs — generic entities.retailers resolver,
 * src/FSCM.API/GraphQL/EntityQuery.cs):
 *   id, code, name, address, status, retailerType, creditTermDays, creditLimit,
 *   forecastRevenue, regionId, createdAt, updatedAt
 *
 * Server-side search matches code, name, address and linked account phone without case sensitivity.
 *
 * Account phone numbers are fetched through scoped retailer profiles for the current page.
 *
 * HC0047: first/last must be literals in the query string, not variables.
 * HC0078: invalid/expired cursor returns code HC0078.
 */

import { graphql } from '@/shared/api/graphql';
import { ApiError } from '@/shared/api/errors';
import type { PageInfo } from '@/shared/pagination/types';

export const RETAILERS_PAGE_SIZES = [10, 20, 50] as const;
export type RetailersPageSize = (typeof RETAILERS_PAGE_SIZES)[number];

/**
 * Sortable columns for the Retailers list.
 * Keys match DataTable column keys; values are GraphQL field names on the Retailer entity.
 * Kept to identity-like text fields, matching the Products/Orders pattern.
 */
export const RETAILERS_SORT_MAP = {
  code: 'code',
  name: 'name',
} as const;
export type RetailerSortField = keyof typeof RETAILERS_SORT_MAP;
export const RETAILERS_SORTABLE_FIELDS = Object.keys(RETAILERS_SORT_MAP) as readonly RetailerSortField[];
export const RETAILERS_DEFAULT_SORT = { field: 'code', direction: 'desc' } as const;

export function isRetailerSortField(field: string): field is RetailerSortField {
  return Object.prototype.hasOwnProperty.call(RETAILERS_SORT_MAP, field);
}

export interface RetailersPageQuery {
  size: RetailersPageSize;
  after?: string;
  before?: string;
  status?: string;
  retailerType?: string;
  search?: string;
  /** User-selected sort. Default when absent: code DESC, id DESC. */
  sort?: { field: RetailerSortField; direction: 'asc' | 'desc' };
}

/** List-screen row — intentionally narrower than the full `Retailer` detail DTO (see file header). */
export interface RetailerListRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  status: string;
  retailerType: string;
  creditTermDays: number;
  creditLimit: number;
  forecastRevenue: number | null;
  regionId: string;
  createdAt: string;
  updatedAt: string;
  phone: string | null;
  declaredByName: string | null;
  responsibleSalesName: string | null;
}

interface RawRetailerNode {
  id: string;
  code: string;
  name: string;
  address: string | null;
  status: string;
  retailerType: string;
  creditTermDays: number;
  creditLimit: number;
  forecastRevenue: number | null;
  regionId: string;
  createdAt: string;
  updatedAt: string;
}

interface RetailersConnection {
  totalCount?: number;
  pageInfo?: {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    startCursor: string | null;
    endCursor: string | null;
  };
  nodes?: RawRetailerNode[] | null;
}

function mapNode(n: RawRetailerNode): RetailerListRow {
  return {
    id: n.id,
    code: n.code,
    name: n.name,
    address: n.address,
    status: n.status,
    retailerType: n.retailerType,
    creditTermDays: n.creditTermDays,
    creditLimit: n.creditLimit,
    forecastRevenue: n.forecastRevenue,
    regionId: n.regionId,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    phone: null,
    declaredByName: null,
    responsibleSalesName: null,
  };
}

function buildOrderClause(sort?: RetailersPageQuery['sort']): string {
  const active = sort && isRetailerSortField(sort.field) ? sort : RETAILERS_DEFAULT_SORT;
  const direction = active.direction === 'asc' ? 'ASC' : 'DESC';
  return `order: [{ ${RETAILERS_SORT_MAP[active.field]}: ${direction} }, { id: DESC }]`;
}

function buildFilter(q: RetailersPageQuery): {
  conditions: string[];
  declarations: string[];
  variables: Record<string, unknown>;
} {
  const conditions: string[] = [];
  const declarations: string[] = [];
  const variables: Record<string, unknown> = {};

  if (q.status) {
    conditions.push('{ status: { eq: $status } }');
    declarations.push('$status: String!');
    variables.status = q.status;
  }

  if (q.retailerType) {
    conditions.push('{ retailerType: { eq: $retailerType } }');
    declarations.push('$retailerType: String!');
    variables.retailerType = q.retailerType;
  }

  if (q.search) {
    declarations.push('$search: String!');
    variables.search = q.search;
  }

  return { conditions, declarations, variables };
}

const whereOf = (conditions: string[]) =>
  conditions.length ? `where: { and: [${conditions.join(', ')}] }` : '';

export function buildRetailersPageQuery(q: RetailersPageQuery): {
  query: string;
  variables: Record<string, unknown>;
} {
  if (!RETAILERS_PAGE_SIZES.includes(q.size)) throw new Error('invalid page size');

  const { conditions, declarations, variables } = buildFilter(q);
  const backward = !!q.before;
  const paging = backward
    ? `last: ${q.size}, before: $before`
    : `first: ${q.size}${q.after ? ', after: $after' : ''}`;

  if (backward) {
    declarations.push('$before: String!');
    variables.before = q.before;
  } else if (q.after) {
    declarations.push('$after: String!');
    variables.after = q.after;
  }

  const order = buildOrderClause(q.sort);
  const searchArg = q.search ? 'search: $search' : '';
  const decl = declarations.length ? `(${declarations.join(', ')})` : '';

  const query = `query RetailersPage${decl} {
  entities {
    page: retailers(${[paging, whereOf(conditions), searchArg, order].filter(Boolean).join(', ')}) {
      totalCount
      pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
      nodes {
        id code name address status retailerType
        creditTermDays creditLimit forecastRevenue
        regionId createdAt updatedAt
      }
    }
  }
}`;

  return { query, variables };
}

export interface RetailersPage {
  rows: RetailerListRow[];
  totalCount: number;
  pageInfo: PageInfo;
}

function friendlyError(err: unknown): unknown {
  if (!(err instanceof ApiError)) return err;
  if (err.status === 401 || err.status === 403) return err;
  if (err.status === 400 && err.code === 'HC0078') {
    return new ApiError(
      400,
      'Trang không hợp lệ',
      'Trang đã chọn không còn hợp lệ. Hãy quay về trang đầu.',
      err.code,
    );
  }
  if (err.status === 400) {
    return new ApiError(
      400,
      'Không tải được dữ liệu',
      'Không tải được danh sách điểm bán. Vui lòng thử lại.',
      err.code,
    );
  }
  return err;
}

export async function fetchRetailersPage(q: RetailersPageQuery): Promise<RetailersPage> {
  try {
    const { query, variables } = buildRetailersPageQuery(q);
    const data = await graphql<{ entities: { page: RetailersConnection } }>(query, variables);
    const page = data.entities?.page;
    if (
      !page ||
      typeof page.totalCount !== 'number' ||
      !page.pageInfo ||
      !Array.isArray(page.nodes)
    ) {
      throw new ApiError(502, 'Không tải được dữ liệu', 'Phản hồi điểm bán thiếu thông tin phân trang.');
    }
    const rows = page.nodes.map(mapNode);
    if (rows.length > 0) {
      const profiles = await graphql<{ entities: { retailerProfiles: {
        items: { id: string; userAccountId: string | null; phone: string | null; declaredByName: string | null; responsibleSalesName: string | null }[];
      } } }>(`query RetailerPhonesForPage($ids: [UUID!]) {
        entities {
          retailerProfiles(ids: $ids, page: 1, pageSize: 50) {
            items { id userAccountId phone declaredByName responsibleSalesName }
          }
        }
      }`, { ids: rows.map(row => row.id) });
      const profileRows = profiles.entities?.retailerProfiles?.items;
      if (!Array.isArray(profileRows)) {
        throw new ApiError(502, 'Không tải được dữ liệu', 'Phản hồi hồ sơ nhà bán lẻ không hợp lệ.');
      }
      const phoneByRetailer = new Map(profileRows.map(profile => [profile.id, profile.userAccountId ? profile.phone : null]));
      for (const row of rows) row.phone = phoneByRetailer.get(row.id) ?? null;
      const profilesById = new Map(profileRows.map(profile => [profile.id, profile]));
      for (const row of rows) {
        row.declaredByName = profilesById.get(row.id)?.declaredByName ?? null;
        row.responsibleSalesName = profilesById.get(row.id)?.responsibleSalesName ?? null;
      }
    }
    return {
      rows,
      totalCount: page.totalCount,
      pageInfo: page.pageInfo as PageInfo,
    };
  } catch (err) {
    throw friendlyError(err);
  }
}
