export interface QuoteLine {
  waveId: string;
  productId: string;
  sku: string;
  quantity: number;
  sourceKind: string;
  productionDate?: string | null;
  expirationDate?: string | null;
  deliveryDate?: string | null;
  baseUnitPrice: number;
  remainingPercent?: number | null;
  ceilingUnitPrice: number;
  projectedAmount: number;
  mlorEligible: boolean;
}

export interface ReceiptInvoiceLine {
  productId: string;
  sku: string;
  batchCode: string;
  quantity: number;
  remainingPercent: number;
  ceilingUnitPrice: number;
  actualUnitPrice: number;
  unitPrice: number;
  amount: number;
}

export interface ReceiptInvoice {
  id: string;
  invoiceCode: string;
  executionOrderId: string;
  documentCode: string;
  issuedAt: string;
  status: string;
  paymentMethod: 'Credit' | 'Prepaid';
  paymentStatus: string;
  dueDate?: string | null;
  amount: number;
  paidAmount: number;
  outstandingAmount: number;
  creditAmount: number;
  lines: ReceiptInvoiceLine[];
}

export interface DeliveryBilling {
  purchaseOrderCode: string | null;
  salesOrderCode: string;
  fulfillmentStatus: string;
  paymentStatus: string;
  quoteStatus: string;
  quotedAmount: number;
  invoicedAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  creditAmount: number;
  lines: QuoteLine[];
  invoices: ReceiptInvoice[];
}

export type OrderBillingStatus = Pick<DeliveryBilling,
  'fulfillmentStatus' | 'paymentStatus' | 'purchaseOrderCode' | 'quotedAmount' | 'quoteStatus'> & {
    id: string;
    deliveryAmount?: number | null;
  };
