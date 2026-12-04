import { http, patch, post } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import { ApiError } from '@/shared/api/errors';
import { fetchShipmentsForOrder } from './shipmentsGraphql';
import type { DeliveryDriver, DeliveryVehicle, ExportOrder, OrderShipmentReadiness, Shipment } from './types';

async function exportOrders(orderIds: string[]): Promise<ExportOrder[]> {
  const ids = [...new Set(orderIds)];
  const rows: ExportOrder[] = [];
  // Read metadata only, avoiding the REST order list's per-order pricing/detail hydration.
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    const data = await graphql<{ entities: { salesOrders: { nodes: ExportOrder[] } } }>(`
      query ExportOrders($ids: [UUID!]!) {
        entities {
          salesOrders(first: 100, where: { id: { in: $ids } }) {
            nodes { id orderCode createdAt }
          }
        }
      }
    `, { ids: batch });
    const nodes = data.entities?.salesOrders?.nodes;
    if (!Array.isArray(nodes) || batch.some(id => !nodes.some(row => row.id === id)) ||
        nodes.some(row => !row.id || !row.orderCode || !Number.isFinite(Date.parse(row.createdAt)))) {
      throw new ApiError(502, 'Chưa tải đầy đủ thông tin đơn hàng để sắp xếp.');
    }
    const assignmentTimes: Record<string, Record<string, string | null>> = {};
    let after: string | null = null;
    const cursors = new Set<string>();
    for (;;) {
      const result: { entities: { shipments: { nodes: { id: string; salesOrderId: string; assignedAt: string | null }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } } = await graphql(`
        query ExportAssignmentTimes($ids: [UUID!]!, $after: String) {
          entities { shipments(first: 100, after: $after, where: { salesOrderId: { in: $ids } }, order: [{ id: ASC }]) {
            nodes { id salesOrderId assignedAt } pageInfo { hasNextPage endCursor }
          } }
        }
      `, { ids: batch, after });
      const page = result.entities?.shipments;
      if (!Array.isArray(page?.nodes) || !page.pageInfo) throw new ApiError(502, 'Không tải được thời gian điều phối.');
      for (const shipment of page.nodes) {
        (assignmentTimes[shipment.salesOrderId] ??= {})[shipment.id] = shipment.assignedAt;
      }
      if (!page.pageInfo.hasNextPage) break;
      const next = page.pageInfo.endCursor;
      if (!next || cursors.has(next)) throw new ApiError(502, 'Phân trang thời gian điều phối không hợp lệ.');
      cursors.add(next);
      after = next;
    }
    rows.push(...nodes.map(order => ({ ...order, assignmentTimes: assignmentTimes[order.id] ?? {} })));
  }
  return rows;
}

/** Scoped transport lookups use the same exact GraphQL capability as the dispatch screen. */
async function transportLookup<T>(field: 'drivers' | 'vehicles', selection: string): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  const seen = new Set<string>();
  for (;;) {
    const data: { entities: Record<string, { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }> } =
      await graphql(`query TransportLookup($after: String) {
        entities { ${field}(first: 100, after: $after, where: { isActive: { eq: true } }, order: [{ id: ASC }]) {
          nodes { ${selection} } pageInfo { hasNextPage endCursor }
        } }
      }`, { after });
    const page = data.entities?.[field];
    if (!Array.isArray(page?.nodes) || !page.pageInfo) throw new ApiError(502, 'Không tải đầy đủ dữ liệu xe và tài xế.');
    rows.push(...page.nodes);
    if (!page.pageInfo.hasNextPage) return rows;
    const next = page.pageInfo.endCursor;
    if (!next || seen.has(next)) throw new ApiError(502, 'Phân trang xe và tài xế không hợp lệ.');
    seen.add(next);
    after = next;
  }
}

export const shipmentsApi = {
  exportOrders,
  readinessBatch: async (orderIds: string[]): Promise<OrderShipmentReadiness[]> => {
    if (!orderIds.length) return [];
    const ids = [...new Set(orderIds)];
    const data = await graphql<{ entities: { shipmentReadinessBatchRead: OrderShipmentReadiness[] } }>(`
      query ShipmentReadinessBatch($orderIds: [UUID!]!) {
        entities { shipmentReadinessBatchRead(orderIds: $orderIds) {
          salesOrderId orderCode isReady paymentSettled hasException dispatchStatus isHistory
          blockingReasons parts { shipmentId shipmentCode warehouseId warehouseCode status exceptionReason pickingListId backorderPart }
        } }
      }
    `, { orderIds: ids });
    const rows = data.entities?.shipmentReadinessBatchRead;
    if (!Array.isArray(rows) || rows.length !== ids.length || new Set(rows.map(row => row.salesOrderId)).size !== ids.length ||
        rows.some(row => !ids.includes(row.salesOrderId))) throw new ApiError(502, 'Chưa tải đầy đủ trạng thái điều phối.');
    return rows;
  },
  /**
   * F93. Asked per order, because that is the unit the answer is about — there is no endpoint that
   * lists blocked orders, and inventing the verdict from the picking sheets would be wrong: an
   * order draws from warehouses a sheet knows nothing about and is gated on a payment the Portal
   * has no view of.
   */
  readiness: async (orderId: string): Promise<OrderShipmentReadiness> => {
    const data = await graphql<{ entities: { shipmentReadinessRead: OrderShipmentReadiness } }>(`
      query ShipmentReadiness($orderId: UUID!) {
        entities { shipmentReadinessRead(orderId: $orderId) {
          salesOrderId orderCode isReady paymentSettled hasException dispatchStatus isHistory
          blockingReasons parts { shipmentId shipmentCode warehouseId warehouseCode status exceptionReason pickingListId backorderPart }
        } }
      }
    `, { orderId });
    return data.entities.shipmentReadinessRead;
  },
  /** Order-scoped read via GraphQL (see shipmentsGraphql.ts); writes below stay REST. */
  list: (orderId: string) => fetchShipmentsForOrder(orderId),
  drivers: () => transportLookup<DeliveryDriver>('drivers', 'id warehouseId code fullName isActive'),
  vehicles: () => transportLookup<DeliveryVehicle>('vehicles', 'id warehouseId plateNumber vehicleType capacity isActive'),
  assignTransfer: (input: { transferId: string; driverId: string; vehicleId: string; expectedVersion: number }) =>
    post<void>(`/transport-dispatches/transfers/${input.transferId}/assignment`, {
      driverId: input.driverId, vehicleId: input.vehicleId, expectedVersion: input.expectedVersion,
    }),
  failTransfer: ({ transferId, expectedVersion, reason }: { transferId: string; expectedVersion: number; reason: string }) =>
    post<void>(`/transport-dispatches/transfers/${transferId}/failure`, { expectedVersion, reason }),
  busyAssignments: async () => {
    const data = await graphql<{ entities: { busyTransportRead: { driverIds: string[]; vehicleIds: string[] } } }>(`
      query BusyTransport { entities { busyTransportRead { driverIds vehicleIds } } }
    `);
    const busy = data.entities.busyTransportRead;
    return { busyDriverIds: new Set(busy.driverIds), busyVehicleIds: new Set(busy.vehicleIds) };
  },
  issue: (shipment: Shipment) =>
    post<Shipment>(`/shipments/${shipment.id}/issue`, { expectedVersion: shipment.version }),
  assign: (input: { shipment: Shipment; driverId: string | null; vehicleId: string | null; reason?: string }) =>
    patch<Shipment>(`/shipments/${input.shipment.id}/assignment`, {
      driverId: input.driverId,
      vehicleId: input.vehicleId,
      reason: input.reason,
      expectedVersion: input.shipment.version,
    }),
  dispatch: (shipment: Shipment) =>
    post<Shipment>(`/shipments/${shipment.id}/dispatch`, { expectedVersion: shipment.version }),
  detail: (shipmentId: string) => http.get<Shipment>(`/shipments/${shipmentId}`).then(response => response.data),
  correctReceipt: ({ shipment, ...correction }: { shipment: Shipment; reason: string; evidence: string;
    receivedQrCodes: string[]; damage: { batchId: string; quantity: number }[] }) =>
    post<Shipment>(`/shipments/${shipment.id}/receipt/correct`, { expectedVersion: shipment.version, ...correction }),
  deliveryRetry: ({ shipment, scheduledRetryAt }: { shipment: Shipment; scheduledRetryAt?: string }) =>
    post<Shipment>(`/shipments/${shipment.id}/dispatch`, {
      expectedVersion: shipment.version,
      ...(scheduledRetryAt ? { scheduledRetryAt } : { startRetry: true }),
    }),
  recordOutcome: ({ shipment, ...outcome }: {
    shipment: Shipment; attemptId: string; reason: string; evidence: string;
    acceptedQrCodes: string[]; onVehicleQrCodes: string[]; missingQrCodes: string[];
    remainingOnVehicle: boolean;
  }) => patch<Shipment>(`/shipments/${shipment.id}/exception`, {
    reason: outcome.reason,
    expectedVersion: shipment.version,
    outcome: { ...outcome, expectedVersion: shipment.version },
  }),
  resolveException: ({ shipment, reason }: { shipment: Shipment; reason: string }) =>
    post<Shipment>(`/shipments/${shipment.id}/exception/resolve`, { reason: reason.trim(), expectedVersion: shipment.version }),
};
