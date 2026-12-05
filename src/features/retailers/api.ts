import { listRegionReads, listSalesGroupReads } from '@/shared/api/directoryReads';
import { del, patch, post, put } from '@/shared/api/http';
import { debtApi } from '@/features/debts/api';
import { graphql } from '@/shared/api/graphql';
import { ApiError } from '@/shared/api/errors';
import type {
  AreaOption,
  GroupOption,
  LoyaltyBalance,
  MlorConfigItem,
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

type RetailerListQuery = { page?: number; pageSize?: number; search?: string; status?: string; scope?: string };

interface RetailerPage {
  items: Retailer[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

async function listRetailers({ page = 1, pageSize = 20, ...filters }: RetailerListQuery = {}): Promise<RetailerPage> {
  const data = await graphql<{ entities: { retailerProfiles: RetailerPage } }>(`
    query RetailerList($page: Int!, $pageSize: Int!, $search: String, $status: String, $scope: String) {
      entities { retailerProfiles(page: $page, pageSize: $pageSize, search: $search, status: $status, scope: $scope) {
        page pageSize totalCount totalPages
        items {
          id code name contactName phone email address latitude longitude status retailerType regionId salesGroupId
          salesGroupCode creditTermDays creditLimit createdAt updatedAt
          declaredByUserId declaredByName responsibleSalesName
        }
      } }
    }
  `, { ...filters, page, pageSize });
  return data.entities.retailerProfiles;
}

export const retailerApi = {
  list: listRetailers,
  listAll: async (): Promise<Retailer[]> => {
    const items: Retailer[] = [];
    for (let page = 1; ; page++) {
      const result = await listRetailers({ page, pageSize: 50 });
      items.push(...result.items);
      if (!result.items.length || page >= result.totalPages) return items;
    }
  },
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
        assessmentNote declaredByUserId declaredByName responsibleSalesName userAccountId reviewedByUserId reviewedAt reviewReason
        salesHistory { salesUserId salesName isActive salesGroupCode salesGroupName salesManagerName regionCode regionName }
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
  mlorConfigs: (retailerId: string, includeInactive = false) =>
    graphql<{ mlorConfigurationReads: MlorConfigItem[] }>(`query MlorConfigurationReads($retailerId: UUID!, $includeInactive: Boolean!) { mlorConfigurationReads(retailerId: $retailerId, includeInactive: $includeInactive) { id retailerId retailerCode retailerName productCategoryId categoryCode categoryName productId productSku productName minimumLifeRatio minimumLifeHours version isActive effectiveFrom effectiveTo updatedByUserId } }`, { retailerId, includeInactive }).then(data => data.mlorConfigurationReads),
  setMlor: (payload: SetMlorPayload) =>
    post<MlorConfigItem>('/mlor-configurations', payload),
  deleteMlor: (mlorId: string) =>
    del<void>(`/mlor-configurations/${encodeURIComponent(mlorId)}`),
  resolveMlor: (retailerId: string, productId: string) =>
    graphql<{ entities: { retailerMlorResolution: RetailerMlorResolution } }>(`query RetailerMlorResolution($retailerId: UUID!, $productId: UUID!) { entities { retailerMlorResolution(retailerId: $retailerId, productId: $productId) { retailerId productId productCategoryId sourceScope sourceRuleId sourceVersion minimumLifeRatio minimumLifeHours } } }`, { retailerId, productId }).then(data => data.entities.retailerMlorResolution),
  areas: async (): Promise<AreaOption[]> => {
    try {
      const list = await listRegionReads<{ id: string; code: string | null; name: string | null }>();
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
      const list = await listSalesGroupReads<{
        id: string;
        code: string | null;
        name: string | null;
        regionCode: string | null;
        regionId: string;
      }>();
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
  receivables: async (retailerId?: string, retailerCode?: string): Promise<RetailerReceivable[]> => {
    try {
      const list = await debtApi.list();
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
    return isUuid
      ? graphql<{ loyaltyCardRead: LoyaltyBalance }>(`query LoyaltyCardRead($id: UUID!) { loyaltyCardRead(id: $id) { retailerId retailerCode retailerName programId programCode programName availablePoints heldPoints pendingPoints expiredPoints pointsExpireAt ledger { transactionId transactionType points balanceAfter note createdAt salesOrderId orderCode redemptionId redemptionStatus } eligiblePrograms { id code name spendAmountPerPoint isActive startAt endAt pointsExpireAt } } }`, { id: retailerIdOrCode }).then(data => data.loyaltyCardRead)
      : graphql<{ loyaltyCardReadByCode: LoyaltyBalance }>(`query LoyaltyCardReadByCode($code: String!) { loyaltyCardReadByCode(code: $code) { retailerId retailerCode retailerName programId programCode programName availablePoints heldPoints pendingPoints expiredPoints pointsExpireAt ledger { transactionId transactionType points balanceAfter note createdAt salesOrderId orderCode redemptionId redemptionStatus } eligiblePrograms { id code name spendAmountPerPoint isActive startAt endAt pointsExpireAt } } }`, { code: retailerIdOrCode }).then(data => data.loyaltyCardReadByCode);
  },
  eligibility: (retailerId: string) =>
    graphql<{ orderEligibility: RetailerOrderEligibility }>(`query OrderEligibility($retailerId: UUID!) { orderEligibility(retailerId: $retailerId) { salesUserId retailerId isEligible salesGroupId salesGroupCode retailerStatus creditTermDays reasons } }`, { retailerId }).then(data => data.orderEligibility),
  updateCreditTerms: async (v: ReviewCreditTermsInput): Promise<Retailer> => {
    return put<Retailer>(`/retailers/${encodeURIComponent(v.retailerId)}/credit-terms`, {
      creditTermDays: v.creditTermDays,
      creditLimit: v.creditLimit ?? 0,
      reason: v.reason ?? null,
    });
  },
};
