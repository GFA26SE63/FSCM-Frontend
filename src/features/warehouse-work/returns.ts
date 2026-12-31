import { http, post, put } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import type { Shipment } from '@/features/shipments/types';

export interface WarehouseReturn {
  id: string;
  code: string;
  sourceKind: 'Delivery' | 'Claim' | 'ClaimSupplement' | 'DeliveryLoss';
  sourceId: string;
  warehouseId: string;
  status: string;
  expectedQuantity: number;
  receivedQuantity: number;
  version: number;
  postedAt?: string | null;
  createdAt?: string | null;
  collectionRetryAt?: string | null;
  discrepancyReason?: string | null;
  firstPostedAt?: string | null;
  /** Set when an administrator ended a collection that never became complete. */
  closure?: { decision: CloseDecision; reason: string; evidence?: string | null; closedAt: string } | null;
  /** Set on a supplement: the receipt it adds to. */
  original?: { receiptId: string; code: string; claimId: string; number: number } | null;
  supplements: { receiptId: string; code: string; number: number; status: string; receivedQuantity: number;
    discrepancyReason?: string | null; postedAt?: string | null }[];
  cartons: { labelId: string; qrCode: string; quantity: number; disposition?: string; note?: string; location?: string; inspectedQuantity?: number | null; quarantineQuantity?: number | null;
    posted?: boolean; sourceQrCode?: string | null }[];
}

interface ReplacementPicking {
  pickingVersion: number;
  pickedCartons: { qrCode: string; quantity: number }[];
}

export interface ReplacementIssue extends ReplacementPicking {
  createdAt?: string;
  orderId?: string;
  claimId: string;
  orderCode: string;
  sku: string;
  warehouseId: string;
  outstandingQuantity: number;
  version: number;
}

/** Exchange or credit everything approved, or only what the warehouse received. */
export type CloseDecision = 'ApprovedQuantity' | 'ReceivedQuantity';

const base = '/warehouse-documents/returns';
const replacementBase = '/warehouse-documents/replacement-issues';
export const warehouseReturnsApi = {
  list: () => graphql<{ warehouseReturnReads: WarehouseReturn[] }>(`
    query WarehouseReturns {
      warehouseReturnReads {
        id code sourceKind sourceId warehouseId status expectedQuantity receivedQuantity version createdAt postedAt collectionRetryAt discrepancyReason firstPostedAt
        original { receiptId code claimId number }
        closure { decision reason evidence closedAt }
        supplements { receiptId code number status receivedQuantity discrepancyReason postedAt }
        cartons { labelId qrCode quantity disposition note location inspectedQuantity quarantineQuantity posted sourceQrCode }
      }
    }`).then(data => data.warehouseReturnReads),
  open: (sourceKind: 'Delivery' | 'Claim', sourceId: string) => post<WarehouseReturn>(base, { sourceKind, sourceId }),
  collect: ({ id, version, file, replacePhoto = false }: { id: string; version: number; file: File; replacePhoto?: boolean }) => {
    const form = new FormData();
    form.append('expectedVersion', String(version));
    form.append('file', file);
    if (replacePhoto) form.append('replacePhoto', 'true');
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
  post: ({ receipt, discrepancyReason }: { receipt: WarehouseReturn; discrepancyReason: string }) =>
    post<WarehouseReturn>(`${base}/${receipt.id}/post`, { expectedVersion: receipt.version, discrepancyReason }),
  openSupplement: (receipt: WarehouseReturn) =>
    post<WarehouseReturn>(`${base}/${receipt.id}/supplements`, { expectedVersion: receipt.version }),
  reportDeliveryLoss: ({ id, version, reason, evidence }: { id: string; version: number; reason: string; evidence: string }) =>
    post<WarehouseReturn>(`/warehouse-documents/delivery-loss/${id}`, { expectedVersion: version, reason, evidence }),
  confirmDeliveryLoss: ({ id, version, vehicleEmpty }: { id: string; version: number; vehicleEmpty: boolean }) =>
    post<WarehouseReturn>(`/warehouse-documents/delivery-loss/${id}/confirm`, { expectedVersion: version, vehicleEmpty }),
  redeliveryIssues: () => graphql<{ redeliveryIssueReads: {
    shipmentId: string; shipmentCode: string; orderCode: string; warehouseCode: string; warehouseId: string;
    outstandingQuantity: number; version: number; createdAt: string; partiallyDelivered: boolean;
  }[] }>(`
    query RedeliveryIssues {
      redeliveryIssueReads { shipmentId shipmentCode orderCode warehouseCode warehouseId outstandingQuantity version createdAt partiallyDelivered }
    }
    `).then(data => data.redeliveryIssueReads),
  issueRedelivery: ({ id, version, qrCodes }: { id: string; version: number; qrCodes: string[] }) =>
    post<Shipment>(`/warehouse-documents/redelivery-issues/${id}`, { expectedVersion: version, qrCodes }),
  closeCollection: ({ id, version, ...body }: { id: string; version: number; decision: CloseDecision; reason: string; evidence?: string }) =>
    post<WarehouseReturn>(`${base}/${id}/close-collection`, { expectedVersion: version, ...body }),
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
  replacementIssues: () => graphql<{ replacementIssueReads: ReplacementIssue[] }>(`
    query ReplacementIssues {
      replacementIssueReads { claimId orderCode orderId createdAt sku warehouseId outstandingQuantity version pickingVersion pickedCartons { qrCode quantity } }
    }`).then(data => data.replacementIssueReads),
};
