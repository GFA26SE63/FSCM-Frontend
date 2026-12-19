import { useState } from 'react';
import { Link, useNavigate } from '@/shared/router/compat';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { post } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Input, Modal, Select, TextArea } from '@/shared/ui';
import { FactoryCartonScanner } from './FactoryCartonScanner';
import { ScannedCartonList } from './ScannedCartonList';
import { ReasonSelect } from './ReasonSelect';
import { useReceivingReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { useCartonScanDraft } from './useCartonScanDraft';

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

export function FactorySupplementAction({ id, version, countTarget }: {
  id: string; version: number; countTarget?: { original: string; replacement: string };
}) {
  const navigate = useNavigate();
  const receiptPath = `/warehouse-inbound/${encodeURIComponent(id)}`;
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
    enabled: !!countTarget || (open && !!query.data?.some(hasReplacement)),
  });
  const [selectedOriginal, setOriginal] = useState('');
  const [selectedPallet, setPallet] = useState('');
  const original = countTarget?.original ?? selectedOriginal;
  const pallet = countTarget?.replacement ?? selectedPallet;
  const [cartons, setCartons] = useState('');
  const [reason, setReason] = useState('');
  const reasonItems = useReceivingReasonOptions().data?.discrepancyReasons;
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [review, setReview] = useState(false);
  const target = dispatches.data?.find(row => row.palletCode === original);
  const alreadyCounted = target?.supplements?.some(row => row.palletCode === pallet && row.closedDispatchCartonCount != null);
  const line = countTarget && !alreadyCounted
    ? target?.replacementDispatches?.flatMap(note => note.lines ?? []).find(row => row.code === pallet)
    : undefined;
  const [countInput, setCount] = useState<string>();
  const count = countInput ?? String(line?.cartonCount ?? '');
  const draft = useCartonScanDraft(id + ':' + original + ':' + pallet.trim(), (open || !!countTarget) && !!original && !!pallet.trim());
  const scanned = draft.rows.map(item => item.code);
  const damaged = draft.rows.filter(item => item.damaged);
  const damage = damaged.length ? damaged.map(item => ({
    cartonCode: item.code, disposition: 'Damaged', reason: item.reason?.trim() ?? '', quarantineLocation: item.location?.trim() ?? '',
  })) : undefined;
  const receive = useApiMutation((data: { palletCode: string; cartonCodes: string[]; receivedCount?: number }) => post(`${url}/receive-carton-supplement`, {
    palletCode: data.palletCode, expectedVersion: version, cartons: [],
    supplement: { requestId, originalPalletCode: original, cartonCodes: data.cartonCodes, reason: reason.trim() || "Nhận bổ sung từ nhà máy", receivedCount: data.receivedCount, damagedCartons: damage },
  }), { success: 'Đã ghi sổ phiếu nhập bổ sung.' });
  const pending = query.data?.filter(row => outstandingCodes(row).length) ?? [];
  const legacyPending = pending.filter(row => !isFactoryCartonLine(row.palletCode));
  const selected = legacyPending.find(row => row.palletCode === original);
  const history = query.data?.flatMap(row => row.supplements ?? []) ?? [];

  function choosePallet(originalCode: string, receivedCode: string) {
    setOriginal(originalCode);
    setPallet(receivedCode);
    setCartons('');
    setReview(false);
  }

  if (countTarget) {
    if (!allowed) return <Callout tone="warn">Bạn không có quyền kiểm đếm hàng nhận bổ sung.</Callout>;
    if (dispatches.isLoading) return <p>Đang tải dòng hàng xuất bù…</p>;
    if (dispatches.isError) return <Callout tone="danger">{errorMessage(dispatches.error)}</Callout>;
    if (!line) return <Callout tone="warn">Dòng xuất bù không tồn tại hoặc đã được đối chiếu.</Callout>;
    return <form className="stack" onSubmit={event => {
      event.preventDefault();
      const receivedCount = scanned.length || Number(count);
      if (scanned.length > 0 && receivedCount < line.cartonCount && !review) {
        setReview(true);
        return;
      }
      const cartonCodes = scanned.length ? scanned : receivedCount > 0 && receivedCount < line.cartonCount ? cartonCodesOf(cartons) : [];
      receive.mutate({ palletCode: line.code, cartonCodes, receivedCount }, { onSuccess: () => {
        draft.clear(); navigate(receiptPath, { replace: true });
      } });
    }}>
      <h4>Nhập bổ sung lô {line.batchCode}</h4>
      <p className="muted">Phiếu xuất bù có {line.cartonCount} thùng.</p>
      <FactoryCartonScanner key={line.code} documentId={id} lineCode={line.code} lot={line.batchCode} sku={target?.sku} originalLineCode={original} disabled={receive.isPending}
        onCode={code => { draft.add(code); setReview(false); }} />
      <ScannedCartonList draft={draft} disabled={receive.isPending} />
      {review && scanned.length < line.cartonCount && <Callout tone="warn">
        Còn {line.cartonCount - scanned.length} thùng chưa quét. Có thể quét tiếp hoặc xác nhận số thực nhận.
      </Callout>}
      <label>Số thùng thực nhận <Input type="number" min={0} max={line.cartonCount} step={1} value={scanned.length || count}
        readOnly={scanned.length > 0} onChange={event => setCount(event.target.value)} required disabled={receive.isPending} /></label>
      {!scanned.length && Number(count) > 0 && Number(count) < line.cartonCount && <label>Mã thùng thực nhận đạt
        <TextArea rows={2} value={cartons} onChange={event => setCartons(event.target.value)} required disabled={receive.isPending} /></label>}
      {(!scanned.length || review) && <label>Lý do đối chiếu <ReasonSelect value={reason} onChange={setReason} items={reasonItems}
        placeholder="Nhận bổ sung từ nhà máy" disabled={receive.isPending} /></label>}
      <div className="row-wrap">
        <Button type="submit" variant="primary" loading={receive.isPending}>Ghi sổ phiếu nhập bổ sung</Button>
        <Button type="button" disabled={receive.isPending} onClick={() => navigate(receiptPath)}>Hủy</Button>
      </div>
    </form>;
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
            <strong>{[row.sku, row.batchCode].filter(Boolean).join(' · ') || 'Dòng hàng nhận thiếu'}</strong>
            <p>Đã xuất bù {dispatches.isSuccess ? linked.reduce((total, note) => total + note.cartonCount, 0) : '—'} · Kho đã nhập bổ sung {received} · Còn cần bù {outstandingCodes(row).length} thùng</p>
            {linked.map(note => <div key={note.id}>
              <b>{note.code}</b> · Đã xuất {note.cartonCount} · Đã nhận {row.supplements?.filter(receipt => note.palletCodes.includes(receipt.palletCode))
                .reduce((total, receipt) => total + receipt.receivedCodes.length, 0) ?? 0} thùng
              {note.lines?.map(item => {
                const closed = row.supplements?.some(receipt => receipt.palletCode === item.code && receipt.closedDispatchCartonCount != null);
                return <div key={item.code}>{item.batchCode} · {item.cartonCount} thùng{' '}
                  {allowed && !closed && <Link className="btn btn-sm"
                    to={receiptPath + '/kiem-dem?' + new URLSearchParams({ original: row.palletCode, replacement: item.code })}>Kiểm đếm thùng bù</Link>}
                  {closed && ' · Đã đối chiếu'}
                </div>;
              })}
              {note.palletCodes.filter(code => !isFactoryCartonLine(code)).map(code => {
                const canReceive = allowed && outstandingCodes(row).length > 0;
                return canReceive ? <button type="button" className="btn btn-sm" key={code}
                  onClick={() => choosePallet(row.palletCode, code)}>
                  Quét thùng nhận bù
                </button> : <div key={code}>Dòng xuất bù đã đối chiếu</div>;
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
        {allowed && legacyPending.length > 0 && <form className="stack" onSubmit={event => {
          event.preventDefault();
          const cartonCodes = scanned.length ? scanned : cartonCodesOf(cartons);
          if (!selected || !cartonCodes.length) return;
          receive.mutate({ palletCode: pallet.trim(), cartonCodes }, { onSuccess: () => {
            draft.clear(); setRequestId(crypto.randomUUID()); choosePallet('', ''); setReason('');
          } });
        }}>
          <label>Lô hàng cần bù <Select value={original} placeholder="Chọn lô cần bù"
            options={legacyPending.map(row => ({ value: row.palletCode, label: `${row.batchCode || row.sku || 'Lô hàng'} · cần bù ${outstandingCodes(row).length} thùng` }))}
            onChange={event => {
              const code = event.target.value;
              choosePallet(code, legacyPending.find(row => row.palletCode === code)?.missingCartonCodes?.length ? code : '');
            }} /></label>
          {selected && <>
            <label>Dòng hàng xuất bù <Select value={pallet} required
              placeholder="Chọn dòng hàng để quét từng thùng"
              options={[...new Set([
                ...(selected.missingCartonCodes?.length ? [original] : []),
                ...(target?.replacementDispatches?.flatMap(note => note.palletCodes) ?? []),
              ])].map((code, index) => ({ value: code, label: `${selected.batchCode || selected.sku || 'Lô hàng'} · dòng ${index + 1}` }))}
              onChange={event => { setPallet(event.target.value); setCartons(''); }} /></label>
            {pallet.trim() && <FactoryCartonScanner key={pallet.trim()} documentId={id} lineCode={pallet.trim()}
              originalLineCode={original} disabled={receive.isPending} onCode={draft.add} />}
            <ScannedCartonList draft={draft} disabled={receive.isPending} />
            {!scanned.length && <label>Lý do nhận bổ sung <ReasonSelect required value={reason} onChange={setReason} items={reasonItems}
              placeholder="Chọn lý do" /></label>}
            {pallet === original && <details><summary>Tem thùng còn thiếu của dòng gốc</summary><ul>{selected.missingCartonCodes?.map(code => <li key={code}>{code}</li>)}</ul></details>}
            <Button type="submit" variant="primary" loading={receive.isPending}>Ghi sổ phiếu nhập bổ sung</Button>
          </>}
        </form>}
      </section>}
    </Modal>
  </>;
}
