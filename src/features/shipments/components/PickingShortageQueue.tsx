import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PickingShortage } from '@/features/warehouse-work/PickingShortagesPanel';
import { pickingShortageDecisionOptions, pickingShortageDecisions, type PickingShortageDecision } from '@/features/warehouse-work/pickingShortageDecisions';
import { errorMessage } from '@/shared/api/errors';
import { http } from '@/shared/api/http';
import { Button, Callout, Card, FormField, Input, Modal, QueryState, Select, SimpleTable, TextArea } from '@/shared/ui';

interface QueueRow {
  documentId: string;
  documentCode: string;
  documentVersion: number;
  warehouseCode: string;
  orderCode: string | null;
  sku: string;
  batchCode: string | null;
  shortage: PickingShortage;
}

const base = '/warehouse-documents';
const queryKey = ['warehouse-documents', 'picking-shortages'];

export function PickingShortageQueue({ canAcknowledge, canProposeLot }: { canAcknowledge: boolean; canProposeLot: boolean }) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<QueueRow | null>(null);
  const [note, setNote] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [decision, setDecision] = useState<PickingShortageDecision>('WaitForOriginalLot');
  const query = useQuery({ queryKey, queryFn: async () => (await http.get<QueueRow[]>(`${base}/picking-shortages`)).data });
  const acknowledge = useMutation({
    mutationFn: async (row: QueueRow) => {
      const path = `${base}/${row.documentId}/picking-shortages/${row.shortage.id}`;
      if (decision === 'ProposeAlternateLot') {
        await http.post(`${path}/lot-offer`, { expectedVersion: row.documentVersion, batchCode: batchCode.trim() });
        return;
      }
      await http.post(`${path}/acknowledge`, {
        expectedVersion: row.documentVersion, recoveryDecision: decision, recoveryNote: note.trim(),
      });
    },
    onSuccess: () => setSelected(null),
    onSettled: () => client.invalidateQueries({ queryKey: ['warehouse-documents'] }),
  });
  if (query.isSuccess && query.data.length === 0) return null;

  return <Card title="Báo thiếu hàng từ kho">
    <QueryState query={query}>{rows => <SimpleTable rows={rows} columns={[
      { header: 'Phiếu soạn / Kho', cell: row => `${row.documentCode} · ${row.warehouseCode}` },
      { header: 'Đơn hàng', cell: row => row.orderCode ?? '—' },
      { header: 'SKU / Lô', cell: row => [row.sku, row.batchCode].filter(Boolean).join(' · ') },
      { header: 'Số thùng thiếu', cell: row => row.shortage.missingQuantity },
      { header: 'Lý do', cell: row => row.shortage.reason },
      { header: 'Xử lý', cell: row => <>
        <div>{row.shortage.recoveryDecision ? pickingShortageDecisions[row.shortage.recoveryDecision] : 'Chờ chọn hướng xử lý'}</div>
        {row.shortage.recoveryNote && <div>{row.shortage.recoveryNote}</div>}
        {canAcknowledge && <Button onClick={() => {
          acknowledge.reset();
          setBatchCode('');
          setDecision(!canProposeLot && row.shortage.recoveryDecision === 'ProposeAlternateLot'
            ? 'WaitForOriginalLot' : row.shortage.recoveryDecision ?? 'WaitForOriginalLot');
          setNote(row.shortage.recoveryNote ?? '');
          setSelected(row);
        }}>{row.shortage.acknowledgedAt ? 'Cập nhật' : 'Chọn hướng xử lý'}</Button>}
      </> },
    ]} />}</QueryState>
    {selected && <Modal open title={`Xử lý báo thiếu · ${selected.documentCode}`} onClose={() => setSelected(null)}>
      <form onSubmit={event => {
        event.preventDefault();
        const current = query.data?.find(row => row.shortage.id === selected.shortage.id);
        if (current && (decision === 'ProposeAlternateLot' ? batchCode.trim() : note.trim())) acknowledge.mutate(current);
      }}>
        <FormField label="Hướng xử lý">
          <Select options={pickingShortageDecisionOptions.filter(option => canProposeLot || option.value !== 'ProposeAlternateLot')} value={decision}
            onChange={event => setDecision(event.target.value as PickingShortageDecision)} />
        </FormField>
        {decision === 'ProposeAlternateLot' ? <FormField label="Mã lô thay thế">
          <Input required value={batchCode} onChange={event => setBatchCode(event.target.value)} />
        </FormField> : <FormField label="Ghi chú xử lý">
          <TextArea required maxLength={300} value={note} onChange={event => setNote(event.target.value)} />
        </FormField>}
        {decision === 'ProposePartialDispatch' && <p>Ghi phương án giao một phần để theo dõi phần thiếu.</p>}
        {decision === 'ProposeCloseShort' && <p>Chỉ chốt thiếu và đối soát sau khi retailer đồng ý ngừng giao.</p>}
        {acknowledge.error && <Callout tone="danger">{errorMessage(acknowledge.error)}</Callout>}
        <Button loading={acknowledge.isPending} disabled={decision === 'ProposeAlternateLot' ? !batchCode.trim() : !note.trim()}>
          {decision === 'ProposeAlternateLot' ? 'Gửi retailer xác nhận' : 'Lưu hướng xử lý'}
        </Button>
      </form>
    </Modal>}
  </Card>;
}
