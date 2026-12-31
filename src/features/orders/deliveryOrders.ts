import { graphql } from '@/shared/api/graphql';
import type { PageInfo } from '@/shared/pagination/types';

export interface DeliveryOrderRow {
  id: string; orderCode: string; parentSalesOrderId: string; retailerCodeSnapshot: string;
  retailerNameSnapshot: string; status: string; paymentMethod: string | null;
  finalAmount: number; finalPricePendingAllocation: boolean; createdAt: string;
}

export async function fetchDeliveryOrders({ size, after, before, search }: {
  size: number; after?: string; before?: string; search?: string;
}) {
  const limit = [10, 20, 50].includes(size) ? size : 20;
  const data = await graphql<{ entities: { deliveries: { nodes: DeliveryOrderRow[]; totalCount: number; pageInfo: PageInfo } } }>(`
    query DeliveryOrders($cursor: String, $search: String) {
      entities { deliveries: salesOrders(${before ? `last: ${limit}, before` : `first: ${limit}, after`}: $cursor,
        search: $search, where: { parentSalesOrderId: { neq: null } }, order: [{ createdAt: DESC }, { id: DESC }]) {
        totalCount pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        nodes { id orderCode parentSalesOrderId retailerCodeSnapshot retailerNameSnapshot status
          paymentMethod finalAmount finalPricePendingAllocation createdAt }
      } }
    }`, { cursor: before ?? after ?? null, search: search?.trim() || null });
  const page = data.entities.deliveries;
  return { rows: page.nodes, totalCount: page.totalCount, pageInfo: page.pageInfo };
}
