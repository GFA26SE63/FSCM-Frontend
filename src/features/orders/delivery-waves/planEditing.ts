import type { DeliveryPlan, DeliveryWave, DeliveryWaveEdit, DeliveryWaveLine, DeliveryCancellation } from './types';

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

export function editableDeliveryWaves(plan: Pick<DeliveryPlan, 'waves'>): DeliveryWaveEdit[] {
  return plan.waves.filter(w => !w.executionOrderId && w.status !== 'Cancelled' && w.status !== 'Preparing' && w.warehouseId && w.deliveryDate)
    .map(w => {
      const grouped = new Map<string, DeliveryWaveLine>();
      for (const line of w.lines) {
        const old = grouped.get(line.productId);
        grouped.set(line.productId, old ? { ...old, quantity: old.quantity + line.quantity } : { ...line });
      }
      return { id: w.id, warehouseId: w.warehouseId, deliveryDate: w.deliveryDate,
        booking: w.booking ? { ...w.booking } : { status: 'NotRequired' }, lines: [...grouped.values()] };
    });
}

export function unassignedDeliveryLines(plan: Pick<DeliveryPlan, 'demandLines' | 'waves'>,
  waves: DeliveryWaveEdit[], cancellations: DeliveryCancellation[]): DeliveryWaveLine[] {
  const demand = new Map<string, DeliveryWaveLine>();
  if (plan.demandLines?.length) {
    for (const line of plan.demandLines) demand.set(line.productId, { productId: line.productId,
      sku: line.sku, quantity: line.planningQuantity + line.proposedCancelledQuantity, sourceKind: 'Unscheduled', sourceKey: null });
  } else {
    for (const wave of plan.waves.filter(w => !w.executionOrderId && w.status !== 'Cancelled')) for (const line of wave.lines) {
      const current = demand.get(line.productId);
      demand.set(line.productId, { ...line, sourceKind: 'Unscheduled', sourceKey: null, quantity: (current?.quantity ?? 0) + line.quantity });
    }
  }
  return [...demand.values()].map(line => ({ ...line, quantity: line.quantity
    - waves.flatMap(w => w.lines).filter(l => l.productId === line.productId).reduce((sum, l) => sum + l.quantity, 0)
    - cancellations.filter(l => l.productId === line.productId).reduce((sum, l) => sum + l.quantity, 0) }))
    .filter(line => line.quantity !== 0);
}

export function splitDraftDelivery(wave: DeliveryWaveEdit): DeliveryWaveEdit[] {
  let parts = splitDeliveryWave(wave);
  if (parts.length === 1 && wave.lines.length > 1) {
    const middle = Math.ceil(wave.lines.length / 2);
    parts = [{ ...wave, lines: wave.lines.slice(0, middle).map(l => ({ ...l })) },
      { ...wave, lines: wave.lines.slice(middle).map(l => ({ ...l })) }];
  }
  return parts.map((part, index) => ({ ...part, id: index === 0 ? wave.id : undefined,
    booking: index === 0 ? wave.booking : { status: wave.booking?.status === 'NotRequired' ? 'NotRequired' : 'Pending' } }));
}

export function mergeDraftDeliveries(first: DeliveryWaveEdit, second: DeliveryWaveEdit): DeliveryWaveEdit {
  if (first.warehouseId !== second.warehouseId || first.deliveryDate !== second.deliveryDate)
    throw new Error('Chỉ gộp các đợt cùng kho và ngày giao.');
  if (first.booking?.status === 'Confirmed' || second.booking?.status === 'Confirmed')
    throw new Error('Cần xử lý booking đã xác nhận trước khi gộp đợt.');
  const lines = new Map<string, DeliveryWaveLine>();
  for (const line of [...first.lines, ...second.lines]) lines.set(line.productId,
    { ...line, quantity: (lines.get(line.productId)?.quantity ?? 0) + line.quantity });
  return { ...first, lines: [...lines.values()] };
}

export function canWithdrawDemandPlan(plan: Pick<DeliveryPlan, 'status' | 'waves' | 'canWithdraw'>): boolean {
  if (plan.canWithdraw != null) return plan.canWithdraw;
  return !['Completed', 'Withdrawn', 'Cancelled', 'Rejected'].includes(plan.status) &&
    plan.waves.every(wave => !wave.executionOrderId || ['Withdrawn', 'Cancelled', 'QuoteRejected', 'QuoteExpired'].includes(wave.executionStatus ?? ''));
}
