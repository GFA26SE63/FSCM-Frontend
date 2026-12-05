export interface DisposalLine {
  sku: string; productName: string; batchCode: string; expiry: string; qty: number;
  targetKind?: string | null; targetCode?: string | null; cartonCodes?: string[] | null;
}
export interface Disposal {
  code: string; warehouseCode: string; warehouseName: string; createdAt: string; createdBy: string; reason: string;
  method: 'Tiêu hủy tại kho' | 'Trả nhà cung cấp'; batchCount: number; totalQty: number; totalValue: number | null; lines: DisposalLine[];
}
export interface DisposalCandidate {
  batchCode: string; warehouseCode: string; warehouseName: string; sku: string; productName: string; expiry: string; daysOverdue: number; qty: number; value: number | null;
}
export interface LockedDisposalTarget {
  id: string; kind: 'Batch' | 'Pallet' | 'Carton'; code: string;
  warehouseCode: string; warehouseName: string; batchCodes: string[]; qty: number;
}
export const disposalTargetNames: Record<string, string> = { Batch: 'Lô hàng', Pallet: 'Pallet', Carton: 'Thùng' };
export interface DisposalInput { batchCodes: string[]; method: Disposal['method']; operationId: string; lockedTargetIds?: string[]; reason?: string }
