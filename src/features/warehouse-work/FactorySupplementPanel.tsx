import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { post } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Input, Modal, Select, TextArea } from '@/shared/ui';
import { PalletCamera } from './PalletCamera';

const isFactoryCartonLine = (code: string) => code.startsWith('CDL-');

interface ReplacementLine { code: string; batchCode: string; cartonCount: number }

interface Report {
  palletCode: string;
  batchCode?: string;
  sku?: string;
  missingCartonCodes?: string[];
  replacementCartonCodes?: string[];
  outstandingReplacementCartonCodes?: string[];
  cartons?: { disposition: string }[];
  supplements?: { receiptId: string; receiptCode: string; palletCode: string; receivedCodes: string[]; dispatchCode?: string; closedDispatchCartonCount?: number; traceabilitySyncStatus?: 'Pending' | 'Retrying' | 'Synced' }[];
  replacementDispatches?: { id: string; code: string; cartonCount: number; palletCodes: string[]; lines?: ReplacementLine[] }[];
}

function loadReports(id: string, includeReplacementDispatches = false) {
  return graphql<{ warehouseReceiptReports: Report[] }>(`
    query FactorySupplementReports($id: UUID!, $includeReplacementDispatches: Boolean!) {
      warehouseReceiptReports(id: $id, includeReplacementDispatches: $includeReplacementDispatches) {
        palletCode batchCode sku missingCartonCodes replacementCartonCodes outstandingReplacementCartonCodes
        cartons { disposition }
        supplements { receiptId receiptCode palletCode receivedCodes dispatchCode closedDispatchCartonCount traceabilitySyncStatus }
        replacementDispatches @include(if: $includeReplacementDispatches) { id code cartonCount palletCodes lines { code batchCode cartonCount } }
      }
    }
  `, { id, includeReplacementDispatches }).then(result => result.warehouseReceiptReports);
}

const outstandingCodes = (row: Report) => row.outstandingReplacementCartonCodes ?? row.missingCartonCodes ?? [];
const hasReplacement = (row: Report) => row.replacementCartonCodes
  ? row.replacementCartonCodes.length > 0
  : !!row.cartons?.some(carton => carton.disposition === 'Missing');
const cartonCodesOf = (value: string) => value.trim().split(/[\s,;]+/).filter(Boolean);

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
    enabled: open && !!query.data?.some(hasReplacement),
  });
  const [original, setOriginal] = useState('');
  const [pallet, setPallet] = useState('');
  const [cartons, setCartons] = useState('');
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [scanError, setScanError] = useState('');
  const [line, setLine] = useState<ReplacementLine>();
  const [count, setCount] = useState('');
  const receive = useApiMutation((data: { palletCode: string; cartonCodes: string[]; receivedCount?: number }) => post(`${url}/receive-pallet`, {
    palletCode: data.palletCode, expectedVersion: version, cartons: [],
    supplement: { requestId, originalPalletCode: original, cartonCodes: data.cartonCodes, reason, receivedCount: data.receivedCount },
  }), { success: 'Đã ghi sổ phiếu nhập bổ sung.' });
  const pending = query.data?.filter(row => outstandingCodes(row).length) ?? [];
  const legacyPending = pending.filter(row => !isFactoryCartonLine(row.palletCode));
  const selected = legacyPending.find(row => row.palletCode === original);
  const history = query.data?.flatMap(row => row.supplements ?? []) ?? [];

  function choosePallet(originalCode: string, receivedCode: string) {
    setOriginal(originalCode);
    setPallet(receivedCode);
    setCartons('');
    setScanError('');
    setLine(undefined);
  }

  async function scanCode(value: string) {
    if (!selected || receive.isPending) return;
    const code = value.trim();
    if (/^PID-[^\s,;]+$/i.test(code)) {
      if (pallet.trim() !== code) setCartons('');
      setPallet(code);
      setScanError('');
      return;
    }
    if (!/^CID-[^\s,;]+$/i.test(code)) {
      setScanError('Mã vừa quét không phải tem QR pallet (PID) hoặc thùng (CID) của nhà máy.');
      return;
    }
    if (!pallet.trim()) {
      setScanError('Quét hoặc nhập mã pallet thực nhận trước khi quét thùng.');
      return;
    }
    setScanError('');
    setCartons(current => cartonCodesOf(current).some(existing => existing.toUpperCase() === code.toUpperCase())
      ? current : [current.trim(), code].filter(Boolean).join('\n'));
  }

  if (!open && !query.isError && !pending.length && !history.length) return null;
  return <>
    <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>Nhận bổ sung theo phiếu thiếu</Button>
    <Modal open={open} width={760} title="Nhận bổ sung theo phiếu thiếu"
      onClose={() => { if (!receive.isPending) setOpen(false); }}>
      {open && <section className="stack">
        {query.isError && <Callout tone="danger">{errorMessage(query.error)} <Button size="sm" onClick={() => void query.refetch()}>Tải lại</Button></Callout>}
        {dispatches.isError && <Callout tone="warn">Chưa tải được số liệu xuất bù từ nhà máy. {errorMessage(dispatches.error)}</Callout>}
        {query.data?.filter(hasReplacement).map(row => {
          const linked = dispatches.data?.find(item => item.palletCode === row.palletCode)?.replacementDispatches ?? [];
          const received = row.supplements?.reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0;
          return <div key={row.palletCode}>
            <strong>{isFactoryCartonLine(row.palletCode) ? [row.sku, row.batchCode].filter(Boolean).join(' · ') : row.palletCode}</strong>
            <p>Đã xuất bù {dispatches.isSuccess ? linked.reduce((total, note) => total + note.cartonCount, 0) : '—'} · Kho đã nhập bổ sung {received} · Còn cần bù {outstandingCodes(row).length} thùng</p>
            {linked.map(note => <div key={note.id}>
              <b>{note.code}</b> · Đã xuất {note.cartonCount} · Đã nhận {row.supplements?.filter(receipt => note.palletCodes.includes(receipt.palletCode))
                .reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0} thùng
              {note.lines?.map(item => {
                const closed = row.supplements?.some(receipt => receipt.palletCode === item.code && receipt.closedDispatchCartonCount != null);
                return <div key={item.code}>{item.batchCode} · {item.cartonCount} thùng{' '}
                  {allowed && !closed && <Button size="sm" disabled={receive.isPending} onClick={() => {
                    choosePallet(row.palletCode, item.code);
                    setRequestId(crypto.randomUUID()); setLine(item); setCount(String(item.cartonCount));
                    setReason('Nhận bổ sung từ nhà máy');
                  }}>Kiểm đếm thùng bù</Button>}
                  {closed && ' · Đã đối chiếu'}
                </div>;
              })}
              {note.palletCodes.filter(code => !isFactoryCartonLine(code)).map(code => {
                const canReceive = allowed && outstandingCodes(row).length > 0;
                return canReceive ? <button type="button" className="btn btn-sm" key={code}
                  onClick={() => choosePallet(row.palletCode, code)}>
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
        {allowed && line && <form className="stack" onSubmit={event => {
          event.preventDefault();
          const receivedCount = Number(count);
          const cartonCodes = receivedCount > 0 && receivedCount < line.cartonCount ? cartonCodesOf(cartons) : [];
          receive.mutate({ palletCode: line.code, cartonCodes, receivedCount }, { onSuccess: () => {
            setRequestId(crypto.randomUUID()); choosePallet('', ''); setReason('');
          } });
        }}>
          <h4>Nhập bổ sung lô {line.batchCode}</h4>
          <label>Số thùng đạt <Input type="number" min={0} max={line.cartonCount} step={1} value={count}
            onChange={event => setCount(event.target.value)} required disabled={receive.isPending} /></label>
          {Number(count) > 0 && Number(count) < line.cartonCount && <label>Mã thùng thực nhận đạt
            <TextArea rows={2} value={cartons} onChange={event => setCartons(event.target.value)} required disabled={receive.isPending} /></label>}
          <label>Lý do đối chiếu <Input value={reason} onChange={event => setReason(event.target.value)}
            maxLength={300} required disabled={receive.isPending} /></label>
          <div className="row-wrap">
            <Button type="submit" variant="primary" loading={receive.isPending}>Ghi sổ phiếu nhập bổ sung</Button>
            <Button type="button" disabled={receive.isPending} onClick={() => choosePallet('', '')}>Hủy</Button>
          </div>
        </form>}
        {allowed && !line && legacyPending.length > 0 && <form className="stack" onSubmit={event => {
          event.preventDefault();
          const cartonCodes = cartonCodesOf(cartons);
          if (!selected || !cartonCodes.length) return;
          receive.mutate({ palletCode: pallet.trim(), cartonCodes }, { onSuccess: () => {
            setRequestId(crypto.randomUUID()); choosePallet('', ''); setReason('');
          } });
        }}>
          <label>Pallet gốc <Select value={original} placeholder="Chọn pallet cần bù"
            options={legacyPending.map(row => ({ value: row.palletCode, label: `${row.palletCode} · cần bù ${outstandingCodes(row).length} thùng` }))}
            onChange={event => {
              const code = event.target.value;
              choosePallet(code, legacyPending.find(row => row.palletCode === code)?.missingCartonCodes?.length ? code : '');
            }} /></label>
          {selected && <>
            <label>Mã pallet thực nhận <Input value={pallet} onChange={event => setPallet(event.target.value)} required /></label>
            <label>Tem thùng thực nhận đạt <TextArea rows={3} value={cartons} onChange={event => setCartons(event.target.value)} required /></label>
            <PalletCamera key={`${original}:${pallet.trim()}`} target="pallet hoặc thùng"
              onScan={scanCode} disabled={receive.isPending}
              description={pallet.trim() ? 'Quét từng tem CID của thùng đạt để thêm vào danh sách.' : 'Quét tem PID của pallet thực nhận trước, rồi quét tem CID của từng thùng đạt.'} />
            {scanError && <Callout tone="warn">{scanError}</Callout>}
            <label>Lý do nhận bổ sung <Input value={reason} maxLength={300} onChange={event => setReason(event.target.value)} required /></label>
            {pallet === original && <details><summary>Tem còn thiếu trên pallet gốc</summary><ul>{selected.missingCartonCodes?.map(code => <li key={code}>{code}</li>)}</ul></details>}
            <Button type="submit" variant="primary" loading={receive.isPending}>Ghi sổ phiếu nhập bổ sung</Button>
          </>}
        </form>}
      </section>}
    </Modal>
  </>;
}
