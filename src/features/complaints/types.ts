export interface ComplaintEvidence {
  id: string;
  fileName: string;
  contentType: string;
  /** Short-lived read URL (SAS). */
  url: string;
  uploadedAt: string;
}

export interface Complaint {
  origin?: 'POD' | 'AfterReceipt';
  goodsCustody?: 'Driver' | 'Retailer' | null;
  rootSalesOrderId?: string | null;
  id: string;
  code: string;
  salesOrderId: string;
  orderCode: string;
  shipmentWarehouseId?: string | null;
  shipmentWarehouseCode?: string | null;
  shipmentWarehouseName?: string | null;
  returnWarehouseId?: string | null;
  returnWarehouseCode?: string | null;
  returnWarehouseName?: string | null;
  retailerCode: string;
  retailerName: string;
  sku: string;
  productName: string;
  expectedQuantity: number;
  actualQuantity: number;
  issueType: 'Shortage' | 'Damaged' | 'Return';
  reasonCode?: string | null;
  reasonName?: string | null;
  requestedHandling?: 'Replacement' | 'DebtOffset' | 'CashRefund' | null;
  requestedHandlingName?: string | null;
  status: 'Open' | 'Approved' | 'Rejected' | 'Resolved' | 'Cancelled';
  /** Raw backend status: Submitted | UnderReview | Approved | Rejected | Resolved. */
  reviewStatus?: 'Submitted' | 'UnderReview' | 'Approved' | 'Rejected' | 'Resolved' | 'Cancelled';
  /** The approved resolution can differ from the retailer's request. */
  resolutionType?: 'FinancialAdjustment' | 'Replacement' | null;
  /** Latest reason Admin/Operator asked the retailer for more evidence. */
  evidenceRequestReason?: string | null;
  /** When the retailer answered the latest evidence request; empty while still waiting. */
  evidenceSuppliedAt?: string | null;
  labelCode: string | null;
  note: string | null;
  evidenceUrl: string | null;
  createdAt: string;
  response: string | null;
  finalUnitPrice: number;
  adjustmentAmount: number;
  requestType?: 'Complaint' | 'Return' | 'DamagedCollection';
  settlementMethod?: 'DebtOffset' | 'CashRefund' | 'None';
  approvedSettlementMethod?: 'DebtOffset' | 'CashRefund' | 'None' | null;
  orderPaymentMethod?: 'Prepaid' | 'Credit' | null;
  requestedQuantity?: number;
  approvedQuantity?: number | null;
  handledQuantity?: number | null;
  requiresCollection?: boolean;
  physicalHandlingCompleted?: boolean;
  warehouseReceiptRequired?: boolean;
  financialAdjustmentApplied?: boolean;
  debtOffsetAmount?: number;
  refundAmount?: number;
  refundId?: string | null;
  refundStatus?: string | null;
  warehouseReturnStatus?: string | null;
  warehouseReturnCode?: string | null;
  warehouseReturnId?: string | null;
  zeroCollectionWaived?: boolean;
  warehouseReturnReceivedQuantity?: number | null;
  collectionRetryAt?: string | null;
  warehouseReturnVersion?: number | null;
  replacementShipmentId?: string | null;
  replacementStatus?: string | null;
  version?: number;
  documents?: {id: string; code: string; kind: 'ReturnOrder' | 'CollectionOrder'; status: 'Pending' | 'Completed' | 'Waived';
    approvedQuantity: number; actualQuantity: number | null; completedAt: string | null; note: string | null; evidenceReference: string | null}[];
}

/** Status code shown to staff; an open claim under review is split by whose turn it is. */
export const complaintStatusCode = (c: Pick<Complaint, 'status' | 'reviewStatus' | 'evidenceSuppliedAt'>) =>
  c.reviewStatus !== 'UnderReview' ? c.status : c.evidenceSuppliedAt ? 'EvidenceSupplied' : 'UnderReview';

export const requestTypeLabel = (type?: string) => type === 'Return' ? 'Trả hàng' : type === 'DamagedCollection' ? 'Thu hồi hàng hỏng' : 'Khiếu nại đơn hàng';
export const settlementLabel = (method?: string | null) => method === 'CashRefund' ? 'Hoàn tiền' : method === 'None' ? 'Thu hồi, không bồi hoàn' : 'Cấn trừ công nợ';
export const complaintRefundStatus = (status?: string | null) => status === 'Refunded' ? 'Đã hoàn tiền'
  : status === 'AwaitingVerification' ? 'Chờ xác minh chuyển tiền'
    : status === 'EvidenceRejected' ? 'Cần bổ sung bằng chứng chuyển tiền' : 'Chờ chi trả';
