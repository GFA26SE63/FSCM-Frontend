import { useState } from 'react';
import { Button, DataTable, FormField, Input, Select, TextArea } from '@/shared/ui';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { pickingShortageDecisionOptions, pickingShortageDecisions, type PickingShortageDecision } from './pickingShortageDecisions';

export interface PickingShortage {
  id: string;
  lineId: string;
  missingQuantity: number;
  reason: string;
  reportedAt: string;
  acknowledgedAt: string | null;
  recoveryNote: string | null;
  recoveryDecision: PickingShortageDecision | null;
  isRecovered: boolean;
  movedToBackorder?: boolean;
}

interface PickingShortagesPanelProps {
  lines: { id: string; sku: string; batchCode: string | null; orderCode: string | null; remaining: number }[];
  shortages: PickingShortage[];
  editable: boolean;
  canAcknowledge: boolean;
  busy: boolean;
  onReport: (lineId: string, quantity: number, reason: string) => Promise<void>;
  onAcknowledge: (id: string, decision: PickingShortageDecision, note: string) => Promise<void>;
}

export function PickingShortagesPanel({
  lines, shortages, editable, canAcknowledge, busy, onReport, onAcknowledge,
}: PickingShortagesPanelProps) {
  const [reporting, setReporting] = useState(false);
  const [lineId, setLineId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [acknowledging, setAcknowledging] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState<PickingShortageDecision>('WaitForOriginalLot');
  const availableLines = lines.filter(line => line.remaining > 0 &&
    !shortages.some(shortage => shortage.lineId === line.id && !shortage.isRecovered));
  const selectedLine = availableLines.find(line => line.id === lineId);
  const label = (line: PickingShortagesPanelProps['lines'][number] | undefined) =>
    line ? [line.orderCode, line.sku, line.batchCode].filter(Boolean).join(' · ') : 'Dòng soạn hàng';

  if (!shortages.length && (!editable || !availableLines.length)) return null;
  return <section className="picking-shortages stack" aria-label="Báo thiếu khi soạn hàng">
    <h3>Báo thiếu khi soạn hàng</h3>
    {shortages.length > 0 && <ul>{shortages.map(shortage => <li key={shortage.id}>
      <strong>{label(lines.find(line => line.id === shortage.lineId))}</strong>
      {' · '}{shortage.missingQuantity} thùng
      {' · '}{shortage.movedToBackorder ? 'Đã chuyển sang phiếu giao bù' : shortage.isRecovered ? 'Đã soạn đủ số báo thiếu' : shortage.acknowledgedAt ? 'Điều phối đã tiếp nhận' : 'Chờ điều phối'}
      <p>{shortage.reason} · {formatInstantDateTime(shortage.reportedAt)}</p>
      {shortage.recoveryNote && <p>
        {shortage.recoveryDecision ? pickingShortageDecisions[shortage.recoveryDecision] : 'Ghi chú điều phối'} · {shortage.recoveryNote}
      </p>}
      {editable && canAcknowledge && !shortage.isRecovered &&
        (acknowledging === shortage.id
          ? <form className="stack" onSubmit={event => {
            event.preventDefault();
            if (note.trim()) void onAcknowledge(shortage.id, decision, note.trim());
          }}>
            <FormField label="Hướng xử lý">
              <Select options={pickingShortageDecisionOptions.filter(option => option.value !== 'ProposeAlternateLot')} value={decision}
                onChange={event => setDecision(event.target.value as PickingShortageDecision)} />
            </FormField>
            {decision !== 'WaitForOriginalLot' && <p>Đề nghị sẽ được lưu để điều phối xem xét.</p>}
            <FormField label="Ghi chú xử lý">
              <TextArea required maxLength={300} value={note} onChange={event => setNote(event.target.value)} />
            </FormField>
            <Button disabled={busy || !note.trim()}>Lưu hướng xử lý</Button>
            <Button type="button" onClick={() => setAcknowledging(null)}>Hủy</Button>
          </form>
          : <Button type="button" disabled={busy} onClick={() => {
            setAcknowledging(shortage.id);
            setDecision(shortage.recoveryDecision === 'ProposeAlternateLot' ? 'WaitForOriginalLot' : shortage.recoveryDecision ?? 'WaitForOriginalLot');
            setNote(shortage.recoveryNote ?? '');
          }}>{shortage.acknowledgedAt ? 'Cập nhật hướng xử lý' : 'Chọn hướng xử lý'}</Button>)}
    </li>)}</ul>}
    {editable && availableLines.length > 0 && (reporting ? <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (selectedLine && Number(quantity) > 0 && reason.trim()) void onReport(lineId, Number(quantity), reason.trim());
    }}>
      <DataTable title="Chọn dòng thiếu hàng" rows={availableLines} rowKey={line => line.id} selectedKey={lineId} urlState={false}
        searchPlaceholder="Tìm mã đơn hàng, SKU hoặc lô hàng…" pageSize={5} excelFileName={null}
        onRowClick={line => { setLineId(line.id); setQuantity(String(line.remaining)); }}
        filters={[{ label: 'SKU', value: line => line.sku, options: [...new Set(availableLines.map(line => line.sku))] }]}
        columns={[
          { key: 'select', header: 'Chọn', width: '64px', render: line => <input type="radio" checked={lineId === line.id}
            aria-label={`Chọn dòng ${label(line)}`} onChange={() => { setLineId(line.id); setQuantity(String(line.remaining)); }} /> },
          { key: 'orderCode', header: 'Đơn hàng', text: line => line.orderCode ?? '—' },
          { key: 'sku', header: 'SKU', text: line => line.sku },
          { key: 'batchCode', header: 'Lô hàng', text: line => line.batchCode ?? '—' },
          { key: 'remaining', header: 'Còn cần soạn', text: line => String(line.remaining) },
        ]} />
      <FormField label="Số thùng thiếu">
        <Input required type="number" min={1} max={selectedLine?.remaining} step={1}
          value={quantity} onChange={event => setQuantity(event.target.value)} disabled={!selectedLine} />
      </FormField>
      <FormField label="Lý do thiếu hàng">
        <TextArea required maxLength={300} value={reason} onChange={event => setReason(event.target.value)} />
      </FormField>
      <Button disabled={busy || !selectedLine || !reason.trim()}>Gửi báo thiếu</Button>
      <Button type="button" onClick={() => setReporting(false)}>Hủy</Button>
    </form> : <Button type="button" disabled={busy} onClick={() => setReporting(true)}>Báo thiếu theo dòng</Button>)}
  </section>;
}
