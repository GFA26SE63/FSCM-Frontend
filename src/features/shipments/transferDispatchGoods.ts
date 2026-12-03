import { graphql } from '@/shared/api/graphql';
import type { CartonTableRow } from '@/features/orders/orderCartons';

interface Line { id: string; productId: string; sku: string; productName: string; quantity: number }
interface Carton { id: string; lineId: string; cartonId: string; scannedAt: string | null }
interface TransferDispatchGoodsRead {
  documentCode: string;
  warehouseId: string;
  lines: Line[];
  cartons: Carton[];
}
export interface TransferDispatchProduct {
  productId: string; sku: string; productName: string; quantity: number; cartons: CartonTableRow[];
}

export async function fetchTransferDispatchGoods(transferId: string): Promise<TransferDispatchProduct[]> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(transferId)) throw new Error('Mã lệnh điều phối không hợp lệ.');
  const { entities } = await graphql<{ entities: { transferDispatchGoodsRead: TransferDispatchGoodsRead | null } }>(`
    query TransferDispatchGoods($transferId: UUID!) {
      entities {
        transferDispatchGoodsRead(transferId: $transferId) {
          documentCode warehouseId
          lines { id productId sku productName quantity }
          cartons { id lineId cartonId scannedAt }
        }
      }
    }
  `, { transferId });
  const snapshot = entities.transferDispatchGoodsRead;
  if (!snapshot) throw new Error('Không tìm thấy hoặc không có quyền xem phiếu xuất luân chuyển.');
  const { lines, cartons, warehouseId, documentCode } = snapshot;
  const lineById = new Map(lines.map(line => [line.id, line]));
  const groups = new Map<string, TransferDispatchProduct>();
  for (const line of lines) {
    const current = groups.get(line.productId);
    if (current) current.quantity += line.quantity;
    else groups.set(line.productId, { productId: line.productId, sku: line.sku, productName: line.productName, quantity: line.quantity, cartons: [] });
  }
  for (const carton of cartons) {
    const line = lineById.get(carton.lineId);
    if (!line) throw new Error('Dữ liệu thùng không khớp phiếu xuất luân chuyển.');
    groups.get(line.productId)!.cartons.push({ ...carton, quantity: 1, sku: line.sku, productName: line.productName, warehouseId, documentCode });
  }
  for (const product of groups.values()) product.cartons.sort((a, b) => a.cartonId.localeCompare(b.cartonId, 'vi', { numeric: true }));
  return [...groups.values()].sort((a, b) => a.sku.localeCompare(b.sku, 'vi', { numeric: true }));
}
