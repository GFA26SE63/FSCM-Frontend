import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PickingShortage } from '@/features/warehouse-work/PickingShortagesPanel';
import { pickingShortageDecisionOptions, pickingShortageDecisions, type PickingShortageDecision } from '@/features/warehouse-work/pickingShortageDecisions';
import { errorMessage } from '@/shared/api/errors';
import { http } from '@/shared/api/http';
import { formatMoney } from '@/shared/lib';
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
const lotPath = (row: QueueRow) => `${base}/${row.documentId}/picking-shortages/${row.shortage.id}`;

interface LotPrice { lockedAmount: number; replacementAmount: number; companyDifference: number }

export function PickingShortageQueue({ canAcknowledge, canProposeLot, canApproveCompanyDifference, canSplit, canProposeStop }: {
  canAcknowledge: boolean; canProposeLot: boolean; canApproveCompanyDifference: boolean; canSplit: boolean; canProposeStop: boolean;
}) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<QueueRow | null>(null);
  const [note, setNote] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [approved, setApproved] = useState(false);
  const [decision, setDecision] = useState<PickingShortageDecision>('WaitForOriginalLot');
  const query = useQuery({ queryKey, queryFn: async () => (await http.get<QueueRow[]>(`${base}/picking-shortages`)).data });
  const preview = useMutation({
    mutationFn: async ({ row, code }: { row: QueueRow; code: string }) =>
      (await http.post<LotPrice | null>(`${lotPath(row)}/lot-price-preview`, { expectedVersion: row.documentVersion, batchCode: code })).data,
  });
  const currentRow = query.data?.find(row => row.shortage.id === selected?.shortage.id);
  const priceChecked = preview.isSuccess && preview.variables?.row.shortage.id === currentRow?.shortage.id &&
    preview.variables?.row.documentVersion === currentRow?.documentVersion && preview.variables?.code === batchCode.trim();
  const price = priceChecked ? preview.data : null;
  const companyDifference = price?.companyDifference ?? 0;
  const canSendLot = priceChecked && (companyDifference === 0 || canApproveCompanyDifference && approved);
  const acknowledge = useMutation({
    mutationFn: async (row: QueueRow) => {
      const path = lotPath(row);
      if (decision === 'ProposeAlternateLot') {
        await http.post(`${path}/lot-offer`, { expectedVersion: row.documentVersion, batchCode: batchCode.trim(),
          approvedCompanyDifference: companyDifference > 0 ? companyDifference : undefined });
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

  return <Card title="Báo thiếu hàng từ kho" actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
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
          preview.reset();
          setApproved(false);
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
        if (currentRow && (decision === 'ProposePartialDispatch' || (decision === 'ProposeAlternateLot' ? canSendLot : note.trim())))
          acknowledge.mutate(currentRow);
      }}>
        <FormField label="Hướng xử lý">
          <Select options={pickingShortageDecisionOptions.filter(option =>
            option.value === 'ProposeAlternateLot' ? canProposeLot :
            option.value === 'ProposePartialDispatch' ? canSplit :
            option.value === 'ProposeCloseShort' ? canProposeStop && !!selected.backorderShipmentId : true)} value={decision}
            onChange={event => setDecision(event.target.value as PickingShortageDecision)} />
        </FormField>
        {decision === 'ProposeAlternateLot' ? <>
          <FormField label="Mã lô thay thế">
            <Input required value={batchCode} onChange={event => { setBatchCode(event.target.value); setApproved(false); preview.reset(); }} />
          </FormField>
          <Button type="button" loading={preview.isPending} disabled={!currentRow || !batchCode.trim()} onClick={() => {
            if (currentRow) { setApproved(false); preview.mutate({ row: currentRow, code: batchCode.trim() }); }
          }}>Kiểm tra giá lô thay thế</Button>
          {preview.error && <Callout tone="danger">{errorMessage(preview.error)}</Callout>}
          {price && <dl className="table-detail-fields">
            <div><dt>Khách đã chốt</dt><dd>{formatMoney(price.lockedAmount)}</dd></div>
            <div><dt>Giá tính theo lô thay thế</dt><dd>{formatMoney(price.replacementAmount)}</dd></div>
            <div><dt>Công ty bù</dt><dd>{formatMoney(companyDifference)}</dd></div>
          </dl>}
          {companyDifference > 0 && (canApproveCompanyDifference
            ? <label><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} /> Duyệt khoản công ty bù và giữ giá đã chốt của khách</label>
            : <Callout tone="warn">Cần Admin mở báo thiếu này và duyệt khoản công ty bù.</Callout>)}
        </> : decision !== 'ProposePartialDispatch' && <FormField label={decision === 'ProposeCloseShort' ? 'Lý do đề nghị dừng giao bù' : 'Ghi chú xử lý'}>
          <TextArea required maxLength={300} value={note} onChange={event => setNote(event.target.value)} />
        </FormField>}
        {decision === 'ProposePartialDispatch' && <p>Chốt phần đã quét để xuất. Phần đã báo thiếu chuyển sang phiếu giao bù tại kho này.</p>}
        {decision === 'ProposeCloseShort' && <p>Retailer sẽ xác nhận toàn bộ phần chưa soạn trên phiếu giao bù này.</p>}
        {acknowledge.error && <Callout tone="danger">{errorMessage(acknowledge.error)}</Callout>}
        <Button loading={acknowledge.isPending} disabled={decision !== 'ProposePartialDispatch' && (decision === 'ProposeAlternateLot' ? !canSendLot : !note.trim())}>
          {decision === 'ProposePartialDispatch' ? 'Tách phần giao bù' :
            decision === 'ProposeAlternateLot' || decision === 'ProposeCloseShort' ? 'Gửi retailer xác nhận' : 'Lưu hướng xử lý'}
        </Button>
      </form>
    </Modal>}
  </Card>;
}
