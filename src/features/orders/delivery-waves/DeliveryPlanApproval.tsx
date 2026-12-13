import { useState } from 'react';
import { Button, Callout, Modal } from '@/shared/ui';
import { deliveryPlanApi } from './api';
import type { DeliveryOperation } from './DeliveryWaveDetails';
import type { DeliveryPlan } from './types';

export function DeliveryPlanApproval({ plan, orderId, busy, perform }: {
  plan: DeliveryPlan; orderId: string; busy: boolean; perform: DeliveryOperation;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const label = plan.customerConfirmationValid ? 'Duyệt thay đổi nội bộ' : 'Duyệt và gửi lịch cho retailer';
  return <>
    {plan.status === 'AwaitingApproval' && <Button disabled={busy || plan.issues?.some(i => i.blocksWithoutCorrection)} onClick={() => {
      if (plan.issues?.some(i => i.code === 'minimum_delivery')) { setOpen(true); return; }
      perform(() => deliveryPlanApi.act(orderId, 'approve', plan.version));
    }}>{label}</Button>}
    {!['Queued', 'Completed', 'Cancelled', 'Withdrawn'].includes(plan.status) && <>
      <Button disabled={busy} onClick={() => perform(() => deliveryPlanApi.renewHold(orderId, plan.version))}>Kiểm tra và giữ lại nguồn</Button>
      {plan.holdStatus === 'Active' && <Button disabled={busy} onClick={() => {
        const answer = window.prompt('Lý do nhả nguồn đang giữ (DO đã có giữ nguyên):');
        if (answer?.trim()) perform(() => deliveryPlanApi.releaseHold(orderId, plan.version, answer.trim()));
      }}>Nhả giữ hàng</Button>}
    </>}
    {open && <Modal open title="Duyệt ngoại lệ MOQ" onClose={() => setOpen(false)}>
      <form onSubmit={e => { e.preventDefault(); perform(async () => {
        const result = await deliveryPlanApi.act(orderId, 'approve', plan.version, { warningOverrideReason: reason }); setOpen(false); return result;
      }); }} className="delivery-draft-editor">
        <Callout tone="warn">Có đợt dưới sản lượng giao tối thiểu. Ghi lý do chấp nhận ngoại lệ để lưu lịch sử duyệt.</Callout>
        <label>Lý do ngoại lệ<textarea autoFocus required maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <Button type="submit" disabled={busy || !reason.trim()}>{label}</Button>
      </form>
    </Modal>}
  </>;
}
