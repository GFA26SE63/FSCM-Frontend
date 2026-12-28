import { post, put } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import type { Complaint, ComplaintEvidence } from './types';

export type ComplaintDecision = 'requestEvidence' | 'approve' | 'reject';

const findId = async (code: string, id?: string) => {
  const resolved = id ?? (await complaintApi.list()).find((x) => x.code === code)?.id;
  if (!resolved) throw new Error('Complaint not found');
  return resolved;
};

export const complaintApi = {
  list: () => graphql<{ entities: { complaintReads: Complaint[] } }>(`query ComplaintReads { entities { complaintReads { id code origin goodsCustody rootSalesOrderId orderCode shipmentWarehouseId shipmentWarehouseCode shipmentWarehouseName returnWarehouseId returnWarehouseCode returnWarehouseName retailerCode retailerName sku productName expectedQuantity actualQuantity issueType reasonCode reasonName requestedHandling requestedHandlingName status reviewStatus resolutionType evidenceRequestReason evidenceSuppliedAt labelCode note evidenceUrl createdAt response finalUnitPrice adjustmentAmount salesOrderId financialAdjustmentApplied requestType settlementMethod approvedSettlementMethod orderPaymentMethod requestedQuantity approvedQuantity handledQuantity requiresCollection physicalHandlingCompleted warehouseReceiptRequired warehouseReturnStatus warehouseReturnCode warehouseReturnId warehouseReturnVersion zeroCollectionWaived warehouseReturnReceivedQuantity collectionRetryAt replacementShipmentId replacementStatus debtOffsetAmount refundAmount refundId refundStatus version documents { id code kind status approvedQuantity actualQuantity completedAt note evidenceReference } } } }`).then(x => x.entities.complaintReads),
  get: (code: string) => complaintApi.list().then((items) => items.find((x) => x.code === code) ?? Promise.reject(new Error('Complaint not found'))),
  resolve: async (v: { code: string; result: string; approved: boolean; id?: string }) => {
    const id = await findId(v.code, v.id);
    return post<Complaint>(`/complaints/${id}/resolve`, { result: v.result, approved: v.approved });
  },
  evidence: (id: string) => graphql<{ complaintEvidenceReads: ComplaintEvidence[] }>(`query ComplaintEvidenceReads($id: UUID!) { complaintEvidenceReads(id: $id) { id fileName contentType url uploadedAt } }`, { id }).then(data => data.complaintEvidenceReads),
  /** F62: review actions. Admin approves/rejects; Admin or Operator requests more evidence. */
  decide: async (v: { code: string; decision: ComplaintDecision; text: string; id?: string;
    approvedQuantity?: number; settlementMethod?: string; expectedVersion?: number; waivePhysicalHandling?: boolean; waiverReason?: string; resolutionType?: string }) => {
    const id = await findId(v.code, v.id);
    switch (v.decision) {
      case 'requestEvidence':
        return put<Complaint>(`/complaints/${id}/request-evidence`, { reason: v.text });
      case 'reject':
        return post<Complaint>(`/complaints/${id}/reject`, { reason: v.text,
          ...(v.expectedVersion === undefined ? {} : { expectedVersion: v.expectedVersion }) });
      default:
        return post<Complaint>(`/complaints/${id}/approve`, { note: v.text,
          ...(v.approvedQuantity === undefined ? {} : { approvedQuantity: v.approvedQuantity }),
          ...(v.settlementMethod === undefined ? {} : { settlementMethod: v.settlementMethod }),
          ...(v.expectedVersion === undefined ? {} : { expectedVersion: v.expectedVersion }),
          ...(v.resolutionType ? { resolutionType: v.resolutionType } : {}),
          ...(v.waivePhysicalHandling ? { waivePhysicalHandling: true, waiverReason: v.waiverReason } : {}),
        });
    }
  },
  completeHandling: (v: { id: string; expectedVersion: number; actualQuantity: number; completedAt: string; note: string; evidenceReference: string }) =>
    post<Complaint>(`/complaints/${v.id}/complete-handling`, { expectedVersion: v.expectedVersion, actualQuantity: v.actualQuantity,
      completedAt: v.completedAt, note: v.note, evidenceReference: v.evidenceReference }),
};
