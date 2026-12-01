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
  backorderShipmentId?: string | null;
  waitingForRetailer?: boolean;
}

const base = '/warehouse-documents';
const queryKey = ['warehouse-documents', 'picking-shortages'];

export function PickingShortageQueue({ canAcknowledge, canProposeLot, canSplit, canProposeStop }: {
  canAcknowledge: boolean; canProposeLot: boolean; canSplit: boolean; canProposeStop: boolean;
}) {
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
      if (decision === 'ProposePartialDispatch') {
        await http.post(`${base}/${row.documentId}/picking-backorder`, { expectedVersion: row.documentVersion });
        return;
      }
      if (decision === 'ProposeCloseShort') {
        await http.post(`${base}/${row.documentId}/backorder-stop`, { expectedVersion: row.documentVersion, reason: note.trim() });
        return;
      }
      await http.post(`${path}/acknowledge`, {
        expectedVersion: row.documentVersion, recoveryDecision: decision, recoveryNote: note.trim(),
      });
    },
    onSuccess: () => setSelected(null),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ['warehouse-documents'] }),
      client.invalidateQueries({ queryKey: ['shipments'] }),
    ]),
  });
  if (query.isSuccess && query.data.length === 0) return null;

  return <Card title="Báo thiếu hàng từ kho">
    <QueryState query={query}>{rows => <SimpleTable rows={rows} columns={[
      { header: 'Phiếu soạn / Kho', cell: row => <>{row.documentCode} · {row.warehouseCode}{row.backorderShipmentId && <div>Chờ giao bù</div>}</> },
      { header: 'Đơn hàng', cell: row => row.orderCode ?? '—' },
      { header: 'SKU / Lô', cell: row => [row.sku, row.batchCode].filter(Boolean).join(' · ') },
      { header: 'Số thùng thiếu', cell: row => row.shortage.missingQuantity },
      { header: 'Lý do', cell: row => row.shortage.reason },
      { header: 'Xử lý', cell: row => <>
        <div>{row.waitingForRetailer ? 'Chờ retailer xác nhận dừng giao bù' : row.shortage.recoveryDecision
          ? pickingShortageDecisions[row.shortage.recoveryDecision] : 'Chờ chọn hướng xử lý'}</div>
        {row.shortage.recoveryNote && <div>{row.shortage.recoveryNote}</div>}
        {canAcknowledge && <Button onClick={() => {
          acknowledge.reset();
          setBatchCode('');
          setDecision('WaitForOriginalLot');
          setNote(row.shortage.recoveryNote ?? '');
          setSelected(row);
        }}>{row.shortage.acknowledgedAt ? 'Cập nhật' : 'Chọn hướng xử lý'}</Button>}
      </> },
    ]} />}</QueryState>
    {selected && <Modal open title={`Xử lý báo thiếu · ${selected.documentCode}`} onClose={() => setSelected(null)}>
      <form onSubmit={event => {
        event.preventDefault();
        const current = query.data?.find(row => row.shortage.id === selected.shortage.id);
        if (current && (decision === 'ProposePartialDispatch' || (decision === 'ProposeAlternateLot' ? batchCode.trim() : note.trim()))) acknowledge.mutate(current);
      }}>
        <FormField label="Hướng xử lý">
          <Select options={pickingShortageDecisionOptions.filter(option =>
            option.value === 'ProposeAlternateLot' ? canProposeLot :
            option.value === 'ProposePartialDispatch' ? canSplit :
            option.value === 'ProposeCloseShort' ? canProposeStop && !!selected.backorderShipmentId : true)} value={decision}
            onChange={event => setDecision(event.target.value as PickingShortageDecision)} />
        </FormField>
        {decision === 'ProposeAlternateLot' ? <FormField label="Mã lô thay thế">
          <Input required value={batchCode} onChange={event => setBatchCode(event.target.value)} />
        </FormField> : decision !== 'ProposePartialDispatch' && <FormField label={decision === 'ProposeCloseShort' ? 'Lý do đề nghị dừng giao bù' : 'Ghi chú xử lý'}>
          <TextArea required maxLength={300} value={note} onChange={event => setNote(event.target.value)} />
        </FormField>}
        {decision === 'ProposePartialDispatch' && <p>Chốt phần đã quét để xuất. Phần đã báo thiếu chuyển sang phiếu giao bù tại kho này.</p>}
        {decision === 'ProposeCloseShort' && <p>Retailer sẽ xác nhận toàn bộ phần chưa soạn trên phiếu giao bù này.</p>}
        {acknowledge.error && <Callout tone="danger">{errorMessage(acknowledge.error)}</Callout>}
        <Button loading={acknowledge.isPending} disabled={decision !== 'ProposePartialDispatch' && (decision === 'ProposeAlternateLot' ? !batchCode.trim() : !note.trim())}>
          {decision === 'ProposePartialDispatch' ? 'Tách phần giao bù' :
            decision === 'ProposeAlternateLot' || decision === 'ProposeCloseShort' ? 'Gửi retailer xác nhận' : 'Lưu hướng xử lý'}
        </Button>
      </form>
    </Modal>}
  </Card>;
}
