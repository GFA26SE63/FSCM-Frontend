import { http, post, put } from '@/shared/api/http';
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

interface ReplacementPicking {
  pickingVersion: number;
  pickedCartons: { qrCode: string; quantity: number }[];
}

export interface ReplacementIssue extends ReplacementPicking {
  claimId: string;
  orderCode: string;
  sku: string;
  warehouseId: string;
  outstandingQuantity: number;
  version: number;
}

const base = '/warehouse-documents/returns';
const replacementBase = '/warehouse-documents/replacement-issues';
export const warehouseReturnsApi = {
  list: () => http.get<WarehouseReturn[]>(base).then(response => response.data),
  open: (sourceKind: 'Delivery' | 'Claim', sourceId: string) => post<WarehouseReturn>(base, { sourceKind, sourceId }),
  collect: ({ id, version, file }: { id: string; version: number; file: File }) => {
    const form = new FormData();
    form.append('expectedVersion', String(version));
    form.append('file', file);
    return http.post<WarehouseReturn>(`${base}/${id}/collect`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60_000,
    }).then(response => response.data);
  },
  collectionPhoto: (id: string) =>
    http.get<{ url: string | null }>(`${base}/${id}/collection-photo`).then(response => response.data.url),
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
    post<Shipment>(`${replacementBase}/${claimId}`, { expectedVersion: version, qrCodes }),
  saveReplacementPicking: ({ claimId, version, qrCodes }: { claimId: string; version: number; qrCodes: string[] }) =>
    put<ReplacementPicking>(`${replacementBase}/${claimId}/picking`, { expectedVersion: version, qrCodes }),
  replacementIssues: () => http.get<ReplacementIssue[]>(replacementBase).then(response => response.data),
};
