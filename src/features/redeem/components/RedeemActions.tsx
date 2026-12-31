import { useRef, useState } from 'react';
import { Check, Truck, X } from 'lucide-react';
import { ActionDropdown, Button, Callout, Modal } from '@/shared/ui';
import { formatNumber } from '@/shared/lib';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useRedeemStep } from '../hooks';
import type { Redemption, RedeemStep } from '../types';
import { allowedRedeemSteps } from '../policy';

/** Workflow: Requested → (Duyệt | Từ chối) → Approved → Delivered → Done. */
export function RedeemActions({ x, size = 'sm', dropdown = false }: { x: Redemption; size?: 'sm' | 'md'; dropdown?: boolean }) {
  const step = useRedeemStep();
  const { user } = useAuth();
  const [confirmation, setConfirmation] = useState<{ code: string; action: 'approve' | 'deliver' } | null>(null);
  const submitting = useRef(false);
  if (!can(user, 'redeem.manage')) return null;
  const actions = allowedRedeemSteps(x.status);
  const labels: Record<RedeemStep, string> = { approve: 'Duyệt', reject: 'Từ chối', deliver: 'Ghi nhận đã giao quà' };
  const icons = { approve: <Check size={16} />, reject: <X size={16} />, deliver: <Truck size={16} /> };
  const run = (s: RedeemStep) => {
    if (!actions.includes(s) || step.isPending || submitting.current) return;
    submitting.current = true;
    step.mutate({ code: x.code, step: s }, {
      onSuccess: () => setConfirmation(null),
      onSettled: () => { submitting.current = false; },
    });
  };
  const choose = (s: RedeemStep) => {
    if (!actions.includes(s) || step.isPending || submitting.current) return;
    if (s === 'reject') { run(s); return; }
    step.reset();
    setConfirmation({ code: x.code, action: s });
  };
  const close = () => {
    if (!step.isPending && !submitting.current) setConfirmation(null);
  };
  const confirming = confirmation?.code === x.code && actions.includes(confirmation.action) ? confirmation : null;
  return (
    <>
      {dropdown ? <ActionDropdown showDisabledItems triggerTitle={`Thao tác yêu cầu ${x.displayCode ?? x.code}`} items={actions.map(action => ({
        key: action, label: labels[action], icon: icons[action], color: action === 'reject' ? 'var(--c-danger)' : undefined,
        disabled: step.isPending, onClick: () => choose(action),
      }))} /> : actions.map(action => <Button key={action} size={size}
        variant={action === 'reject' ? 'danger' : action === 'deliver' ? 'default' : 'primary'}
        disabled={step.isPending} onClick={() => choose(action)}>{labels[action]}</Button>)}
      {confirming && <Modal open title={confirming.action === 'approve' ? 'Duyệt yêu cầu đổi quà?' : 'Xác nhận đã giao quà?'}
        onClose={close} footer={<>
          <Button disabled={step.isPending} onClick={close}>Hủy</Button>
          <Button variant="primary" loading={step.isPending} onClick={() => run(confirming.action)}>Xác nhận</Button>
        </>}>
        <p>Điểm bán: <strong>{x.retailerName} ({x.retailerCode})</strong></p>
        <p>Quà: <strong>{x.giftCode} · {x.giftName}</strong></p>
        <p>Số lượng: {x.quantity == null ? 'Chưa lưu (yêu cầu cũ)' : `${formatNumber(x.quantity)} quà`} · Tổng điểm: {formatNumber(x.points)} điểm</p>
        <p>{confirming.action === 'approve'
          ? 'Bạn xác nhận duyệt yêu cầu này? Điểm và số lượng quà đã được giữ từ lúc gửi yêu cầu.'
          : 'Chỉ xác nhận khi đã giao quà thực tế. Điểm bán sẽ xác nhận đã nhận quà trên ứng dụng.'}</p>
        {step.error && <Callout tone="danger">{errorMessage(step.error)}</Callout>}
      </Modal>}
      {step.error && !confirming && <Callout tone="danger">{errorMessage(step.error)}</Callout>}
    </>
  );
}
