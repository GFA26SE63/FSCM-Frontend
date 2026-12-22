import { graphql } from '@/shared/api/graphql';
import type { OrderBillingStatus } from './billingTypes';

export async function readOrderBillingStatuses(ids: string[]): Promise<OrderBillingStatus[]> {
  const data = await graphql<{ orderBillingStatuses: OrderBillingStatus[] }>(`
    query OrderBillingStatuses($ids: [UUID!]!) {
      orderBillingStatuses(ids: $ids) {
        id fulfillmentStatus paymentStatus purchaseOrderCode
        quotedAmount quoteStatus deliveryAmount
      }
    }
  `, { ids });
  return data.orderBillingStatuses;
}
