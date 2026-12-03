import { loadPromotionsReport } from '@/features/reports/reportsGraphql';
import { post, put } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import type { CategoryOption, ProductOption, PromoDetail, PromoInput, PromoSummary, RetailerOption } from './types';

async function entityOptions<T extends { id: string }>(field: 'products' | 'productCategories', selection: string, ids?: string[]): Promise<T[]> {
  const unique = ids ? [...new Set(ids)] : undefined;
  if (unique?.length === 0) return [];
  const groups = unique ? Array.from({ length: Math.ceil(unique.length / 100) }, (_, i) => unique.slice(i * 100, (i + 1) * 100)) : [undefined];
  const rows: T[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    let after: string | null = null;
    const cursors = new Set<string>();
    for (;;) {
      const data: { entities: Record<string, { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }> } = await graphql(`
        query PromotionOptions($after: String${group ? ', $ids: [UUID!]!' : ''}) { entities {
          ${field}(first: 100, after: $after, ${group ? 'where: { id: { in: $ids } },' : ''} order: [{ id: ASC }]) {
            nodes { ${selection} } pageInfo { hasNextPage endCursor }
          }
        } }`, { after, ...(group ? { ids: group } : {}) });
      const page = data.entities?.[field];
      if (!Array.isArray(page?.nodes) || !page.pageInfo) throw new Error('Danh sách không hợp lệ. Vui lòng tải lại.');
      for (const row of page.nodes) {
        if (!row.id || seen.has(row.id) || (group && !group.includes(row.id))) throw new Error('Danh sách thay đổi khi tải. Vui lòng tải lại.');
        seen.add(row.id); rows.push(row);
      }
      if (!page.pageInfo.hasNextPage) break;
      const next = page.pageInfo.endCursor;
      if (!next || cursors.has(next)) throw new Error('Chưa tải đủ danh sách. Vui lòng tải lại.');
      cursors.add(next); after = next;
    }
  }
  if (unique?.some(id => !seen.has(id))) throw new Error('Không tải được đầy đủ mục đã chọn.');
  return rows;
}

async function products(ids?: string[]): Promise<ProductOption[]> {
  const rows = await entityOptions<ProductOption & { productCategoryId?: string }>('products', 'id sku name status unit productCategoryId', ids);
  const categoryIds = [...new Set(rows.flatMap(row => row.productCategoryId ? [row.productCategoryId] : []))];
  const categories = await entityOptions<CategoryOption>('productCategories', 'id code name', categoryIds);
  const byId = new Map(categories.map(c => [c.id, c]));
  return rows.map(row => ({ ...row, categoryCode: byId.get(row.productCategoryId ?? '')?.code, categoryName: byId.get(row.productCategoryId ?? '')?.name }));
}

async function retailers(ids?: string[], status?: string): Promise<RetailerOption[]> {
  const unique = ids ? [...new Set(ids)] : undefined;
  if (unique?.length === 0) return [];
  const groups = unique ? Array.from({ length: Math.ceil(unique.length / 100) }, (_, i) => unique.slice(i * 100, (i + 1) * 100)) : [undefined];
  const rows: RetailerOption[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (let page = 1; ; page++) {
      const data = await graphql<{ entities: { retailerProfiles: { items: RetailerOption[]; totalCount: number } } }>(`
        query PromotionRetailers($ids: [UUID!], $status: String, $page: Int!) { entities {
          retailerProfiles(ids: $ids, status: $status, page: $page, pageSize: 100) {
            items { id code name status contactName phone email address salesGroupCode creditTermDays } totalCount
          }
        } }`, { ids: group ?? null, status: status ?? null, page });
      const result = data.entities?.retailerProfiles;
      if (!Array.isArray(result?.items) || !Number.isInteger(result.totalCount)) throw new Error('Danh sách không hợp lệ. Vui lòng tải lại.');
      for (const row of result.items) {
        if (!row.id || seen.has(row.id) || (group && !group.includes(row.id))) throw new Error('Danh sách thay đổi khi tải. Vui lòng tải lại.');
        seen.add(row.id); rows.push(row);
      }
      if (page * 100 >= result.totalCount) break;
      if (!result.items.length) throw new Error('Chưa tải đủ danh sách. Vui lòng tải lại.');
    }
  }
  if (unique?.some(id => !seen.has(id))) throw new Error('Không tải được đầy đủ mục đã chọn.');
  return rows;
}
/** Scoped GraphQL lookups retain exact selected IDs and follow complete pagination. */
export const promoApi = {
  list: async () => {
    const data = await graphql<{ entities: { promotionReads: PromoSummary[] } }>(`
      query PromotionReads($includeInactive: Boolean!) {
        entities {
          promotionReads(includeInactive: $includeInactive) {
            id code name promotionType minimumQuantity discountPercent
            startAt endAt isActive
          }
        }
      }
    `, { includeInactive: true });
    return data.entities.promotionReads;
  },
  get: (id: string) => graphql<{ promotionRead: PromoDetail }>(`query PromotionRead($id: UUID!) { promotionRead(id: $id) { id code name promotionType minimumQuantity discountPercent startAt endAt isActive createdByUserId createdAt updatedAt isDraft productIds categoryIds retailerIds campaignMode productRules { productId minimumQuantity discountPercent } } }`, { id }).then(data => data.promotionRead),
  create: async (input: PromoInput): Promise<PromoDetail> => {
    const saved = await post<PromoDetail[]>('/promotions/campaigns', input);
    if (saved.length === 0) throw new Error('Máy chủ chưa xác nhận chương trình khuyến mãi.');
    return saved[0];
  },
  updateDraft: (draft: PromoDetail, input: PromoInput) => put<PromoDetail>(`/promotions/${draft.id}/draft`, {
    ...input, expectedUpdatedAt: draft.updatedAt,
  }),
  /** The server calls it deactivate; the screen says "tạm dừng", which is what it means. */
  pause: (id: string) => post<PromoDetail>(`/promotions/${id}/deactivate`),
  activate: (id: string) => post<PromoDetail>(`/promotions/${id}/activate`),
  products: () => products(),
  categories: () => entityOptions<CategoryOption>('productCategories', 'id code name'),
  retailers: () => retailers(),
  appliedProducts: (promotion: PromoDetail) => products(
    [...promotion.productIds, ...(promotion.productRules ?? []).map(rule => rule.productId)]),
  appliedRetailers: (ids: string[]) => ids.length
    ? retailers(ids)
    : retailers(undefined, 'Active'),
  usage: async (programCode: string, filters: {
    page: number;
    pageSize: number;
    itemSearch?: string;
    itemOrderStatus?: string;
    itemSort?: string;
    itemSortDescending?: boolean;
  }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const from = new Date(Date.parse(`${today}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
    const res = await loadPromotionsReport({
      fromDate: from,
      toDate: today,
      exactProgramCode: programCode,
      ...filters,
    });
    return {
      totalCount: res.items.totalCount,
      page: res.items.page,
      pageSize: res.items.pageSize,
      summary: res.summary,
      items: res.items.items.map(i => ({
        id: i.id,
        at: i.acceptedAt,
        retailerCode: i.retailerCode,
        retailerName: i.retailerName,
        orderId: i.orderId,
        orderCode: i.orderCode,
        itemCode: i.sku,
        itemName: i.productName,
        quantity: i.quantity,
        discountAmount: i.totalDiscountAmount,
        status: i.orderStatus,
      })),
    };
  },
};
