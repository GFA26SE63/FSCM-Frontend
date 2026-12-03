import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { post } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Input, Modal, Select, TextArea } from '@/shared/ui';

interface Report {
  palletCode: string;
  missingCartonCodes?: string[];
  cartons?: { disposition: string }[];
  supplements?: { receiptId: string; receiptCode: string; palletCode: string; receivedCodes: string[]; dispatchCode?: string; traceabilitySyncStatus?: 'Pending' | 'Retrying' | 'Synced' }[];
  replacementDispatches?: { id: string; code: string; cartonCount: number; palletCodes: string[] }[];
}

function loadReports(id: string, includeReplacementDispatches = false) {
  return graphql<{ warehouseReceiptReports: Report[] }>(`
    query FactorySupplementReports($id: UUID!, $includeReplacementDispatches: Boolean!) {
      warehouseReceiptReports(id: $id, includeReplacementDispatches: $includeReplacementDispatches) {
        palletCode missingCartonCodes cartons { disposition }
        supplements { receiptId receiptCode palletCode receivedCodes dispatchCode traceabilitySyncStatus }
        replacementDispatches @include(if: $includeReplacementDispatches) { id code cartonCount palletCodes }
      }
    }
  `, { id, includeReplacementDispatches }).then(result => result.warehouseReceiptReports);
}

export function FactorySupplementAction({ id, version }: { id: string; version: number }) {
  const { user } = useAuth();
  const allowed = hasOperation(user, 'api:WarehouseDocuments.ReceivePallet');
  const url = `/warehouse-documents/${id}`;
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['factory-supplement', id],
    queryFn: () => loadReports(id),
    refetchInterval: current => current.state.data?.some(row =>
      row.supplements?.some(receipt => receipt.traceabilitySyncStatus === 'Pending' || receipt.traceabilitySyncStatus === 'Retrying')) ? 30_000 : false,
  });
  const dispatches = useQuery({
    queryKey: ['factory-supplement', id, 'dispatches'],
    queryFn: () => loadReports(id, true),
    enabled: open && !!query.data?.some(row => row.cartons?.some(carton => carton.disposition === 'Missing')),
  });
  const [original, setOriginal] = useState('');
  const [pallet, setPallet] = useState('');
  const [cartons, setCartons] = useState('');
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const receive = useApiMutation((data: { palletCode: string; cartonCodes: string[] }) => post(`${url}/receive-pallet`, {
    palletCode: data.palletCode, expectedVersion: version, cartons: [],
    supplement: { requestId, originalPalletCode: original, cartonCodes: data.cartonCodes, reason },
  }), { success: 'Đã ghi sổ phiếu nhập bổ sung.' });
  const pending = query.data?.filter(row => row.missingCartonCodes?.length) ?? [];
  const selected = pending.find(row => row.palletCode === original);
  const history = query.data?.flatMap(row => row.supplements ?? []) ?? [];
  if (!open && !query.isError && !pending.length && !history.length) return null;
  return <>
    <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>Nhận bổ sung theo phiếu thiếu</Button>
    <Modal open={open} width={760} title="Nhận bổ sung theo phiếu thiếu"
      onClose={() => { if (!receive.isPending) setOpen(false); }}>
      {open && <section className="stack">
        {query.isError && <Callout tone="danger">{errorMessage(query.error)} <Button size="sm" onClick={() => void query.refetch()}>Tải lại</Button></Callout>}
        {dispatches.isError && <Callout tone="warn">Chưa tải được số liệu xuất bù từ nhà máy. {errorMessage(dispatches.error)}</Callout>}
        {query.data?.filter(row => row.cartons?.some(carton => carton.disposition === 'Missing')).map(row => {
          const linked = dispatches.data?.find(item => item.palletCode === row.palletCode)?.replacementDispatches ?? [];
          const received = row.supplements?.reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0;
          return <div key={row.palletCode}>
            <strong>{row.palletCode}</strong>
            <p>Đã xuất bù {dispatches.isSuccess ? linked.reduce((total, note) => total + note.cartonCount, 0) : '—'} · Kho đã nhập bổ sung {received} · Còn thiếu {row.missingCartonCodes?.length ?? 0} thùng</p>
            {linked.map(note => <div key={note.id}>
              <b>{note.code}</b> · Đã xuất {note.cartonCount} · Đã nhận {row.supplements?.filter(receipt => note.palletCodes.includes(receipt.palletCode))
                .reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0} thùng
              {note.palletCodes.map(code => {
                const canReceive = allowed && !!row.missingCartonCodes?.length;
                return canReceive ? <button type="button" className="btn btn-sm" key={code}
                  onClick={() => { setOriginal(row.palletCode); setPallet(code); setCartons(''); }}>
                  Nhận pallet {code}
                </button> : <div key={code}>{code}</div>;
              })}
            </div>)}
          </div>;
        })}
        {history.map(row => <div key={row.receiptId}>
          <a href={`/warehouse-inbound/${row.receiptId}`}>{row.receiptCode}</a> · {row.receivedCodes.length} thùng{row.dispatchCode && ` · ${row.dispatchCode}`}
          {row.traceabilitySyncStatus === 'Synced' && ' · Nhà máy đã xác nhận'}
          {row.traceabilitySyncStatus === 'Pending' && ' · Chờ gửi về nhà máy'}
          {row.traceabilitySyncStatus === 'Retrying' && ' · Đang thử gửi lại về nhà máy'}
        </div>)}
        {allowed && pending.length > 0 && <form className="stack" onSubmit={event => {
          event.preventDefault();
          const cartonCodes = cartons.trim().split(/[\s,;]+/).filter(Boolean);
          if (!selected || !cartonCodes.length) return;
          receive.mutate({ palletCode: pallet.trim(), cartonCodes }, { onSuccess: () => {
            setRequestId(crypto.randomUUID()); setOriginal(''); setPallet(''); setCartons(''); setReason('');
          } });
        }}>
          <label>Pallet gốc <Select value={original} placeholder="Chọn pallet thiếu"
            options={pending.map(row => ({ value: row.palletCode, label: `${row.palletCode} · thiếu ${row.missingCartonCodes!.length} thùng` }))}
            onChange={event => { setOriginal(event.target.value); setPallet(event.target.value); setCartons(''); }} /></label>
          {selected && <>
            <label>Mã pallet thực nhận <Input value={pallet} onChange={event => setPallet(event.target.value)} required /></label>
            <label>Tem thùng thực nhận đạt <TextArea rows={3} value={cartons} onChange={event => setCartons(event.target.value)} required /></label>
            <label>Lý do nhận bổ sung <Input value={reason} maxLength={300} onChange={event => setReason(event.target.value)} required /></label>
            {pallet === original && <details><summary>Tem còn thiếu trên pallet gốc</summary><ul>{selected.missingCartonCodes?.map(code => <li key={code}>{code}</li>)}</ul></details>}
            <Button type="submit" variant="primary" loading={receive.isPending}>Ghi sổ phiếu nhập bổ sung</Button>
          </>}
        </form>}
      </section>}
    </Modal>
  </>;
}
