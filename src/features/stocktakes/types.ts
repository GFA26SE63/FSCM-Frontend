export type StocktakeStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Cancelled';
export interface StocktakeWarehouse { id: string; code: string; name: string; regionId?: string | null; regionName?: string | null }
export interface StocktakeCandidate {
  batchId: string; batchCode: string; sku: string; productName: string; expirationDate: string | null;
  physicalQuantity: number; reservedQuantity: number; lockedQuantity: number; qrTracked: boolean;
}
export interface StocktakeLabel {
  id: string; qrCode: string; quantity: number; status: string; counted: boolean; recoverable: boolean;
}
export interface StocktakeLine {
  id: string; batchId: string; batchCode: string; sku: string; productName: string; expirationDate: string | null;
  systemQuantity: number; reservedQuantity: number; lockedQuantity: number; actualQuantity: number | null;
  difference: number | null; reason: string | null; qrTracked: boolean; stale: boolean; labels: StocktakeLabel[];
}
export interface Stocktake {
  id: string; code: string; warehouseId: string; warehouseName: string; status: StocktakeStatus; version: number;
  createdByUserId: string; createdByName: string; createdAt: string; snapshotAt: string; submittedAt: string | null;
  reviewedAt: string | null; reviewedByName: string | null; note: string | null; reviewNote: string | null;
  lineCount: number; differenceCount: number; lines: StocktakeLine[];
}
export interface StocktakePage { items: Stocktake[]; totalCount: number; page: number; pageSize: number }
export interface StocktakeCreateInput { operationId: string; warehouseId: string; batchIds: string[]; note: string | null }
export interface CountEdit { quantity: string; reason: string; labelIds: string[] }
export type CountEdits = Record<string, CountEdit>;
export interface CountInput { lineId: string; actualQuantity: number | null; reason: string | null; countedLabelIds: string[] }
export type StocktakeAction = 'submit' | 'refresh' | 'cancel' | 'approve' | 'reject';
