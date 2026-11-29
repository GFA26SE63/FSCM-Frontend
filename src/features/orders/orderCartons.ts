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
  const data = await graphql<{ entities: { orderShipmentCartonsRead: OrderShipmentCartonsRead } }>(`
    query OrderShipmentCartons($orderId: UUID!) {
      entities { orderShipmentCartonsRead(orderId: $orderId) {
        shipments { id warehouseId shipmentCode }
        cartons { id shipmentId warehouseId cartonId quantity sku productName documentCode scannedAt }
      } }
    }`, { orderId });
  const read = data.entities?.orderShipmentCartonsRead;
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
