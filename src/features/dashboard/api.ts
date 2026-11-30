import { graphql } from '@/shared/api/graphql';
import type { DashboardResponse, DashboardFilters } from './types';

export const dashboardApi = {
  get: async (params: DashboardFilters): Promise<DashboardResponse> => {
    const data = await graphql<{ dashboard: DashboardResponse }>(`
      query Dashboard($query: DashboardQueryInput!) {
        dashboard(query: $query) {
          role asOf fromDate toDate
          scope {
            isGlobal hasAssignments description
            regions {
              id code name regionId
            }
            warehouses {
              id code name regionId
            }
            salesGroups {
              id code name regionId
            }
          }
          cards {
            key label value unit note tone href previousValue
          }
          ordersByStatus {
            status count
          }
          revenueByDay {
            date recognizedRevenue collectedAmount
          }
          topProducts {
            id sku name quantity revenue
          }
          salesTeam {
            id name groupId groupCode completedOrders retailersServed revenue kpiCompletion
          }
          inventory {
            id code name onHand reserved locked available nearExpiry expired
          }
          expiryRisks {
            id batchCode warehouseCode sku expirationDate onHand available status
          }
          workItems {
            kind id code title status reason since priority href amount
          }
          customers {
            id code name status periodOrders lastOrderAt expectedFrequencyPerMonth outstanding overdue cycleOverdue
          }
          health {
            expiryLastRunAt expiryStatus pendingEvents failedEvents abandonedAllocations
          }
          unattributedRevenue notes
          debtAging {
            key label count amount
          }
          stockCover {
            productId sku name regionId regionCode available soldLast30Days daysOfSupply shelfLifeDays minimumStock
            flag
          }
          expiryRiskTotal
        }
      }
    `, { query: {
      fromDate: params.fromDate, toDate: params.toDate,
      regionId: params.regionId || undefined, warehouseId: params.warehouseId || undefined,
      salesGroupId: params.salesGroupId || undefined,
    } });
    return data.dashboard;
  },
};
