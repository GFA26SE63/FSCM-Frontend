import { useState } from 'react';
import { CalendarClock, ListChecks } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation } from '@/shared/auth/permissions';
import { errorMessage } from '@/shared/api/errors';
import { Button, Callout, Card, ConfirmDialog, Fields, StatusChip, QueryState } from '@/shared/ui';
import { formatDateTime, formatShortDateTime } from '@/shared/lib';
import { deliveryPlanApi } from './api';
import { deliveryPlanningApi } from '@/features/allocation/deliveryPlanningApi';
import { orderApi } from '../api';
import { canWithdrawDemandPlan } from './planEditing';
import { DeliveryWaveWorkspace } from './DeliveryWaveWorkspace';
import { DeliveryPlanApproval } from './DeliveryPlanApproval';
import { DeliveryBillingPanel } from './DeliveryBillingPanel';
import { hasInvalidShelfLife } from './billing';
import type { DeliveryPlan } from './types';
import { deliveryPlanLabels } from './planLabels';
import './deliveryPlan.css';

export function DeliveryPlanPanel({ orderId, orderCode, waveId }: { orderId: string; orderCode: string; waveId?: string | null }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ['delivery-plan', orderId] as const;
  const query = useQuery({ queryKey: key, queryFn: () => deliveryPlanApi.get(orderId),
    refetchInterval: query => query.state.data?.status === 'Confirmed' ? 15_000 : false });
  const [acknowledged, setAcknowledged] = useState<number | null>(null);
  const [withdrawVersion, setWithdrawVersion] = useState<number | null>(null);
  const [withdrawnDO, setWithdrawnDO] = useState<string | null>(null);
  const [preparationResult, setPreparationResult] = useState('');
  const staff = user?.role === 'Admin' || user?.role === 'Operator';
  const mutation = useMutation({
    mutationFn: (operation: () => Promise<DeliveryPlan>) => operation(),
    onSuccess: data => {
      client.setQueryData(key, data);
      setAcknowledged(null);
      void client.invalidateQueries({ queryKey: ['orders'] });
      void client.invalidateQueries({ queryKey: ['delivery-plan'] });
      void client.invalidateQueries({ queryKey: ['delivery-planning-batches'] });
    },
    onError: () => { void query.refetch(); },
  });
  const run = (operation: () => Promise<DeliveryPlan>) => mutation.mutate(operation);
  return <QueryState query={query}>{plan => {
    if (!plan.isDemandOrder) return plan.parentSalesOrderId
      ? plan.billing ? <Card title="Đối chiếu giao nhận và thanh toán">
          <div className="delivery-plan">
            <DeliveryBillingPanel billing={plan.billing} plan={plan} executionOrderId={orderId} waveId={waveId} />
          </div>
        </Card> : <Callout tone="info">Đây là một DO. Thanh toán trọn khoản phải thu của DO.</Callout>
      : null;
    return <Card title="Kế hoạch giao nhiều đợt">
      <div className="delivery-plan">
        <dl className="delivery-plan-dashboard" aria-label="Tổng quan kế hoạch giao hàng">
          <div className="delivery-plan-stat delivery-plan-stat-ordered"><dt>Đặt</dt><dd>{plan.orderedQuantity} <span>thùng</span></dd></div>
          <div className="delivery-plan-stat delivery-plan-stat-received"><dt>Đã nhận</dt><dd>{plan.receivedQuantity} <span>thùng</span></dd></div>
          <div className="delivery-plan-stat delivery-plan-stat-remaining"><dt>Còn lại</dt><dd>{plan.remainingQuantity} <span>thùng</span></dd></div>
        </dl>
        {plan.billing ? <DeliveryBillingPanel billing={plan.billing} plan={plan} />
          : <><Fields cols={3} items={[{ label: 'Trạng thái lịch', value: <StatusChip value={deliveryPlanLabels[plan.status] ?? plan.status} /> }, { label: 'Phiên bản', value: plan.version }]} /><Callout tone="info">Lịch sản xuất là dự kiến. Giá HSD chỉ được chốt khi có lô thực tế, được duyệt và retailer xác nhận từng DO. Mỗi DO thanh toán trọn khoản phải thu.</Callout></>}
        {plan.plannedAt && <section className="delivery-plan-scheduled" aria-label="Thông tin lập lịch">
          <div className="delivery-plan-scheduled-time"><CalendarClock size={22} aria-hidden /><div><span>Lập lịch lúc</span>
            <strong><time dateTime={plan.plannedAt}>{formatDateTime(plan.plannedAt)}</time></strong><small>Giờ Việt Nam</small></div></div>
          {staff && can(user, 'allocation.view') && hasOperation(user, 'api:DeliveryPlanning.Trace') &&
            <Link className="btn" to={`/allocation/delivery/${orderId}/trace`}><ListChecks size={16} aria-hidden />Các bước lập lịch</Link>}
        </section>}
        {plan.status === 'Queued' && <Callout tone="info">Đơn đang chờ giờ chốt{plan.cutoffAt ? ` ${formatShortDateTime(plan.cutoffAt)} (giờ Việt Nam)` : ' tiếp theo'}. Chưa phân bổ tồn kho hoặc cam kết lịch giao.</Callout>}
        {plan.terms && <section className="delivery-terms-summary" aria-label="Điều kiện và giữ hàng">
          <p>Hạn nhận / xử lý phần thiếu: <strong>{plan.terms.latestArrivalDate ?? 'Chưa đặt'}</strong> · MOQ {plan.terms.minimumDeliveryCartons} thùng/đợt · Tối đa {plan.terms.maximumDeliveries} đợt.</p>
          <p>{plan.terms.bookingRequired ? 'Bắt buộc booking trước khi tạo DO.' : 'Không bắt buộc booking.'} {plan.terms.customerPickup ? 'Retailer tự lấy tại kho.' : 'Giao đến retailer.'}</p>
          <p>Quá hạn: {plan.terms.expiryAction === 'AutoCancel' ? 'Hủy phần chưa có DO theo thỏa thuận đã xác nhận.' : 'Nhả giữ hàng và yêu cầu điều phối xử lý.'}</p>
          <p>Giữ nguồn: {plan.holdStatus === 'Active' ? 'Đang giữ' : plan.holdStatus === 'Expired' ? 'Đã hết hạn' : plan.holdStatus === 'Released' ? 'Đã nhả' : 'Chưa có nguồn'}
            {plan.holdExpiresAt ? ` · Đến ${formatShortDateTime(plan.holdExpiresAt)} (giờ Việt Nam)` : plan.holdStatus === 'Active' ? ' · Đến khi thực hiện hoặc tới hạn nhận' : ''}.</p>
          {(plan.cancelledQuantity ?? 0) > 0 && <p>Đã hủy {plan.cancelledQuantity} thùng; SO đóng khi phần còn lại hoàn tất.</p>}
          {(plan.proposedCancelledQuantity ?? 0) > 0 && <Callout tone="warn">Đề xuất hủy {plan.proposedCancelledQuantity} thùng (chưa hủy). {plan.shortageReason}</Callout>}
          {plan.demandLines?.filter(l => l.proposedCancelledQuantity > 0).map(l => <p key={l.productId}>{l.sku}: đề xuất hủy {l.proposedCancelledQuantity} thùng.</p>)}
        </section>}
        {plan.issues?.map(issue => <Callout key={`${issue.code}-${issue.waveId}`} tone="warn">{issue.message}</Callout>)}
        {plan.note && plan.note.trim() !== 'Giữ lại nguồn theo yêu cầu nhân viên.' && <p className="muted">{plan.note}</p>}
        {mutation.error && <Callout tone="danger">{errorMessage(mutation.error)}</Callout>}
        {preparationResult && <p role="status">{preparationResult}</p>}
        {<div className="row-wrap">
          {staff && plan.status === 'Confirmed' && <Button disabled={mutation.isPending || !plan.waves.some(w => w.canPrepare)}
            loading={mutation.isPending} onClick={() => run(async () => {
              const result = await deliveryPlanApi.prepareReady(orderId);
              setPreparationResult(`Đã chuẩn bị ${result.prepared} đợt của SO; ${result.failed} đợt cần kiểm tra. Xem chi tiết đợt để xử lý.`);
              return deliveryPlanApi.get(orderId);
            })}>Chuẩn bị tất cả đợt đủ điều kiện</Button>}
          {user?.role === 'Admin' && plan.planId && plan.status === 'Queued' &&
            <Button variant="primary" loading={mutation.isPending} disabled={mutation.isPending} onClick={() => run(async () => {
              await deliveryPlanningApi.allocateQueued();
              return deliveryPlanApi.get(orderId);
            })}>Phân bổ tất cả đơn chờ</Button>}
          {staff && plan.planId && !['Completed', 'Queued', 'Withdrawn', 'Cancelled'].includes(plan.status) && <>
            {withdrawnDO && !mutation.isPending && <Callout tone="warn">Đã hủy DO {withdrawnDO}. Chưa lập lại được lịch giao. Chọn Đề xuất lại để tiếp tục.</Callout>}
            <Button disabled={mutation.isPending} onClick={() => run(async () => {
              const current = withdrawnDO ? await deliveryPlanApi.get(orderId) : plan;
              const updated = await deliveryPlanApi.act(orderId, 'propose', current.version);
              setWithdrawnDO(null);
              return updated;
            })}>Đề xuất lại</Button>
            <DeliveryPlanApproval key={plan.version} plan={plan} orderId={orderId} orderCode={orderCode} busy={mutation.isPending} perform={run} />
          </>}
          {user?.role === 'Retailer' && plan.status === 'Approved' && <>
            {(plan.termsAcknowledgement || plan.billing) && <label className="delivery-check"><input type="checkbox" checked={acknowledged === plan.version}
              onChange={e => setAcknowledged(e.target.checked ? plan.version : null)} />
              {plan.billing ? 'Tôi đã xem lịch giao, điều kiện, phần đề xuất hủy và đồng ý cách tính giá theo trần PO và HSD khi nhận hàng.'
                : 'Tôi đã xem lịch, điều kiện giao và phần đề xuất hủy dưới đây.'}</label>}
            <Button disabled={mutation.isPending || hasInvalidShelfLife(plan.billing) || Boolean((plan.termsAcknowledgement || plan.billing) && acknowledged !== plan.version)}
              onClick={() => run(() => deliveryPlanApi.act(orderId, 'confirm', plan.version, { termsAcknowledgement: plan.termsAcknowledgement ?? undefined }))}>
              {plan.billing ? plan.billing.purchaseOrderCode ? 'Xác nhận lại lịch giao và báo giá' : 'Xác nhận lịch giao và báo giá'
                : plan.requiresReconfirmation ? 'Xác nhận lại lịch giao' : 'Đồng ý lịch giao dự kiến'}</Button>
          </>}
          {can(user, 'orders.withdraw') && canWithdrawDemandPlan(plan) && <>
            <Button variant="danger" disabled={mutation.isPending} onClick={() => setWithdrawVersion(plan.version)}>Hủy yêu cầu</Button>
            {withdrawVersion === plan.version && <ConfirmDialog open danger title={`Hủy yêu cầu ${orderCode}?`}
              message="Các đợt giao chưa thực hiện của đơn này sẽ bị hủy." confirmLabel="Hủy yêu cầu"
              onClose={() => setWithdrawVersion(null)} onConfirm={() => {
                setWithdrawVersion(null);
                run(async () => {
                  const current = await orderApi.get(orderId);
                  await orderApi.withdraw({ orderId, expectedVersion: current.version, reason: 'Rút SO tổng trước khi có DO đang thực hiện.' });
                  return deliveryPlanApi.get(orderId);
                });
              }} />}
          </>}
        </div>}
        <DeliveryWaveWorkspace plan={plan} orderId={orderId} staff={staff} busy={mutation.isPending} perform={run} onWithdrawn={setWithdrawnDO} />
        {staff && plan.status === 'Confirmed' && <p className="muted">Hệ thống tự tạo DO và phân bổ khi đến thời điểm chuẩn bị, có hàng thực tế và đủ booking. Nút chuẩn bị xử lý các đợt đủ điều kiện trong SO này; lô và giá vẫn cần nhân viên duyệt.</p>}
        {!plan.waves.length && !(plan.status === 'Queued' && user?.role === 'Admin') && <p className="muted">{['Withdrawn', 'Cancelled'].includes(plan.status) ? 'SO đã rút; các đợt chưa thực hiện đã hủy.' : plan.status === 'Queued' ? 'Phương án giao được lập khi đến giờ chốt.' : plan.status === 'AwaitingApproval' ? 'Đang chờ phương án được duyệt.' : 'Chưa có đợt giao. Đề xuất lại sau khi cập nhật nguồn hàng.'}</p>}
      </div>
    </Card>;
  }}</QueryState>;
}
