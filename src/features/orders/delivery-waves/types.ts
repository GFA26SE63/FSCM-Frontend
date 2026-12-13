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
  lines: DeliveryWaveLine[];
}
export interface DeliveryWaveEdit {
  warehouseId: string | null;
  deliveryDate: string | null;
  lines: DeliveryWaveLine[];
}
export interface DeliveryPlan {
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
  canWithdraw?: boolean;
  orderedQuantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  waves: DeliveryWave[];
}
