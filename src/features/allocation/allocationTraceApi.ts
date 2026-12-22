import { http } from '@/shared/api/http';
import type { TraceCandidate, TraceScore, TraceWeights } from '@/features/orders/types';

export const allocationTracePermission = 'api:PurchaseOrderBatches.Trace';
export const allocationTracePath = (runId: string) => '/allocation/runs/' + encodeURIComponent(runId) + '/trace';

export type CheckedBatch = TraceCandidate & { expiresAt?: string | null };
export interface AllocationLineAudit {
  lineId: string;
  sku: string;
  filters: CheckedBatch[];
  excluded: CheckedBatch[] | null;
  scores: TraceScore[];
  totalShelfLifeHours: number | null;
  orderedQuantity: number | null;
  mlorSource: string | null;
  mlorRatio: number | null;
  minimumLifeHours: number | null;
  requiredShelfLifeHours: number | null;
  deliveryDeadline: string | null;
  shortageQuantity: number | null;
}

export interface AllocationPrice {
  lineId: string;
  batchId: string;
  batchCode: string;
  warehouseCode: string;
  quantity: number;
  unitPrice: number;
  postPromotionUnitPrice: number;
  shelfLifeDiscountPerUnit: number;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  pricingExplanation: string | null;
}

export interface AllocationRunAudit {
  weights: TraceWeights;
  lines: AllocationLineAudit[];
  allocations: AllocationPrice[] | null;
  queuedAt: string | null;
  lockedPricing: boolean | null;
}

interface Attempt {
  runId: string;
  runCode: string;
  attemptNumber: number;
  startedAt: string;
  cutoffAt: string | null;
  status: string;
}

export interface AllocationAttemptTrace extends Attempt {
  orderId: string;
  requestCode: string;
  retailerName: string;
  serverReceivedAt: string;
  completedAt: string | null;
  approvedAt: string | null;
  failure: string | null;
  attempts: Attempt[];
  batchOrders: { runId: string; requestCode: string; startedAt: string; status: string }[];
  audit: AllocationRunAudit | null;
}

export async function getAllocationTrace(runId: string, signal: AbortSignal) {
  return (await http.get<AllocationAttemptTrace>(
    '/allocation/purchase-order-batches/' + encodeURIComponent(runId) + '/trace', { signal },
  )).data;
}
