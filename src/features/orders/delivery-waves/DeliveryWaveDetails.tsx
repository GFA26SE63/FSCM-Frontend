import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Callout, ConfirmDialog, Modal, SimpleTable } from '@/shared/ui';
import { formatDate, formatMoney, formatShortDateTime } from '@/shared/lib';
import { orderApi } from '../api';
import { deliveryPlanApi } from './api';
import { canPrepareWave } from './planEditing';
import { deliveryWaveStatus } from './DeliveryWaveTable';
import { ReceiptInvoices } from './ReceiptInvoices';
import type { DeliveryPlan, DeliveryWave } from './types';

export type DeliveryOperation = (operation: () => Promise<DeliveryPlan>) => void;

export function DeliveryWaveDetails({ plan, wave, orderId, staff, busy, onClose, perform, onWithdrawn, inline = false }: {
  plan: DeliveryPlan; wave: DeliveryWave; orderId: string; staff: boolean; busy: boolean;
  inline?: boolean; onClose: () => void; perform: DeliveryOperation; onWithdrawn: (code: string | null) => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const target = staff && wave.executionOrderId && wave.status !== 'Cancelled' &&
    ['OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? '')
    ? wave.executionOrderId : null;
  const locked = Boolean(wave.executionOrderId) || wave.status === 'Cancelled';
  const prices = plan.billing?.lines.filter(line => line.waveId === wave.id);
  const rows = prices?.length ? prices.map(line => ({ ...line, productName: plan.demandLines?.find(item => item.productId === line.productId)?.productName ?? '—' }))
    : wave.lines.map(line => ({ ...line, productName: plan.demandLines?.find(item => item.productId === line.productId)?.productName ?? '—', ceilingUnitPrice: undefined, projectedAmount: undefined }));
  const invoices = plan.billing?.invoices.filter(i => i.executionOrderId === wave.executionOrderId);
  const eligibleState = plan.status === 'Confirmed' || Boolean(wave.executionOrderId && ['Allocating', 'OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? ''));
  const content = <>
    <div className="delivery-wave-details stack">
      <p><strong>{wave.deliveryDate ? formatDate(wave.deliveryDate) : 'Chưa có lịch'}</strong> · {wave.warehouseCode ?? 'Chưa xác định kho'}</p>
      {locked && <Callout tone="info">{wave.status === 'Cancelled' ? wave.cancellationReason ?? 'Đợt đã hủy, giữ lại để tra cứu lịch sử.' : 'Đợt đã tạo DO. Các xử lý tiếp theo thực hiện tại DO liên quan.'}</Callout>}
      <SimpleTable rows={rows} columns={[
        { header: 'SKU', cell: line => line.sku }, { header: 'Sản phẩm', cell: line => line.productName },
        { header: 'Số thùng', align: 'right', cell: line => line.quantity },
        { header: 'Nguồn', cell: line => line.sourceKind === 'Inventory' ? 'Lô tồn kho đã giữ' : line.sourceKind === 'Production' ? 'Kế hoạch sản xuất dự kiến' : 'Chưa có nguồn' },
        ...(prices?.length ? [
          { header: 'Giá trần PO', cell: (line: typeof rows[number]) => line.ceilingUnitPrice == null ? '—' : formatMoney(line.ceilingUnitPrice) },
          { header: 'Giá trị dự kiến', cell: (line: typeof rows[number]) => line.projectedAmount == null ? '—' : formatMoney(line.projectedAmount) },
        ] : []),
      ]} />
      <section className="delivery-terms-summary" aria-label="Booking đợt giao"><strong>Booking / slot nhận</strong>
        <p>{wave.booking?.status === 'Confirmed' ? `Đã xác nhận · ${wave.booking.reference}` : plan.terms?.bookingRequired ? 'Bắt buộc; đang chờ xác nhận' : 'Không yêu cầu'}</p>
        {wave.booking?.slotStart && <p>{formatShortDateTime(wave.booking.slotStart)} – {wave.booking.slotEnd ? formatShortDateTime(wave.booking.slotEnd) : '—'} (giờ Việt Nam)</p>}
      </section>
      {invoices?.length ? <ReceiptInvoices invoices={invoices} />
        : plan.billing ? wave.officialAmount != null && <p>Giá trị phân bổ DO · <strong>{formatMoney(wave.officialAmount)}</strong> · Chốt hóa đơn khi xác nhận thực nhận.</p>
        : wave.officialAmount != null ? <p>Giá chính thức DO: <strong>{formatMoney(wave.officialAmount)}</strong></p>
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
        {target && <Button variant="danger" disabled={busy} onClick={() => setConfirming(target)}>Hủy DO để lập lại lịch</Button>}
        {staff && wave.executionOrderId && wave.executionStatus === 'Quoted' && wave.status !== 'Quoted' &&
          <Button disabled={busy} onClick={() => perform(() => deliveryPlanApi.wave(orderId, wave.id, 'approve-quote', wave.version))}>
            {plan.billing ? 'Duyệt lô và gửi DO để nhà bán lẻ xác nhận thanh toán' : 'Duyệt lô và giá, gửi retailer'}</Button>}
      </div>
    </div>
  </>;
  return <>
    {inline ? content : <Modal open title={`Chi tiết đợt giao ${wave.sequence}`} subtitle={deliveryWaveStatus(plan, wave)} onClose={onClose} width={plan.billing ? 1120 : 820}>{content}</Modal>}
    {target && confirming === target && <ConfirmDialog open danger title={`Hủy DO ${wave.documentCode ?? target}?`}
      message={`Đơn giao hàng của đợt ${wave.sequence} sẽ bị hủy. Hệ thống sẽ đề xuất lại lịch giao cho SO tổng. Nếu lập lịch thất bại, DO vẫn bị hủy.`}
      confirmLabel="Hủy DO và lập lại lịch" onClose={() => setConfirming(null)}
      onConfirm={() => {
        if (busy) return;
        if (!inline) onClose();
        perform(async () => {
          const current = await orderApi.get(target);
          if (current.status !== wave.executionStatus) throw new Error('Trạng thái DO đã thay đổi. Vui lòng kiểm tra lại đợt giao.');
          await orderApi.withdraw({ orderId: current.id, expectedVersion: current.version, reason: 'Hủy DO chưa chốt lô để lập lại lịch giao.' });
          onWithdrawn(current.orderCode);
          const latest = await deliveryPlanApi.get(orderId);
          const updated = await deliveryPlanApi.act(orderId, 'propose', latest.version);
          onWithdrawn(null);
          return updated;
        });
      }} />}
  </>;
}
