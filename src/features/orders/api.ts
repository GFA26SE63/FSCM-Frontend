import { graphql } from '@/shared/api/graphql';
import { ApiError } from '@/shared/api/errors';
import { post } from '@/shared/api/http';
import type {
  OrderDetail,
  OrderSummary,
} from './types';

interface OrderPage {
  items: OrderSummary[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface WithdrawOrderRequest {
  orderId: string;
  expectedVersion: number;
  reason: string;
}

async function listOrders(): Promise<OrderSummary[]> {
  const rows: OrderSummary[] = [];
  for (let page = 1; ; page++) {
    const data = await graphql<{ entities: { orderReads: OrderPage } }>(`
      query OrderReads($page: Int!) {
        entities { orderReads(page: $page, pageSize: 10) {
          totalPages
          items {
            id orderCode retailerId retailerCode retailerName salesGroupId createdByUserId status
            paymentMethod finalAmount finalPricePendingAllocation allocationState allocationRunId
            allocationResult shipmentCount totalCartons lineCount source version createdAt
            indicativeAmount officialAmount
          }
        } }
      }
    `, { page });
    const result = data.entities.orderReads;
    rows.push(...result.items);
    if (!result.items.length || page >= result.totalPages) return rows;
  }
}

function toTraceEnum<T extends string>(value: T): T {
  if (value !== value.toUpperCase()) return value;
  return value.toLowerCase().split('_').map(word => word[0].toUpperCase() + word.slice(1)).join('') as T;
}

export const orderApi = {
  retryAllocation: (order: { id: string; version: number }) => post<OrderDetail>(`/orders/${order.id}/allocation/retry`, { expectedVersion: order.version }),
  list: listOrders,

  get: async (id: string): Promise<OrderDetail> => {
    const read = (includeRecovery: boolean) => graphql<{ entities: { orderRead: OrderDetail } }>(`
      query OrderRead($id: UUID!) {
        entities { orderRead(id: $id) {
          id orderCode retailerId retailerCode retailerName salesGroupId createdByUserId source status
          isDemandOrder parentSalesOrderId deliveryWaveId awaitingStaffReview
          paymentMethod creditTermDays deliveryAddress requestedDeliveryDate note subtotalAmount
          discountAmount finalAmount finalPricePendingAllocation allocationState allocationRunId
          allocationResult rejectionReason offlineEstimatedAmount hasOfflineDifference version
          serverReceivedAt createdAt updatedAt
          lines {
            id lineNumber productId sku productName quantity unitPrice grossAmount discountPercent
            discountAmount netAmount discountSourceType discountSourceCode productPriceId
            productPriceEffectiveFrom productPriceEffectiveTo pricedAt
            mlor {
              sourceScope sourceRuleId sourceVersion productCategoryId minimumLifeRatio minimumLifeHours
              resolvedAt
            }
            ordinaryPromotion {
              promotionId code name type minimumQuantity discountPercent discountAmount effectiveFrom
              effectiveTo appliedAt
            }
            estimatedArrivalAt finalPricePendingAllocation
            allocations {
              id batchId batchCode warehouseId warehouseCode quantity sequence distanceMeters
              estimatedArrivalAt remainingLifeHoursAtArrival shelfLifeScore distanceScore coverageScore
              weightedScore unitPrice grossAmount discountPercent discountAmount netAmount
              discountSourceType discountSourceCode status
            }
            baseUnitPrice ordinaryPromotionDiscountAmount indicativeNetAmount officialNetAmount
            allocationFragments {
              allocationId planPriceId batchId batchCode batchExpirationDate warehouseId warehouseCode
              quantity sequence weightedScore distanceMeters estimatedArrivalAt
              remainingLifeHoursAtArrival listUnitPrice ordinaryPromotionDiscountPerUnit baseUnitPrice
              remainingShelfLifePercent discountRuleId discountRuleScope discountRuleCode
              discountRuleVersion discountType discountValue shelfLifeDiscountPerUnit finalUnitPrice
              netAmount discountReason
            }
          }
          history {
            fromStatus toStatus reason changedByUserId changedAt
          }
          shipments {
            id status dispatchedAt deliveredAt
          }
          indicativeAmount officialAmount allocationRunCode officialPricedAt
          ${includeRecovery ? 'allocationRecoveryPriceReduction cancelledByAllocationRecovery' : ''}
          warehouseProgress {
            warehouseId warehouseCode pickingListId pickingCode pickingStatus shipmentId shipmentCode
            shipmentStatus plannedQuantity pickedQuantity receivedQuantity
          }
          payment {
            method status amount adjustedAmount confirmedAmount outstandingAmount dueDate isOverdue
          }
          allocationAudit {
            weights {
              shelfLife distance coverage maximumDistanceMeters
            }
            lines {
              lineId sku totalShelfLifeHours
              filters {
                batchId batchCode warehouseId warehouseCode stage passed reason estimatedArrivalAt
                remainingShelfLifeHours requiredShelfLifeHours availableQuantity distanceMeters
              }
              scores { iteration rank batchId batchCode warehouseId warehouseCode remainingDemand shelfLifeScore distanceScore coverageScore weightedScore selected selectedQuantity }
            }
          }
          quantityPromotionTotal shelfLifeDiscountTotal
        } }
      }
    `, { id });
    const data = await read(true).catch((error: unknown) => {
      // Dev can serve the previous API during a rolling deployment.
      const missingRecoveryFields = error instanceof ApiError && error.status === 400 &&
        error.originalDetail?.split('\n').every(message =>
          /^(?:\d+\. )?The field `(?:allocationRecoveryPriceReduction|cancelledByAllocationRecovery)` does not exist on the type `OrderDetailResult`\.$/.test(message.trim()));
      if (!missingRecoveryFields) throw error;
      return read(false);
    });
    const order = data.entities.orderRead;
    for (const line of order.allocationAudit?.lines ?? []) {
      for (const filter of line.filters) {
        filter.stage = toTraceEnum(filter.stage);
        filter.reason = toTraceEnum(filter.reason);
      }
    }
    return order;
  },

  // Backend giữ tên endpoint /cancel,
  // nhưng operation hiện tại là Withdraw SO.
  withdraw: (
    input: WithdrawOrderRequest,
  ): Promise<OrderDetail> =>
    post<OrderDetail>(
      `/orders/${input.orderId}/cancel`,
      {
        expectedVersion:
          input.expectedVersion,
        reason: input.reason,
      },
    ),
};
