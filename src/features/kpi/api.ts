import { listSalesGroupReads, listSalesMembershipReads } from '@/shared/api/directoryReads';
import { hasOperation } from '@/shared/auth/permissions';
import { graphql } from '@/shared/api/graphql';
import { put } from '@/shared/api/http';
import { ApiError } from '@/shared/api/errors';
import type { CurrentUser } from '@/shared/auth/authApi';

import { validateReportFilters } from './filters';
import type {
  KpiConfigPayload,
  ProductRankingResponse,
  ReportFilters,
  SalesGroupOption,
  SalesKpiResponse,
  SalesRankingResponse,
  SalesStaffOption,
} from './types';

const SALES_KPI_CONFIGURATION = 'reporting.sales_kpi';

export function canReadRankings(
  user: CurrentUser | null,
): boolean {
  return hasOperation(user, 'api:Reports.SalesKpis');
}

export function canManageKpi(
  user: CurrentUser | null,
): boolean {
  return hasOperation(user, 'api:BusinessConfigurations.Update');
}

function assertReportAccess(
  user: CurrentUser,
  filters: ReportFilters,
): void {
  if (!canReadRankings(user)) {
    throw new ApiError(403, 'Không có quyền xem báo cáo.');
  }

  const validation = validateReportFilters(filters);

  if (validation) {
    throw new ApiError(400, 'Bộ lọc không hợp lệ', validation);
  }

  if (
    user.role === 'SalesManager' &&
    filters.salesGroupId &&
    !user.scope?.salesGroupIds.includes(filters.salesGroupId)
  ) {
    throw new ApiError(
      403,
      'Không có quyền xem nhóm này',
      'Nhóm được chọn nằm ngoài scope của tài khoản.',
    );
  }
}

function reportParams(filters: ReportFilters) {
  return {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    salesGroupId: filters.salesGroupId || undefined,
    salesUserId: filters.salesUserId || undefined,
  };
}

const loadSalesKpis = async (query: ReturnType<typeof reportParams>): Promise<SalesKpiResponse> => {
    const data = await graphql<{ salesKpis: SalesKpiResponse }>(`
      query SalesKpis($query: SalesKpiQueryInput!) {
        salesKpis(query: $query) {
          fromDate toDate scope configurationVersion configurationEffectiveFrom recognitionRule
          entries {
            salesUserId salesUserName salesGroupId salesGroupCode salesGroupName regionId overallCompletionRate
            recognizedRevenue
            metrics {
              code name target actual completionRate weight weightedScore unit
            }
            orders {
              orderId orderCode retailerId retailerCode retailerName recognitionDate revenueBeforePromotion
              promotionAmount revenueAfterPromotion approvedAdjustmentAmount recognizedRevenue
            }
          }
        }
      }
    `, { query: query });
    return data.salesKpis;
};

const loadSalesRanking = async (query: Omit<ReturnType<typeof reportParams>, 'salesUserId'>): Promise<SalesRankingResponse> => {
    const data = await graphql<{ salesRanking: SalesRankingResponse }>(`
      query SalesRanking($query: SalesRankingQueryInput!) {
        salesRanking(query: $query) {
          fromDate toDate scope
          entries {
            rank salesUserId salesUserName salesGroupId salesGroupCode salesGroupName regionId orderCount
            recognizedRevenue
          }
        }
      }
    `, { query: query });
    return data.salesRanking;
};

const loadBestSellingProducts = async (query: Omit<ReturnType<typeof reportParams>, 'salesUserId'> & { criterion: ReportFilters['criterion'] }): Promise<ProductRankingResponse> => {
    const data = await graphql<{ bestSellingProducts: ProductRankingResponse }>(`
      query BestSellingProducts($query: ProductRankingQueryInput!) {
        bestSellingProducts(query: $query) {
          fromDate toDate criterion scope quantityUnit recognitionRule
          entries {
            rank productId sku productName normalizedSoldQuantity quantityUnit adjustedNetRevenue categoryName
            orderCount grossRevenue discountAmount
          }
        }
      }
    `, { query: query });
    return data.bestSellingProducts;
};

interface RawMembership {
  id: string;
  salesGroupId: string;
  salesGroupCode: string | null;
  userId: string;
  userEmail: string | null;
  userFullName: string | null;
  assignedAt: string;
  unassignedAt: string | null;
  isActive: boolean;
}

export const kpiApi = {
  kpi: (
    filters: ReportFilters,
    user: CurrentUser,
  ): Promise<SalesKpiResponse> => {
    assertReportAccess(user, filters);
    return loadSalesKpis(reportParams(filters));
  },

  sales: (
    filters: ReportFilters,
    user: CurrentUser,
  ): Promise<SalesRankingResponse> => {
    assertReportAccess(user, filters);
    const { fromDate, toDate, salesGroupId } = reportParams(filters);
    return loadSalesRanking({ fromDate, toDate, salesGroupId });
  },

  products: (
    filters: ReportFilters,
    user: CurrentUser,
  ): Promise<ProductRankingResponse> => {
    assertReportAccess(user, filters);
    const { fromDate, toDate, salesGroupId } = reportParams(filters);
    return loadBestSellingProducts({ fromDate, toDate, salesGroupId, criterion: filters.criterion });
  },

  groups: async (
    user: CurrentUser,
  ): Promise<SalesGroupOption[]> => {
    if (!canReadRankings(user)) {
      throw new ApiError(403, 'Không có quyền xem báo cáo.');
    }

    if (user.role === 'SalesManager') {
      const ids = [...new Set(user.scope?.salesGroupIds ?? [])];
      const labels = user.scopeLabels?.salesGroups ?? [];

      return ids.map((id) => {
        const label = labels.find((item) => item.id === id);

        return {
          id,
          code: label?.code ?? '',
          name: label?.name ?? id,
        };
      });
    }

    return listSalesGroupReads<SalesGroupOption>({
      includeInactive: true,
    });
  },

  salesStaff: async (
    user: CurrentUser,
    salesGroupId?: string,
  ): Promise<SalesStaffOption[]> => {
    if (!canReadRankings(user)) {
      throw new ApiError(403, 'Không có quyền xem báo cáo.');
    }

    // Nếu SalesManager chỉ được xem nhóm thuộc scope
    if (user.role === 'SalesManager' && salesGroupId && !user.scope?.salesGroupIds.includes(salesGroupId)) {
      throw new ApiError(403, 'Nhóm nằm ngoài phạm vi quản lý.');
    }

    const memberships = await listSalesMembershipReads<RawMembership>({
      salesGroupId: salesGroupId || undefined,
      includeInactive: false,
    });

    const activeList = Array.isArray(memberships) ? memberships : [];

    const allowedGroupIds =
      user.role === 'SalesManager'
        ? new Set(user.scope?.salesGroupIds ?? [])
        : null;

    const seenUserIds = new Set<string>();
    const result: SalesStaffOption[] = [];

    for (const m of activeList) {
      if (!m.isActive) continue;
      if (allowedGroupIds && !allowedGroupIds.has(m.salesGroupId)) continue;
      if (seenUserIds.has(m.userId)) continue;

      seenUserIds.add(m.userId);
      result.push({
        id: m.userId,
        fullName: m.userFullName || m.userEmail || m.userId,
        email: m.userEmail || '',
        salesGroupId: m.salesGroupId,
      });
    }

    return result.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  },

  getKpiConfig: async (user: CurrentUser): Promise<KpiConfigPayload> => {
    if (!canManageKpi(user)) {
      throw new ApiError(403, 'Chỉ quản trị viên mới có quyền cấu hình KPI.');
    }

    const { businessConfigurations: configs } = await graphql<{ businessConfigurations: { key: string; value: KpiConfigPayload }[] }>(
      'query KpiConfig { businessConfigurations { key value } }',
    );
    const config = configs.find(item => item.key === SALES_KPI_CONFIGURATION);
    if (!config) throw new ApiError(404, 'Không tìm thấy cấu hình KPI bán hàng hiện hành.');
    return config.value;
  },

  saveKpiConfig: async (
    payload: KpiConfigPayload,
    user: CurrentUser,
  ): Promise<void> => {
    if (!canManageKpi(user)) {
      throw new ApiError(403, 'Chỉ quản trị viên mới có quyền lưu cấu hình KPI.');
    }

    await put(`/configurations/${SALES_KPI_CONFIGURATION}`, {
      value: payload,
    });
  },
};
