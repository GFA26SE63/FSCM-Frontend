import { useState } from 'react';
import { errorMessage } from '@/shared/api/errors';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { formatMoney } from '@/shared/lib';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { Button, Callout, Input, Modal } from '@/shared/ui';
import { warehouseReturnsApi, type CloseDecision, type WarehouseReturn } from './returns';

/** What the request was approved for; the choices and the amounts depend on it. */
export interface CollectionSettlement { replacement: boolean; unbilled: boolean; amount: number }

/** Ends a short collection. Exchanges default to the full quantity; for money the administrator must choose the cause. */
export function CloseCollectionDialog({ receipt, settlement, onClose }: {
  receipt: { id: string; code: string; version: number; expectedQuantity: number; receivedQuantity: number };
  settlement: CollectionSettlement; onClose: () => void;
}) {
  const { expectedQuantity: approved, receivedQuantity: received } = receipt;
  const { replacement, unbilled, amount } = settlement;
  const [decision, setDecision] = useState<CloseDecision | ''>(replacement ? 'ApprovedQuantity' : unbilled ? 'ReceivedQuantity' : '');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const close = useApiMutation(warehouseReturnsApi.closeCollection, { notify: false, onSuccess: onClose });
  const needsEvidence = decision === 'ApprovedQuantity' && (!replacement || received === 0);
  const options: [CloseDecision, string][] = replacement ? [
    ['ApprovedQuantity', `Đổi đủ ${approved} thùng`],
    ['ReceivedQuantity', received ? `Chỉ đổi ${received} thùng, vì khách không trả phần còn lại` : 'Không đổi và đóng hồ sơ, vì khách không trả hàng'],
  ] : unbilled ? [] : [
    ['ApprovedQuantity', `Khách đã giao đủ, hàng thất lạc sau đó: tính tiền ${approved} thùng, ${formatMoney(amount)}`],
    ['ReceivedQuantity', `Khách không trả phần còn lại: tính tiền ${received} thùng, ${received ? `khoảng ${formatMoney(Math.round(amount * received / approved))}` : formatMoney(0)}`],
  ];
  return <Modal open width={600} title="Chốt thu hồi" subtitle={receipt.code} busy={close.isPending} onClose={onClose} footer={<>
    <Button disabled={close.isPending} onClick={onClose}>Hủy</Button>
    <Button variant="primary" loading={close.isPending} disabled={!decision || !reason.trim() || (needsEvidence && !evidence.trim())}
      onClick={() => { if (decision) close.mutate({ id: receipt.id, version: receipt.version, decision, reason: reason.trim(),
        evidence: needsEvidence ? evidence.trim() : undefined }); }}>Xác nhận chốt</Button>
  </>}>
    <div className="stack">
      <Callout tone="warn">Kho đã nhận {received}/{approved} thùng. Sau khi chốt, phiếu không nhận bổ sung thêm. Phần thiếu vẫn được lưu để kho đối soát.</Callout>
      {unbilled && !replacement && <p>Phần hàng này chưa tính tiền nên không phát sinh cấn nợ hoặc hoàn tiền.</p>}
      {options.length > 0 && <fieldset className="stack" style={{ border: 0, margin: 0, padding: 0 }}>
        <legend>{replacement ? 'Số lượng đổi' : 'Nguyên nhân thiếu'}</legend>
        {options.map(([value, label]) => <label key={value} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <input type="radio" name="close-collection" value={value} checked={decision === value} onChange={() => setDecision(value)} />
          <span>{label}</span>
        </label>)}
      </fieldset>}
      {needsEvidence && <label>{replacement ? 'Bằng chứng miễn thu hồi' : 'Bằng chứng khách đã giao đủ'}
        <Input maxLength={500} value={evidence} onChange={event => setEvidence(event.target.value)} placeholder="Ví dụ: mã biên bản bàn giao, đường dẫn ảnh" /></label>}
      <label>Lý do chốt <Input maxLength={350} value={reason} onChange={event => setReason(event.target.value)} /></label>
      {close.isError && <Callout tone="danger">{errorMessage(close.error)}</Callout>}
    </div>
  </Modal>;
}

/** How and why an administrator ended a short collection. */
export function CollectionClosureNote({ receipt }: { receipt: WarehouseReturn }) {
  const { closure, receivedQuantity: received, expectedQuantity: approved } = receipt;
  if (!closure) return null;
  return <Callout tone="neutral">
    Đã chốt thu hồi lúc {formatInstantDateTime(closure.closedAt)}, kho nhận {received}/{approved} thùng. {closure.decision === 'ApprovedQuantity'
      ? `Xử lý theo đủ ${approved} thùng được duyệt.`
      : received ? `Xử lý theo ${received} thùng kho thực nhận.` : 'Không đổi hoặc hoàn tiền vì chưa nhận thùng nào.'}
    <div>Lý do: {closure.reason}</div>
    {closure.evidence && <div>Bằng chứng: {closure.evidence}</div>}
  </Callout>;
}
