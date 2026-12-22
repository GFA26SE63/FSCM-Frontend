import { http } from '@/shared/api/http';
import type { DeliveryWaveLine } from '@/features/orders/delivery-waves/types';
import type { AllocationScore, AllocationWeights } from './components/AllocationScores';

type SourceKind = DeliveryWaveLine['sourceKind'];
interface DeliveryAttempt {
  runId: string;
  version: number;
  plannedAt: string;
}
export interface DeliveryTraceDemand {
  productId: string;
  sku: string;
  quantity: number;
  shelfLifeHours: number;
  minimumLifeRatio: number;
  minimumLifeHours: number | null;
  balance?: { ordered: number; consumed: number; cancelled: number; proposedCancellation: number } | null;
}
export interface DeliveryTraceSource {
  key: string;
  productId: string;
  kind: SourceKind;
  warehouseId: string;
  warehouseCode: string | null;
  batchCode: string | null;
  sourceVersion: number;
  quantity: number;
  availableQuantity: number;
  availableDate: string | null;
  usableThroughDate: string | null;
  estimatedArrivalAt: string | null;
  expiresAt: string | null;
  distanceMeters: number | null;
}
interface DeliveryPart {
  productId: string;
  quantity: number;
  sourceKind: SourceKind;
  sourceKey: string | null;
  warehouseId: string | null;
  deliveryDate: string | null;
  groupId?: string | null;
}
export interface DeliveryTrace extends DeliveryAttempt {
  attempts: DeliveryAttempt[];
  orderCode: string;
  manualRun: boolean;
  priorityRank: number;
  orderCount: number;
  receivedAt: string;
  cutoffAt: string | null;
  notBeforeDate: string | null;
  manualPreserved: boolean;
  weights: AllocationWeights;
  demand: DeliveryTraceDemand[];
  sources: DeliveryTraceSource[];
  selections: { productId: string; quantity: number; scores: AllocationScore[] }[];
  deliveries: DeliveryPart[];
}

export async function getDeliveryTrace(orderId: string, runId: string | null, signal: AbortSignal) {
  const response = await http.get<DeliveryTrace>(`/delivery-planning/${encodeURIComponent(orderId)}/trace`, {
    params: runId ? { runId } : undefined, signal,
  });
  return response.status === 204 ? null : response.data;
}

export const sourceLabel: Record<SourceKind, string> = {
  Inventory: 'Tồn kho', Production: 'Sản xuất', Unscheduled: 'Chưa có lịch',
};

export function sourceName(source: DeliveryTraceSource) {
  if (source.batchCode) return source.batchCode;
  const id = source.key.split(':').pop()?.slice(0, 8);
  return `${sourceLabel[source.kind]} · ${id}${source.sourceVersion ? ' · v' + source.sourceVersion : ''}`;
}

export function blockedSource(source: DeliveryTraceSource, notBeforeDate: string | null) {
  if (!source.availableQuantity) return 'Đã giữ hết';
  if (!source.availableDate) return 'Thiếu ngày đến';
  const earliest = notBeforeDate && notBeforeDate > source.availableDate ? notBeforeDate : source.availableDate;
  if (source.usableThroughDate && source.usableThroughDate < earliest) return 'Không đủ hạn đến ngày giao';
  return null;
}

export function totalFrom(parts: DeliveryPart[], kind: SourceKind) {
  return parts.reduce((total, part) => total + (part.sourceKind === kind ? part.quantity : 0), 0);
}

// The selected quantity at the scoring stage can differ from the delivered part.
// Only subtract saved scheduled parts, in the order the planner emitted them.
export function deliveryTimeline(quantity: number, parts: DeliveryPart[], sources: DeliveryTraceSource[]) {
  const bySource = new Map(sources.map(s => [s.key, s]));
  let remaining = quantity;
  const rows = parts.map(part => {
    const source = part.sourceKey ? bySource.get(part.sourceKey) : null;
    const before = remaining;
    if (part.sourceKind !== 'Unscheduled') remaining -= part.quantity;
    return { ...part, source, before, remaining };
  });
  return { rows, remaining };
}

// Mirror ApplyProposal's grouping key. A retained manual wave can mix source kinds.
export function proposedWaves(trace: DeliveryTrace) {
  const groups = new Map<string, DeliveryPart[]>();
  const warehouses = new Map(trace.sources.map(s => [s.warehouseId, s.warehouseCode]));
  const products = new Map(trace.demand.map(d => [d.productId, d.sku]));
  for (const part of trace.deliveries) {
    if (!part.deliveryDate) continue;
    const key = [part.groupId ?? part.sourceKind, part.warehouseId, part.deliveryDate].join('/');
    const group = groups.get(key);
    if (group) group.push(part);
    else groups.set(key, [part]);
  }
  return Array.from(groups.values(), group => {
    const first = group[0];
    const amounts = new Map<string, number>();
    for (const p of group) amounts.set(p.productId, (amounts.get(p.productId) ?? 0) + p.quantity);
    return {
      date: first.deliveryDate,
      warehouse: first.warehouseId ? warehouses.get(first.warehouseId) ?? first.warehouseId : '—',
      source: first.groupId ? 'Giữ lịch chỉnh tay' : sourceLabel[first.sourceKind],
      items: Array.from(amounts, ([id, quantity]) => ({ sku: products.get(id), quantity })),
      total: group.reduce((total, item) => total + item.quantity, 0),
    };
  });
}
