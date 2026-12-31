import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Callout, Input, Modal, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { shipmentsApi } from '../api';
import type { Shipment } from '../types';

export function ReceiptCorrectionDialog({ shipmentId, onClose }: { shipmentId: string; onClose: () => void }) {
  const detail = useQuery({ queryKey: ['shipments', 'detail', shipmentId], queryFn: () => shipmentsApi.detail(shipmentId) });
  return <Modal open title="Điều chỉnh biên nhận" onClose={onClose} footer={<Button onClick={onClose} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>}>
    {detail.isPending && <p>Đang tải biên nhận…</p>}
    {detail.isError && <Callout tone="danger">{errorMessage(detail.error)}</Callout>}
    {detail.data && (detail.data.receipt
      ? <ReceiptCorrectionForm key={detail.data.version} shipment={detail.data} onClose={onClose} />
      : <Callout tone="warn">Phần giao này chưa có biên nhận để điều chỉnh.</Callout>)}
  </Modal>;
}

function ReceiptCorrectionForm({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const lines = shipment.receipt!.lines;
  const [codes, setCodes] = useState(shipment.receipt!.qrCodes.join('\n'));
  const [damage, setDamage] = useState<Record<string, number>>(
    () => Object.fromEntries(lines.map(row => [row.batchId, row.damagedQuantity])),
  );
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const correct = useApiMutation(shipmentsApi.correctReceipt, { success: 'Đã điều chỉnh biên nhận.' });

  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    correct.mutate({ shipment, reason, evidence, receivedQrCodes: codes.trim().split(/[\s,;]+/).filter(Boolean),
      damage: lines.map(line => ({ batchId: line.batchId, quantity: damage[line.batchId] })),
    }, { onSuccess: onClose });
  }}>
    <Callout tone="info">Kiểm tra chứng từ thực tế. Hệ thống lưu lại biên nhận cũ để đối soát.</Callout>
    <label>Tem thực nhận, mỗi tem một dòng <TextArea rows={5} value={codes} onChange={event => setCodes(event.target.value)} /></label>
    {lines.map((line, index) => {
      const source = shipment.lines?.find(row => row.batchId === line.batchId);
      return <label key={line.batchId}>Số thùng hỏng · {source?.batchCode ?? `Dòng ${index + 1}`}
        <Input type="number" min={0} max={line.expectedQuantity} step={1} required value={damage[line.batchId]}
          onChange={event => setDamage(current => ({ ...current, [line.batchId]: Number(event.target.value) }))} />
      </label>;
    })}
    <label>Lý do <Input required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
    <label>Bằng chứng hoặc mã biên bản <Input required maxLength={500} value={evidence} onChange={event => setEvidence(event.target.value)} /></label>
    <Button variant="primary" type="submit" loading={correct.isPending}>Lưu điều chỉnh</Button>
  </form>;
}
