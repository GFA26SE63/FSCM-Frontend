import type { DeliveryPlan, DeliveryWave, DeliveryWaveEdit } from './types';

export function splitDeliveryWave(wave: DeliveryWaveEdit): DeliveryWaveEdit[] {
  const kinds = [...new Set(wave.lines.map(line => line.sourceKind))];
  if (kinds.length > 1) return kinds.map(kind => ({ ...wave, lines: wave.lines.filter(line => line.sourceKind === kind).map(line => ({ ...line })) }));
  const first = wave.lines.map(line => ({ ...line, quantity: Math.ceil(line.quantity / 2) }));
  const second = wave.lines.map(line => ({ ...line, quantity: Math.floor(line.quantity / 2) })).filter(line => line.quantity > 0);
  if (!second.length) return [{ ...wave, lines: first }];
  return [{ ...wave, lines: first }, { ...wave, lines: second }];
}


export function canPrepareWave(wave: Pick<DeliveryWave, 'canPrepare' | 'warehouseId' | 'deliveryDate' | 'lines'>): boolean {
  return Boolean(wave.warehouseId && wave.deliveryDate && (wave.canPrepare ??
    (wave.lines.length > 0 && wave.lines.every(line => line.sourceKind === 'Inventory'))));
}

export function canWithdrawDemandPlan(plan: Pick<DeliveryPlan, 'status' | 'waves' | 'canWithdraw'>): boolean {
  if (plan.canWithdraw != null) return plan.canWithdraw;
  return !['Completed', 'Withdrawn', 'Cancelled', 'Rejected'].includes(plan.status) &&
    plan.waves.every(wave => !wave.executionOrderId || ['Withdrawn', 'Cancelled', 'QuoteRejected', 'QuoteExpired'].includes(wave.executionStatus ?? ''));
}
