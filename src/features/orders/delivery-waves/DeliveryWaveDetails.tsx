import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Button, Callout, Drawer } from '@/shared/ui';
import { formatDate, formatMoney, formatShortDateTime } from '@/shared/lib';
import { orderApi } from '../api';
import { deliveryPlanApi } from './api';
import { canPrepareWave } from './planEditing';
import { deliveryWaveStatus } from './DeliveryWaveTable';
import type { DeliveryPlan, DeliveryWave } from './types';

export type DeliveryOperation = (operation: () => Promise<DeliveryPlan>) => void;

export function DeliveryWaveDetails({ plan, wave, orderId, staff, busy, onClose, perform }: {
  plan: DeliveryPlan; wave: DeliveryWave; orderId: string; staff: boolean; busy: boolean;
  onClose: () => void; perform: DeliveryOperation;
}) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = content.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return;
    dialog.setAttribute('aria-label', `Chi tiết đợt giao ${wave.sequence}`);
    const focusable = () => [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')];
    focusable()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const nodes = focusable(); if (!nodes.length) return;
      if (event.shiftKey && document.activeElement === nodes[0]) { event.preventDefault(); nodes[nodes.length - 1]?.focus(); }
      if (!event.shiftKey && document.activeElement === nodes[nodes.length - 1]) { event.preventDefault(); nodes[0].focus(); }
    };
    dialog.addEventListener('keydown', trap);
    return () => { dialog.removeEventListener('keydown', trap); if (previous?.isConnected) previous.focus(); };
  }, [wave.sequence]);
  const locked = Boolean(wave.executionOrderId) || wave.status === 'Cancelled';
  const eligibleState = plan.status === 'Confirmed' || Boolean(wave.executionOrderId && ['Allocating', 'OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? ''));
  return <Drawer open title={`Chi tiết đợt ${wave.sequence}`} subtitle={deliveryWaveStatus(plan, wave)} onClose={onClose} width={820}>
    <div ref={content} className="delivery-wave-details stack">
      <p><strong>{wave.deliveryDate ? formatDate(wave.deliveryDate) : 'Chưa có lịch'}</strong> · {wave.warehouseCode ?? 'Chưa xác định kho'}</p>
      {locked && <Callout tone="info">{wave.status === 'Cancelled' ? wave.cancellationReason ?? 'Đợt đã hủy, giữ lại để tra cứu lịch sử.' : 'Đợt đã tạo DO. Các xử lý tiếp theo thực hiện tại DO liên quan.'}</Callout>}
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="SKU trong đợt giao"><table className="tbl">
        <thead><tr><th scope="col">SKU</th><th scope="col">Sản phẩm</th><th scope="col">Số thùng</th><th scope="col">Nguồn</th></tr></thead>
        <tbody>{wave.lines.map((line, i) => <tr key={`${line.productId}-${line.sourceKey}-${i}`}><td>{line.sku}</td>
          <td>{plan.demandLines?.find(l => l.productId === line.productId)?.productName ?? '—'}</td><td>{line.quantity}</td>
          <td>{line.sourceKind === 'Inventory' ? 'Lô tồn kho đã giữ' : line.sourceKind === 'Production' ? 'Kế hoạch sản xuất dự kiến' : 'Chưa có nguồn'}</td></tr>)}</tbody>
      </table></div>
      <section className="delivery-terms-summary" aria-label="Booking đợt giao"><strong>Booking / slot nhận</strong>
        <p>{wave.booking?.status === 'Confirmed' ? `Đã xác nhận · ${wave.booking.reference}` : plan.terms?.bookingRequired ? 'Bắt buộc; đang chờ xác nhận' : 'Không yêu cầu'}</p>
        {wave.booking?.slotStart && <p>{formatShortDateTime(wave.booking.slotStart)} – {wave.booking.slotEnd ? formatShortDateTime(wave.booking.slotEnd) : '—'} (giờ Việt Nam)</p>}
      </section>
      {wave.officialAmount != null ? <p>Giá chính thức DO: <strong>{formatMoney(wave.officialAmount)}</strong></p>
        : <Callout tone="info">Chưa chốt giá HSD. Lô và giá chính thức được duyệt tại DO khi có hàng thực tế.</Callout>}
      {wave.lines.some(l => l.sourceKind === 'Production') && !wave.executionOrderId && <p className="muted">Chờ sản xuất nhập kho và đối soát thành tồn kho thực tế trước khi chuẩn bị DO.</p>}
      {staff && wave.preparationOpensAt && (!wave.executionOrderId || wave.preparationError) &&
        <p>Thời điểm bắt đầu chuẩn bị: {formatShortDateTime(wave.preparationOpensAt)} (giờ Việt Nam).</p>}
      {staff && wave.preparationBlockReason && (!wave.executionOrderId || wave.preparationError) && <Callout tone="info">{wave.preparationBlockReason}</Callout>}
      {staff && wave.preparationError && <Callout tone="warn">{wave.preparationError}
        {wave.nextPreparationAttemptAt && <> Lần kiểm tra lại từ {formatShortDateTime(wave.nextPreparationAttemptAt)} (giờ Việt Nam).</>}</Callout>}
      {plan.issues?.filter(i => !i.waveId || i.waveId === wave.id).map(issue => <Callout key={issue.code} tone="warn">{issue.message}</Callout>)}
      <div className="row-wrap">
        {wave.executionOrderId && <Link to={`/orders/${wave.executionOrderId}`}>{wave.documentCode ?? 'Xem DO'} · Lô, giá và tiến trình</Link>}
        {staff && !locked && eligibleState && <Button disabled={busy || !canPrepareWave(wave)}
          onClick={() => perform(() => deliveryPlanApi.wave(orderId, wave.id, 'prepare', wave.version))}>{wave.preparationError ? 'Thử lại' : 'Chuẩn bị DO từ lô thực tế'}</Button>}
        {staff && wave.executionOrderId && ['Allocating', 'OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? '') &&
          <Button disabled={busy || !canPrepareWave(wave)} onClick={() => perform(() => deliveryPlanApi.wave(orderId, wave.id, 'prepare', wave.version))}>Thử lại</Button>}
        {staff && wave.executionOrderId && ['OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? '') &&
          <Button disabled={busy} onClick={() => perform(async () => {
            const current = await orderApi.get(wave.executionOrderId!);
            await orderApi.withdraw({ orderId: current.id, expectedVersion: current.version, reason: 'Hủy DO chưa chốt lô để lập lại lịch giao.' });
            return deliveryPlanApi.act(orderId, 'propose', plan.version);
          })}>Hủy DO để lập lại lịch</Button>}
        {staff && wave.executionOrderId && wave.executionStatus === 'Quoted' && wave.status !== 'Quoted' &&
          <Button disabled={busy} onClick={() => perform(() => deliveryPlanApi.wave(orderId, wave.id, 'approve-quote', wave.version))}>Duyệt lô và giá, gửi retailer</Button>}
      </div>
    </div>
  </Drawer>;
}
