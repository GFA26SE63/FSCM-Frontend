import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { http, post } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Input, Select, TextArea } from '@/shared/ui';

interface Report {
  palletCode: string;
  missingCartonCodes?: string[];
  replacementCartonCodes?: string[];
  outstandingReplacementCartonCodes?: string[];
  cartons?: { disposition: string }[];
  supplements?: { receiptId: string; receiptCode: string; palletCode: string; receivedCodes: string[]; dispatchCode?: string; traceabilitySyncStatus?: 'Pending' | 'Retrying' | 'Synced' }[];
  replacementDispatches?: { id: string; code: string; cartonCount: number; palletCodes: string[] }[];
}

const outstandingCodes = (row: Report) => row.outstandingReplacementCartonCodes ?? row.missingCartonCodes ?? [];
const hasReplacement = (row: Report) => row.replacementCartonCodes
  ? row.replacementCartonCodes.length > 0
  : !!row.cartons?.some(carton => carton.disposition === 'Missing');

export function FactorySupplementPanel({ id, version }: { id: string; version: number }) {
  const { user } = useAuth();
  const allowed = hasOperation(user, 'api:WarehouseDocuments.ReceivePallet');
  const url = `/warehouse-documents/${id}`;
  const query = useQuery({
    queryKey: ['factory-supplement', id],
    queryFn: () => http.get<Report[]>(`${url}/receipt-reports`).then(response => response.data),
    refetchInterval: current => current.state.data?.some(row =>
      row.supplements?.some(receipt => receipt.traceabilitySyncStatus === 'Pending' || receipt.traceabilitySyncStatus === 'Retrying')) ? 30_000 : false,
  });
  const dispatches = useQuery({
    queryKey: ['factory-supplement', id, 'dispatches'],
    queryFn: () => http.get<Report[]>(`${url}/receipt-reports?includeReplacementDispatches=true`).then(response => response.data),
    enabled: !!query.data?.some(hasReplacement),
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
  const pending = query.data?.filter(row => outstandingCodes(row).length) ?? [];
  const selected = pending.find(row => row.palletCode === original);
  const history = query.data?.flatMap(row => row.supplements ?? []) ?? [];
  if (query.isError) return <Callout tone="danger">{errorMessage(query.error)}</Callout>;
  if (!pending.length && !history.length) return null;
  return <section className="stack">
    <h3>Nhận bổ sung hàng thiếu hoặc hỏng</h3>
    {dispatches.isError && <Callout tone="warn">Chưa tải được số liệu xuất bù từ nhà máy. {errorMessage(dispatches.error)}</Callout>}
    {query.data?.filter(hasReplacement).map(row => {
      const linked = dispatches.data?.find(item => item.palletCode === row.palletCode)?.replacementDispatches ?? [];
      const received = row.supplements?.reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0;
      return <div key={row.palletCode}>
        <strong>{row.palletCode}</strong>
        <p>Đã xuất bù {dispatches.isSuccess ? linked.reduce((total, note) => total + note.cartonCount, 0) : '—'} · Kho đã nhập bổ sung {received} · Còn cần bù {outstandingCodes(row).length} thùng</p>
        {linked.map(note => <div key={note.id}>
          <b>{note.code}</b> · Đã xuất {note.cartonCount} · Đã nhận {row.supplements?.filter(receipt => note.palletCodes.includes(receipt.palletCode))
            .reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0} thùng
          {note.palletCodes.map(code => {
            const canReceive = allowed && outstandingCodes(row).length > 0;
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
      <label>Pallet gốc <Select value={original} placeholder="Chọn pallet cần bù"
        options={pending.map(row => ({ value: row.palletCode, label: `${row.palletCode} · cần bù ${outstandingCodes(row).length} thùng` }))}
        onChange={event => {
          setOriginal(event.target.value);
          setPallet(pending.find(row => row.palletCode === event.target.value)?.missingCartonCodes?.length ? event.target.value : '');
          setCartons('');
        }} /></label>
      {selected && <>
        <label>Mã pallet thực nhận <Input value={pallet} onChange={event => setPallet(event.target.value)} required /></label>
        <label>Tem thùng thực nhận đạt <TextArea rows={3} value={cartons} onChange={event => setCartons(event.target.value)} required /></label>
        <label>Lý do nhận bổ sung <Input value={reason} maxLength={300} onChange={event => setReason(event.target.value)} required /></label>
        {pallet === original && <details><summary>Tem còn thiếu trên pallet gốc</summary><ul>{selected.missingCartonCodes?.map(code => <li key={code}>{code}</li>)}</ul></details>}
        <Button type="submit" variant="primary" loading={receive.isPending}>Ghi sổ phiếu nhập bổ sung</Button>
      </>}
    </form>}
  </section>;
}
