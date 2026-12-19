import type { DeliveryBilling } from './billingTypes';

export interface DeliveryWaveLine {
  productId: string;
  sku: string;
  quantity: number;
  sourceKey: string | null;
  sourceKind: 'Inventory' | 'Production' | 'Unscheduled';
}
export interface DeliveryWave {
  id: string;
  sequence: number;
  warehouseId: string | null;
  warehouseCode: string | null;
  deliveryDate: string | null;
  status: string;
  executionOrderId: string | null;
  documentCode: string | null;
  executionStatus: string | null;
  officialAmount: number | null;
  paymentStatus: string | null;
  version: number;
  canPrepare?: boolean;
  preparationOpensAt?: string | null;
  nextPreparationAttemptAt?: string | null;
  preparationError?: string | null;
  preparationBlockReason?: string | null;
  lines: DeliveryWaveLine[];
  booking?: DeliveryBooking;
  cancellationReason?: string | null;
}
export interface DeliveryWaveEdit {
  id?: string | null;
  warehouseId: string | null;
  deliveryDate: string | null;
  lines: DeliveryWaveLine[];
  booking?: DeliveryBooking;
}
export interface DeliveryPlan {
  billing?: DeliveryBilling | null;
  salesOrderId: string;
  isDemandOrder: boolean;
  parentSalesOrderId: string | null;
  planId: string | null;
  status: string;
  version: number;
  note: string | null;
  cutoffAt?: string | null;
  plannedAt?: string | null;
  impactReason?: string | null;
  requiresReconfirmation?: boolean;
  customerConfirmationValid?: boolean;
  customerConfirmedAt?: string | null;
  canWithdraw?: boolean;
  orderedQuantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  waves: DeliveryWave[];
  terms?: DeliveryTerms;
  acceptedLatestArrivalDate?: string | null;
  holdStatus?: 'Active' | 'Expired' | 'Released' | 'None';
  holdExpiresAt?: string | null;
  shortageState?: string;
  shortageDisposition?: string;
  shortageReason?: string | null;
  cancelledQuantity?: number;
  proposedCancelledQuantity?: number;
  termsAcknowledgement?: string | null;
  issues?: DeliveryIssue[];
  demandLines?: DeliveryDemandLine[];
  warehouses?: { id: string; code: string; name: string }[];
}

export interface DeliveryTerms {
  latestArrivalDate: string | null;
  minimumDeliveryCartons: number;
  maximumDeliveries: number;
  bookingRequired: boolean;
  customerPickup: boolean;
  holdHours: number;
  expiryAction: 'AwaitDecision' | 'AutoCancel';
}
export interface DeliveryBooking {
  status: 'NotRequired' | 'Pending' | 'Confirmed' | 'Cancelled';
  reference?: string | null;
  slotStart?: string | null;
  slotEnd?: string | null;
}
export interface DeliveryCancellation { productId: string; quantity: number }
export interface DeliveryDemandLine {
  productId: string; sku: string; productName: string;
  orderedQuantity: number; executionQuantity: number; cancelledQuantity: number;
  proposedCancelledQuantity: number; planningQuantity: number;
}
export interface DeliveryIssue { code: string; message: string; blocksWithoutCorrection: boolean; waveId?: string | null }
export interface SaveDeliveryOptions {
  terms?: DeliveryTerms; proposedCancellations?: DeliveryCancellation[];
  shortageDisposition?: string; shortageReason?: string;
}
export interface DeliveryRetailerPolicy {
  retailerId: string; version: number; terms: DeliveryTerms;
  maximumBackorderDays: number | null; agreementReference: string | null;
}
