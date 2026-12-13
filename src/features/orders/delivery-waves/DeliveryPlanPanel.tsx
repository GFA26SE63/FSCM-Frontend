import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { errorMessage } from '@/shared/api/errors';
import { Button, Callout, Card, QueryState } from '@/shared/ui';
import { formatDate, formatMoney, formatShortDateTime } from '@/shared/lib';
import { deliveryPlanApi } from './api';
import { deliveryPlanningApi } from '@/features/allocation/deliveryPlanningApi';
import { orderApi } from '../api';
import { canPrepareWave, canWithdrawDemandPlan, splitDeliveryWave } from './planEditing';
import type { DeliveryPlan, DeliveryWaveEdit } from './types';
import './deliveryPlan.css';

const planLabels: Record<string, string> = {
  Queued: 'Chờ giờ chốt tiếp theo', AwaitingPlanning: 'Chờ lập kế hoạch', AwaitingApproval: 'Chờ Admin/Operator duyệt lịch',
  Approved: 'Chờ retailer xác nhận lịch', Confirmed: 'Retailer đã xác nhận lịch',
  Completed: 'SO đã hoàn tất', Withdrawn: 'SO đã rút', Cancelled: 'SO đã hủy',
};
const executionLabels: Record<string, string> = {
  AwaitingStaffReview: 'Chờ duyệt lô và giá', Allocating: 'Đang phân bổ', AllocationFailed: 'Phân bổ lỗi',
  AllocationConflict: 'Tồn kho thay đổi', OutOfStock: 'Chưa đủ hàng thực tế', Quoted: 'Chờ xác nhận giá',
  PaymentPending: 'Chờ thanh toán đủ DO', ConvertedToPo: 'Đã phát hành PO', Picking: 'Đang soạn',
  Issued: 'Đã xuất', Delivering: 'Đang giao', Delivered: 'Đã nhận hàng', Completed: 'Hoàn tất',
  QuoteExpired: 'Báo giá hết hạn', QuoteRejected: 'Đã từ chối báo giá', Withdrawn: 'Đã rút',
};

export function DeliveryPlanPanel({ orderId }: { orderId: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ['delivery-plan', orderId] as const;
  const query = useQuery({ queryKey: key, queryFn: () => deliveryPlanApi.get(orderId) });
  const [edits, setEdits] = useState<DeliveryWaveEdit[] | null>(null);
  const [note, setNote] = useState('');
  const staff = user?.role === 'Admin' || user?.role === 'Operator';
  const mutation = useMutation({
    mutationFn: (operation: () => Promise<DeliveryPlan>) => operation(),
    onSuccess: data => {
      client.setQueryData(key, data);
      setEdits(null);
      void client.invalidateQueries({ queryKey: ['orders'] });
      void client.invalidateQueries({ queryKey: ['delivery-plan'] });
      void client.invalidateQueries({ queryKey: ['delivery-planning-batches'] });
    },
    onError: () => { void query.refetch(); },
  });
  const run = (operation: () => Promise<DeliveryPlan>) => mutation.mutate(operation);
  return <QueryState query={query}>{plan => {
    if (!plan.isDemandOrder) return plan.parentSalesOrderId
      ? <Callout tone="info"><Link to={`/orders/${plan.parentSalesOrderId}`}>Về SO tổng</Link> · Đây là một DO. Thanh toán trọn khoản phải thu của DO.</Callout>
      : null;
    return <Card title="Kế hoạch giao nhiều đợt">
      <div className="delivery-plan">
        <p><strong>{planLabels[plan.status] ?? plan.status}</strong> · Phiên bản {plan.version}</p>
        <p>Đặt {plan.orderedQuantity} thùng · Đã nhận {plan.receivedQuantity} · Còn {plan.remainingQuantity}.</p>
        <Callout tone="info">Lịch sản xuất là dự kiến. Giá HSD chỉ được chốt khi có lô thực tế, được duyệt và retailer xác nhận từng DO. Mỗi DO thanh toán trọn khoản phải thu.</Callout>
        {plan.plannedAt && <p className="muted">Lập lịch lúc {formatShortDateTime(plan.plannedAt)} (giờ Việt Nam).</p>}
        {plan.status === 'Queued' && <Callout tone="info">Đơn đang chờ giờ chốt{plan.cutoffAt ? ` ${formatShortDateTime(plan.cutoffAt)} (giờ Việt Nam)` : ' tiếp theo'}. Chưa phân bổ tồn kho hoặc cam kết lịch giao.</Callout>}
        {plan.impactReason && <Callout tone="warn">Kế hoạch nguồn hàng thay đổi: {plan.impactReason}. {plan.status === 'AwaitingApproval' ? 'Chờ nhân viên duyệt lại lịch trước khi gửi retailer xác nhận lại.' : plan.requiresReconfirmation ? 'Retailer cần xác nhận lại lịch giao sau khi được duyệt.' : 'Vui lòng kiểm tra lịch giao hiện tại.'} Các DO và giá đã chốt được giữ nguyên.</Callout>}
        {plan.note && <p className="muted">{plan.note}</p>}
        {mutation.error && <Callout tone="danger">{errorMessage(mutation.error)}</Callout>}
        {!edits && <div className="row-wrap">
          {user?.role === 'Admin' && plan.planId && plan.status === 'Queued' &&
            <Button variant="primary" loading={mutation.isPending} disabled={mutation.isPending} onClick={() => run(async () => {
              await deliveryPlanningApi.allocateQueued();
              return deliveryPlanApi.get(orderId);
            })}>Phân bổ tất cả đơn chờ</Button>}
          {staff && plan.planId && !['Completed', 'Queued', 'Withdrawn', 'Cancelled'].includes(plan.status) && <>
            <Button disabled={mutation.isPending} onClick={() => run(() => deliveryPlanApi.act(orderId, 'propose', plan.version))}>Đề xuất lại</Button>
            <Button disabled={mutation.isPending || !plan.waves.some(w => !w.executionOrderId && w.status !== 'Preparing')}
              onClick={() => { setEdits(plan.waves.filter(w => !w.executionOrderId && w.status !== 'Preparing').map(w => ({
                warehouseId: w.warehouseId, deliveryDate: w.deliveryDate, lines: w.lines.map(line => ({ ...line })),
              }))); setNote(plan.note ?? ''); }}>Điều chỉnh lịch</Button>
            {plan.status === 'AwaitingApproval' && <Button disabled={mutation.isPending}
              onClick={() => run(() => deliveryPlanApi.act(orderId, 'approve', plan.version))}>Duyệt và gửi lịch cho retailer</Button>}
          </>}
          {user?.role === 'Retailer' && plan.status === 'Approved' && <Button disabled={mutation.isPending}
            onClick={() => run(() => deliveryPlanApi.act(orderId, 'confirm', plan.version))}>{plan.requiresReconfirmation ? 'Xác nhận lại lịch giao' : 'Đồng ý lịch giao dự kiến'}</Button>}
          {can(user, 'orders.withdraw') && canWithdrawDemandPlan(plan) && <Button disabled={mutation.isPending} onClick={() => {
            if (!window.confirm('Rút SO tổng và hủy các đợt chưa thực hiện?')) return;
            run(async () => {
              const current = await orderApi.get(orderId);
              await orderApi.withdraw({ orderId, expectedVersion: current.version, reason: 'Rút SO tổng trước khi có DO đang thực hiện.' });
              return deliveryPlanApi.get(orderId);
            });
          }}>Rút SO tổng</Button>}
        </div>}
        {user?.role === 'Admin' && plan.planId && plan.status === 'Queued' && <p className="muted">Chạy toàn bộ SO đang chờ trên hệ thống, kể cả các đơn đến sau đơn này, theo tồn kho và lịch sản xuất. Đơn đến trước được ưu tiên; lô hàng chọn theo FEFO. Phương án vẫn cần duyệt trước khi gửi retailer xác nhận.</p>}
        {edits && <form onSubmit={event => { event.preventDefault(); run(() => deliveryPlanApi.update(orderId, plan.version, edits, note)); }}>
          <p>Điều chỉnh sẽ cần Admin/Operator duyệt và retailer xác nhận lại. Số lượng từng SKU phải giữ bằng nhu cầu còn lại.</p>
          {edits.map((wave, i) => <fieldset key={i} className="delivery-plan-wave">
            <legend>Đợt dự kiến {i + 1}</legend>
            <label>Ngày giao<input type="date" value={wave.deliveryDate ?? ''} disabled={!wave.warehouseId}
              onChange={event => setEdits(edits.map((w, index) => index === i ? { ...w, deliveryDate: event.target.value || null } : w))} /></label>
            {wave.lines.map((line, j) => <label key={`${line.sourceKey}-${j}`}>{line.sku} · {line.sourceKind === 'Production' ? 'Sản xuất' : line.sourceKind === 'Inventory' ? 'Tồn kho' : 'Chờ nguồn'}
              <input type="number" min="1" step="1" required value={line.quantity}
                onChange={event => setEdits(edits.map((w, index) => index === i ? { ...w, lines: w.lines.map((l, lineIndex) => lineIndex === j ? { ...l, quantity: Number(event.target.value) } : l) } : w))} /></label>)}
            <Button type="button" disabled={new Set(wave.lines.map(line => line.sourceKind)).size < 2 && wave.lines.every(line => line.quantity <= 1)} onClick={() => setEdits(edits.flatMap((w, index) => index === i ? splitDeliveryWave(w) : [w]))}>Tách đợt</Button>
          </fieldset>)}
          <label>Lý do điều chỉnh<textarea maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
          <div className="row-wrap"><Button type="submit" disabled={mutation.isPending}>Lưu phương án</Button><Button type="button" disabled={mutation.isPending} onClick={() => setEdits(null)}>Hủy chỉnh sửa</Button></div>
        </form>}
        {!edits && plan.waves.map(wave => <section key={wave.id} className="delivery-plan-wave" aria-label={`Đợt giao ${wave.sequence}`}>
          <strong>Đợt {wave.sequence} · {wave.deliveryDate ? formatDate(wave.deliveryDate) : 'Chờ xác định lịch'} · {wave.warehouseCode ?? 'Chưa có kho'}</strong>
          <p>{wave.lines.map(line => `${line.sku}: ${line.quantity} thùng (${line.sourceKind === 'Production' ? 'kế hoạch sản xuất' : line.sourceKind === 'Inventory' ? 'tồn kho' : 'chờ nguồn'})`).join(' · ')}</p>
          <p>{wave.executionStatus ? executionLabels[wave.executionStatus] ?? wave.executionStatus : wave.status === 'Preparing' ? 'Đang chuẩn bị DO' : 'Chưa chốt lô và giá'}
            {wave.officialAmount != null && <> · <strong>{formatMoney(wave.officialAmount)}</strong></>}
            {wave.paymentStatus && <> · {wave.paymentStatus === 'Paid' ? 'Đã thanh toán đủ' : 'Chưa thanh toán đủ'}</>}</p>
          {!wave.executionOrderId && wave.lines.some(line => line.sourceKind === 'Production') && <p className="muted">Chờ sản xuất nhập kho và đối soát thành tồn kho thực tế trước khi chuẩn bị DO. Có thể tách phần tồn kho để xử lý độc lập.</p>}
          <div className="row-wrap">
            {wave.executionOrderId && <Link to={`/orders/${wave.executionOrderId}`}>{wave.documentCode ?? 'Xem DO'} · Lô hàng, giá và tiến trình</Link>}
            {staff && ((plan.status === 'Confirmed' && !wave.executionOrderId && canPrepareWave(wave)) ||
              (canPrepareWave(wave) && wave.executionOrderId && ['Allocating', 'OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? ''))) &&
              <Button disabled={mutation.isPending} onClick={() => run(() => deliveryPlanApi.wave(orderId, wave.id, 'prepare', wave.version))}>
                {wave.executionOrderId ? 'Thử chuẩn bị lại DO' : 'Chuẩn bị DO từ lô thực tế'}</Button>}
            {staff && wave.executionOrderId && ['OutOfStock', 'AllocationFailed', 'AllocationConflict'].includes(wave.executionStatus ?? '') &&
              <Button disabled={mutation.isPending} onClick={() => run(async () => {
                const delivery = await orderApi.get(wave.executionOrderId!);
                await orderApi.withdraw({ orderId: delivery.id, expectedVersion: delivery.version,
                  reason: 'Hủy DO chưa chốt lô để lập lại lịch giao; cần duyệt và retailer xác nhận lại.' });
                return deliveryPlanApi.act(orderId, 'propose', plan.version);
              })}>Hủy DO để lập lại lịch</Button>}
            {staff && wave.executionOrderId && wave.executionStatus === 'Quoted' && wave.status !== 'Quoted' &&
              <Button disabled={mutation.isPending} onClick={() => run(() => deliveryPlanApi.wave(orderId, wave.id, 'approve-quote', wave.version))}>Duyệt lô và giá, gửi retailer</Button>}
          </div>
        </section>)}
        {!plan.waves.length && <p className="muted">{['Withdrawn', 'Cancelled'].includes(plan.status) ? 'SO đã rút; các đợt chưa thực hiện đã hủy.' : plan.status === 'Queued' ? user?.role === 'Admin' ? 'Có thể phân bổ ngay hoặc chờ đến giờ chốt.' : 'Phương án giao được lập khi đến giờ chốt.' : plan.status === 'AwaitingApproval' ? 'Đang chờ phương án được duyệt.' : 'Chưa có đợt giao. Đề xuất lại sau khi cập nhật nguồn hàng.'}</p>}
      </div>
    </Card>;
  }}</QueryState>;
}
