export interface PlanningOrder {
  salesOrderId: string;
  orderCode: string;
  retailerName: string;
  status: string;
  version: number;
  orderedQuantity: number;
  inventoryQuantity: number;
  productionQuantity: number;
  unscheduledQuantity: number;
  impactReason: string | null;
}

export interface PlanningBatch { cutoffAt: string; orders: PlanningOrder[] }
export interface PlanningQueueFilters { search: string; status: string; sort: 'newest' | 'oldest' }

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLocaleLowerCase('vi');

export function filterPlanningQueue(batches: PlanningBatch[], filters: PlanningQueueFilters) {
  const search = normalize(filters.search.trim());
  return batches.flatMap(batch => batch.orders.map(order => ({ ...order, cutoffAt: batch.cutoffAt })))
    .filter(order => (!filters.status || order.status === filters.status) &&
      (!search || normalize(`${order.orderCode} ${order.retailerName}`).includes(search)))
    .sort((a, b) => (filters.sort === 'oldest' ? 1 : -1) * (Date.parse(a.cutoffAt) - Date.parse(b.cutoffAt)));
}
