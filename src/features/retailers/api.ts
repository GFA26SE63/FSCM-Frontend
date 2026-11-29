import { del, get, getAll, patch, post, put } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import { ApiError } from '@/shared/api/errors';
import type {
  AreaOption,
  GroupOption,
  LoyaltyBalance,
  MlorConfigItem,
  MlorRow,
  Registration,
  Retailer,
  RetailerInput,
  RetailerMlorResolution,
  RetailerOrderEligibility,
  RetailerReceivable,
  ReviewCreditTermsInput,
  SetMlorPayload,
  UpdateRetailerDeclarationPayload,
  UpdateRetailerProfilePayload,
} from './types';

export const retailerApi = {
  list: (params?: { page?: number; pageSize?: number; search?: string; status?: string; scope?: string }) =>
    get<{ items: Retailer[]; totalCount: number; page?: number; pageSize?: number; totalPages?: number }>('/retailers', {
      page: 1,
      pageSize: 100,
      ...params,
    }),
  listAll: () => getAll<Retailer>('/retailers'),
  get: async (identifier: string): Promise<Retailer> => {
    if (!identifier) throw new ApiError(400, 'Mã nhà bán lẻ không hợp lệ.');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);
    let id = identifier;
    if (!isUuid) {
      const found = await graphql<{ entities: { retailers: { nodes: { id: string; code: string }[] } } }>(
        `query RetailerId($code: String!) { entities { retailers(first: 1, where: { code: { eq: $code } }) { nodes { id code } } } }`, { code: identifier });
      id = found.entities.retailers.nodes[0]?.id;
      if (!id) throw new ApiError(404, 'Không tìm thấy nhà bán lẻ.');
    }
    const data = await graphql<{ entities: { retailerProfile: Retailer } }>(`query RetailerProfile($id: UUID!) {
      entities { retailerProfile(retailerId: $id) {
        id code name contactName phone email address latitude longitude locationVersion status retailerType
        regionId salesGroupId salesGroupCode forecastRevenue storeSizeSquareMeters
        purchasingCapacity purchaseFrequencyPerMonth creditTermDays creditLimit requestedCreditTermDays
        assessmentNote declaredByUserId userAccountId reviewedByUserId reviewedAt reviewReason
        createdAt updatedAt storefrontImageUrl canSubmitForReview
        mlorDeclarations { id retailerId scope productCategoryId categoryCode categoryName productId productSku productName minimumLifeRatio minimumLifeHours version updatedByUserId effectiveFrom effectiveTo isActive }
      } }
    }`, { id });
    return data.entities.retailerProfile;
  },
  create: (v: RetailerInput) => post<Retailer>('/retailers', v),
  /** PATCH /retailers/{id}/status — Admin only. Active ⇄ Inactive. */
  setStatus: (v: { retailerId: string; isActive: boolean }) =>
    patch<Retailer>(`/retailers/${encodeURIComponent(v.retailerId)}/status`, { isActive: v.isActive }),
  update: (v: RetailerInput & { code: string }) => put<Retailer>(`/retailers/${v.code}`, v),
  updateProfile: async (
    retailerId: string,
    payload: UpdateRetailerProfilePayload,
  ): Promise<Retailer> => {
    if (!retailerId) throw new ApiError(400, 'Mã định danh nhà bán lẻ không hợp lệ.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(retailerId)) {
      const existing = await retailerApi.get(retailerId);
      if (!existing.id) throw new ApiError(404, 'Không tìm thấy định danh nhà bán lẻ để cập nhật.');
      retailerId = existing.id;
    }
    return put<Retailer>(`/retailers/${encodeURIComponent(retailerId)}/profile`, payload);
  },
  updateDeclaration: async (
    retailerId: string,
    payload: UpdateRetailerDeclarationPayload,
  ): Promise<Retailer> => {
    if (!retailerId) {
      throw new ApiError(400, 'Mã định danh nhà bán lẻ không hợp lệ.');
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(retailerId);
    if (!isUuid) {
      const existing = await retailerApi.get(retailerId);
      if (!existing.id) {
        throw new ApiError(404, 'Không tìm thấy định danh nhà bán lẻ để cập nhật.');
      }
      retailerId = existing.id;
    }

    return put<Retailer>(`/retailers/${encodeURIComponent(retailerId)}/declaration`, payload);
  },
  registrations: () => getAll<Registration>('/retailer-registrations'),
  registration: (code: string) => get<Registration>(`/retailer-registrations/${encodeURIComponent(code)}`),
  approve: (code: string) => post<{ registration: Registration; retailer: Retailer }>(`/retailer-registrations/${encodeURIComponent(code)}/approve`),
  reject: (v: { code: string; reason: string }) => post<Registration>(`/retailer-registrations/${encodeURIComponent(v.code)}/reject`, { reason: v.reason }),
  mlor: (code: string) => get<MlorRow[]>(`/retailers/${encodeURIComponent(code)}/mlor`),
  saveMlor: (v: { code: string; items: { sku: string; mlor: number }[] }) => put(`/retailers/${encodeURIComponent(v.code)}/mlor`, { items: v.items }),
  mlorConfigs: (retailerId: string, includeInactive = false) =>
    get<MlorConfigItem[]>('/mlor-configurations', { retailerId, includeInactive }),
  setMlor: (payload: SetMlorPayload) =>
    post<MlorConfigItem>('/mlor-configurations', payload),
  deleteMlor: (mlorId: string) =>
    del<void>(`/mlor-configurations/${encodeURIComponent(mlorId)}`),
  resolveMlor: (retailerId: string, productId: string) =>
    get<RetailerMlorResolution>(`/retailers/${encodeURIComponent(retailerId)}/mlor-resolution`, { productId }),
  areas: async (): Promise<AreaOption[]> => {
    try {
      const list = await getAll<{ id: string; code: string | null; name: string | null }>('/regions');
      return list.map((r) => ({
        id: r.id,
        code: r.code || r.id,
        name: r.name || r.code || r.id,
      }));
    } catch {
      return [];
    }
  },
  groups: async (): Promise<GroupOption[]> => {
    try {
      const list = await getAll<{
        id: string;
        code: string | null;
        name: string | null;
        regionCode: string | null;
        regionId: string;
      }>('/sales-groups');
      return list.map((g) => ({
        id: g.id,
        code: g.code || g.id,
        name: g.name || g.code || g.id,
        areaCode: g.regionCode || g.regionId || '',
        regionId: g.regionId,
      }));
    } catch {
      return [];
    }
  },
  receivables: async (retailerId?: string, retailerCode?: string) => {
    try {
      const list = await getAll<RetailerReceivable>('/receivables');
      return list.filter((r) =>
        Boolean(
          (retailerId && r.retailerId === retailerId) ||
          (retailerCode && r.retailerCode === retailerCode) ||
          (retailerCode && r.orderCode?.includes(retailerCode)),
        ),
      );
    } catch {
      return [];
    }
  },
  loyalty: async (retailerIdOrCode: string) => {
    if (!retailerIdOrCode) return null as unknown as LoyaltyBalance;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(retailerIdOrCode);
    const url = isUuid
      ? `/loyalty/cards/${encodeURIComponent(retailerIdOrCode)}`
      : `/loyalty/cards/by-code/${encodeURIComponent(retailerIdOrCode)}`;
    return get<LoyaltyBalance>(url);
  },
  eligibility: (retailerId: string) =>
    get<RetailerOrderEligibility>(`/retailers/${encodeURIComponent(retailerId)}/order-eligibility`),
  updateCreditTerms: async (v: ReviewCreditTermsInput): Promise<Retailer> => {
    return put<Retailer>(`/retailers/${encodeURIComponent(v.retailerId)}/credit-terms`, {
      creditTermDays: v.creditTermDays,
      creditLimit: v.creditLimit ?? 0,
      reason: v.reason ?? null,
    });
  },
};
