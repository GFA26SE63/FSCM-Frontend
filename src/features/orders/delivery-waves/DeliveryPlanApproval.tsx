import { useState } from 'react';
import { Button, Callout, Modal } from '@/shared/ui';
import { deliveryPlanApi } from './api';
import type { DeliveryOperation } from './DeliveryWaveDetails';
import type { DeliveryPlan } from './types';

export function DeliveryPlanApproval({ plan, orderId, orderCode, busy, perform }: {
  plan: DeliveryPlan; orderId: string; orderCode: string; busy: boolean; perform: DeliveryOperation;
}) {
  const [open, setOpen] = useState<'approve' | 'release' | null>(null);
  const [reason, setReason] = useState('');
  const release = open === 'release';
  const close = () => { setOpen(null); setReason(''); };
  const label = plan.customerConfirmationValid ? 'Duyệt thay đổi nội bộ'
    : plan.billing ? 'Duyệt và gửi lịch kèm báo giá' : 'Duyệt và gửi lịch cho retailer';
  return <>
    {plan.status === 'AwaitingApproval' && <Button disabled={busy || plan.issues?.some(i => i.blocksWithoutCorrection)} onClick={() => {
      if (plan.issues?.some(i => i.code === 'minimum_delivery')) { setOpen('approve'); return; }
      perform(() => deliveryPlanApi.act(orderId, 'approve', plan.version));
    }}>{label}</Button>}
    {!['Queued', 'Completed', 'Cancelled', 'Withdrawn'].includes(plan.status) && <>
      <Button disabled={busy} onClick={() => perform(() => deliveryPlanApi.renewHold(orderId, plan.version))}>Kiểm tra và giữ lại nguồn</Button>
      {plan.holdStatus === 'Active' && <Button variant="danger" disabled={busy} onClick={() => setOpen('release')}>Nhả giữ hàng</Button>}
    </>}
    {open && (!release || plan.holdStatus === 'Active') && <Modal open title={release ? `Nhả giữ hàng cho SO ${orderCode}?` : 'Duyệt ngoại lệ MOQ'} onClose={close}>
      <form onSubmit={e => {
        e.preventDefault();
        if (busy || !reason.trim()) return;
        close();
        perform(() => release ? deliveryPlanApi.releaseHold(orderId, plan.version, reason.trim())
          : deliveryPlanApi.act(orderId, 'approve', plan.version, { warningOverrideReason: reason.trim() }));
      }} className="delivery-draft-editor">
        <Callout tone="warn">{release ? 'Nguồn hàng đang giữ sẽ được giải phóng cho đơn khác. Các DO đã tạo vẫn giữ nguyên.'
          : 'Có đợt dưới sản lượng giao tối thiểu. Ghi lý do chấp nhận ngoại lệ để lưu lịch sử duyệt.'}</Callout>
        <label>{release ? 'Lý do nhả giữ hàng' : 'Lý do ngoại lệ'}<textarea autoFocus required maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <div className="row-wrap"><Button onClick={close}>Hủy</Button>
          <Button type="submit" variant={release ? 'danger-solid' : 'primary'} disabled={busy || !reason.trim()}>{release ? 'Nhả giữ hàng' : label}</Button></div>
      </form>
    </Modal>}
  </>;
}
