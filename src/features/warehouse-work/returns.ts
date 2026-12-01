import { http, post } from '@/shared/api/http';
import type { Shipment } from '@/features/shipments/types';

export interface WarehouseReturn {
  id: string;
  code: string;
  sourceKind: 'Delivery' | 'Claim' | 'DeliveryLoss';
  sourceId: string;
  warehouseId: string;
  status: string;
  expectedQuantity: number;
  receivedQuantity: number;
  version: number;
  collectionRetryAt?: string | null;
  cartons: { labelId: string; qrCode: string; quantity: number; disposition?: string; note?: string; location?: string; inspectedQuantity?: number | null;
    posted?: boolean; sourceQrCode?: string | null }[];
}

const base = '/warehouse-documents/returns';
export const warehouseReturnsApi = {
  list: () => http.get<WarehouseReturn[]>(base).then(response => response.data),
  open: (sourceKind: 'Delivery' | 'Claim', sourceId: string) => post<WarehouseReturn>(base, { sourceKind, sourceId }),
  collect: ({ id, version, evidence }: { id: string; version: number; evidence: string }) =>
    post<WarehouseReturn>(`${base}/${id}/collect`, { expectedVersion: version, evidence }),
  inspect: ({ receipt, ...body }: {
    receipt: WarehouseReturn; qrCode: string; disposition: string; note: string; location: string;
    quantity?: number; quarantineQuantity?: number;
  }) => post<WarehouseReturn>(`${base}/${receipt.id}/inspect`, { expectedVersion: receipt.version, ...body }),
  post: ({ receipt, discrepancyReason, retryAt }: { receipt: WarehouseReturn; discrepancyReason: string; retryAt?: string }) =>
    post<WarehouseReturn>(`${base}/${receipt.id}/post`, { expectedVersion: receipt.version, discrepancyReason, retryAt }),
  reportDeliveryLoss: ({ id, version, reason, evidence }: { id: string; version: number; reason: string; evidence: string }) =>
    post<WarehouseReturn>(`/warehouse-documents/delivery-loss/${id}`, { expectedVersion: version, reason, evidence }),
  confirmDeliveryLoss: ({ id, version, vehicleEmpty }: { id: string; version: number; vehicleEmpty: boolean }) =>
    post<WarehouseReturn>(`/warehouse-documents/delivery-loss/${id}/confirm`, { expectedVersion: version, vehicleEmpty }),
  redeliveryIssues: () => http.get<{ shipmentId: string; shipmentCode: string; orderCode: string; warehouseCode: string;
    outstandingQuantity: number; version: number }[]>('/warehouse-documents/redelivery-issues').then(response => response.data),
  issueRedelivery: ({ id, version, qrCodes }: { id: string; version: number; qrCodes: string[] }) =>
    post<Shipment>(`/warehouse-documents/redelivery-issues/${id}`, { expectedVersion: version, qrCodes }),
  resolveZeroCollection: ({ id, version, ...body }: {
    id: string; version: number; decision: 'Retry' | 'Close' | 'Waive'; reason: string; evidence?: string; retryAt?: string;
  }) => post<WarehouseReturn>(`${base}/${id}/zero-collection`, { expectedVersion: version, ...body }),
  closeUndelivered: ({ id, version, reason }: { id: string; version: number; reason: string }) =>
    post<WarehouseReturn>(`${base}/${id}/close-undelivered`, { expectedVersion: version, reason }),
  dispose: ({ receipt, qrCode, reason, releaseToStock }: { receipt: WarehouseReturn; qrCode: string; reason: string; releaseToStock: boolean }) =>
    post<WarehouseReturn>(`${base}/${receipt.id}/dispose`, { expectedVersion: receipt.version, qrCode, reason, releaseToStock }),
  issueReplacement: ({ claimId, version, qrCodes }: { claimId: string; version: number; qrCodes: string[] }) =>
    post<Shipment>(`/warehouse-documents/replacement-issues/${claimId}`, { expectedVersion: version, qrCodes }),
  replacementIssues: () => http.get<{ claimId: string; orderCode: string; sku: string; outstandingQuantity: number; version: number }[]>('/warehouse-documents/replacement-issues').then(response => response.data),
};
