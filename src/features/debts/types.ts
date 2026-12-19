export type ReceivableStatus = 'Unpaid' | 'PartiallyPaid' | 'Paid' | 'Overdue' | 'Cancelled';
export interface Receivable {
  id: string;
  orderId: string;
  orderCode: string;
  hasDeliveryInvoice: boolean;
  invoiceCode: string | null;
  orderStatus: string;
  orderPaymentMethod: string;
  retailerId: string;
  retailerCode: string;
  retailerName: string;
  salesUserId: string;
  creditTermDays: number;
  deliveredDate: string | null;
  dueDate: string | null;
  amount: number;
  adjustedAmount: number;
  confirmedAmount: number;
  outstandingAmount: number;
  pendingRefundAmount: number;
  refundedAmount: number;
  refundDueAmount: number;
  status: ReceivableStatus;
  paidDate: string | null;
  confirmedByUserId: string | null;
  collectionMethod: 'Cash' | 'BankTransfer' | null;
  version: number;
}
