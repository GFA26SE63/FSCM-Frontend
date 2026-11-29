import { graphql } from '@/shared/api/graphql';

export interface CartonTableRow {
  id: string;
  warehouseId: string;
  cartonId: string;
  quantity: number;
  sku: string;
  productName: string;
  documentCode: string;
  scannedAt: string | null;
}

export interface OrderCarton extends CartonTableRow {
  shipmentId: string;
}

interface OrderShipmentCartonsRead {
  shipments: { id: string; warehouseId: string; shipmentCode: string }[];
  cartons: OrderCarton[];
}

interface LegacyConnection<T> {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

async function legacyPages<T>(field: string, select: string, where: string): Promise<T[]> {
  const rows: T[] = [];
  const cursors = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const data: { entities: Record<string, LegacyConnection<T>> } = await graphql(`
      query LegacyOrderCartons($after: String) {
        entities { ${field}(first: 100, after: $after, where: ${where}, order: [{ id: ASC }]) {
          nodes { ${select} } pageInfo { hasNextPage endCursor }
        } }
      }`, { after });
    const page = data.entities?.[field];
    if (!Array.isArray(page?.nodes) || !page.pageInfo) throw new Error('Không tải được danh sách thùng.');
    rows.push(...page.nodes);
    if (!page.pageInfo.hasNextPage) return rows;
    const next = page.pageInfo.endCursor;
    if (!next || cursors.has(next)) throw new Error('Phân trang danh sách thùng không hợp lệ.');
    cursors.add(next);
    after = next;
  }
}

/** Supports a staggered rollout while older Backend deployments still serve authorized issue snapshots. */
async function fetchLegacyShipmentCartons(orderId: string): Promise<OrderShipmentCartonsRead> {
  const orderWhere = `{ salesOrderId: { eq: ${JSON.stringify(orderId)} } }`;
  const shipments = await legacyPages<OrderShipmentCartonsRead['shipments'][number]>('shipments', 'id warehouseId shipmentCode', orderWhere);
  if (!shipments.length) return { shipments, cartons: [] };
  const lines = await legacyPages<{ id: string; documentId: string; sku: string; productName: string }>(
    'warehouseDocumentLines', 'id documentId sku productName', orderWhere);
  if (!lines.length) return { shipments, cartons: [] };
  const documentIds = [...new Set(lines.map(line => line.documentId))];
  const documents = await legacyPages<{ id: string; code: string; warehouseId: string }>('warehouseDocuments', 'id code warehouseId',
    `{ id: { in: ${JSON.stringify(documentIds)} }, kind: { eq: "Issue" }, reason: { eq: "Order" }, status: { neq: "Cancelled" } }`);
  const shipmentByWarehouse = new Map(shipments.map(s => [s.warehouseId, s.id]));
  const docs = new Map(documents.filter(doc => shipmentByWarehouse.has(doc.warehouseId)).map(doc => [doc.id, doc]));
  const lineById = new Map(lines.filter(line => docs.has(line.documentId)).map(line => [line.id, line]));
  if (!lineById.size) return { shipments, cartons: [] };
  const cartons = await legacyPages<{ id: string; cartonId: string; scannedAt: string | null; documentId: string; lineId: string }>(
    'warehouseDocumentCartons', 'id cartonId scannedAt documentId lineId', `{ lineId: { in: ${JSON.stringify([...lineById.keys()])} } }`);
  return { shipments, cartons: cartons.map(carton => {
    const line = lineById.get(carton.lineId);
    const doc = docs.get(carton.documentId);
    if (!line || !doc || line.documentId !== doc.id) throw new Error('Dữ liệu thùng không khớp phiếu xuất kho.');
    return { id: carton.id, cartonId: carton.cartonId, scannedAt: carton.scannedAt, quantity: 1, sku: line.sku,
      productName: line.productName, warehouseId: doc.warehouseId, shipmentId: shipmentByWarehouse.get(doc.warehouseId)!, documentCode: doc.code };
  }) };
}

export interface OrderCartonGroup {
  id: string;
  shipmentCode: string;
  documentCodes: string[];
  cartons: OrderCarton[];
}

async function fetchShipmentCartons(orderId: string): Promise<OrderShipmentCartonsRead> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    throw new Error('Mã đơn hàng không hợp lệ.');
  }
  const read = await graphql<{ entities: { orderShipmentCartonsRead: OrderShipmentCartonsRead } }>(`
    query OrderShipmentCartons($orderId: UUID!) {
      entities { orderShipmentCartonsRead(orderId: $orderId) {
        shipments { id warehouseId shipmentCode }
        cartons { id shipmentId warehouseId cartonId quantity sku productName documentCode scannedAt }
      } }
    }`, { orderId }).then(data => data.entities?.orderShipmentCartonsRead, (error: unknown) => {
    if (error instanceof Error && 'status' in error && error.status === 400 &&
        error.message === 'The field `orderShipmentCartonsRead` does not exist on the type `EntityQuery`.') {
      return fetchLegacyShipmentCartons(orderId);
    }
    throw error;
  });
  if (!Array.isArray(read?.shipments) || !Array.isArray(read.cartons)) throw new Error('Không tải được danh sách thùng.');
  const warehousesByShipment = new Map(read.shipments.map(shipment => [shipment.id, shipment.warehouseId]));
  if (read.cartons.some(carton => warehousesByShipment.get(carton.shipmentId) !== carton.warehouseId)) {
    throw new Error('Danh sách thùng không khớp chuyến giao.');
  }
  return { ...read, cartons: [...read.cartons].sort((a, b) => a.documentCode.localeCompare(b.documentCode, 'vi', { numeric: true })
    || a.cartonId.localeCompare(b.cartonId, 'vi', { numeric: true })) };
}

export async function fetchOrderCartons(orderId: string): Promise<OrderCarton[]> {
  return (await fetchShipmentCartons(orderId)).cartons;
}

export async function fetchOrderCartonGroups(orderId: string): Promise<OrderCartonGroup[]> {
  const { shipments, cartons } = await fetchShipmentCartons(orderId);
  const groups = new Map<string, OrderCartonGroup>(shipments.map(s => [s.id,
    { id: s.id, shipmentCode: s.shipmentCode, documentCodes: [], cartons: [] }]));
  for (const carton of cartons) {
    const group = groups.get(carton.shipmentId)!;
    group.cartons.push(carton);
    if (!group.documentCodes.includes(carton.documentCode)) group.documentCodes.push(carton.documentCode);
  }
  return [...groups.values()].sort((a, b) => a.shipmentCode.localeCompare(b.shipmentCode, 'vi', { numeric: true }));
}
