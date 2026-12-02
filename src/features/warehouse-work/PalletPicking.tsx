import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { PalletScanInput } from './PalletScanInput';
import { PalletContents } from './PalletContents';
import { warehousePalletApi } from './warehousePalletApi';
import { addCartonScan, buildPalletPick, PALLET_OPERATION_LIMIT, type PalletPickMode, type PalletPickPayload, type WarehousePalletDetail } from './warehousePalletModel';
import { usePalletMutation } from './usePalletMutation';

export function PalletPicking({ documentId, version, disabled, onBusyChange }: { documentId: string; version: number; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const client = useQueryClient();
  const [pallet, setPallet] = useState<WarehousePalletDetail>();
  const [snapshotVersion, setSnapshotVersion] = useState(version);
  const [mode, setMode] = useState<PalletPickMode>('Full');
  const [quantity, setQuantity] = useState(1);
  const [retained, setRetained] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const scanning = useRef(false);
  const [confirmation, setConfirmation] = useState<PalletPickPayload | null>(null);
  const [notice, setNotice] = useState('');
  function reset() { setPallet(undefined); setRetained([]); setConfirmation(null); }
  const mutation = usePalletMutation<PalletPickPayload>(`picking:${documentId}`, (payload, id) => warehousePalletApi.pick(documentId, payload, id), () => {
    reset(); setNotice('Đã ghi nhận thùng soạn từ pallet. Quét pallet tiếp theo hoặc tiếp tục quét từng thùng.');
    void Promise.all(['warehouse-documents', 'warehouse-pallets', 'qr-inventory', 'inventory', 'batches', 'qr-labels'].map(key => client.invalidateQueries({ queryKey: [key] })));
  }, () => { reset(); setNotice('Yêu cầu chưa được chấp nhận. Quét lại pallet và toàn bộ thùng giữ lại trước khi xác nhận.'); void client.invalidateQueries({ queryKey: ['warehouse-documents'] }); });
  useEffect(() => { onBusyChange(mutation.locked); return () => onBusyChange(false); }, [mutation.locked, onBusyChange]);
  useEffect(() => {
    if (pallet && snapshotVersion !== version && !mutation.locked) {
      reset(); setNotice('Phiếu đã thay đổi. Quét lại pallet và các thùng giữ lại.');
    }
  }, [version, snapshotVersion, pallet, mutation.locked]);
  const locked = disabled || loading || mutation.locked;
  async function scanPallet(code: string) {
    if (scanning.current || locked) return;
    scanning.current = true; setLoading(true); reset(); mutation.setError(''); setNotice('');
    try {
      const detail = await warehousePalletApi.pickingPreview(documentId, code);
      setPallet(detail); setSnapshotVersion(version); setMode('Full'); setQuantity(detail.cartons.length);
    } catch (e) { mutation.setError(errorMessage(e)); }
    finally { scanning.current = false; setLoading(false); }
  }
  function preview() {
    if (!pallet || locked) return;
    try { setConfirmation(buildPalletPick(pallet, mode, quantity, retained, snapshotVersion)); }
    catch (e) { mutation.setError(e instanceof Error ? e.message : String(e)); }
  }
  return <section className="warehouse-pallet-panel" aria-label="Soạn hàng theo pallet">
    <h3>Soạn hàng theo pallet</h3>
    <p>Quét pallet thực tế. Lấy nguyên pallet hoặc quét từng thùng giữ lại để soạn phần còn lại. Hệ thống kiểm tra lô và số lượng trên phiếu khi xác nhận.</p>
    <PalletScanInput label="Pallet cần lấy" disabled={locked} onScan={scanPallet} />
    {loading && <p role="status">Đang đối chiếu pallet…</p>}
    {mutation.error && <p role="alert">{mutation.error}</p>}
    {notice && <p role="status">{notice}</p>}
    {pallet && <>
      <PalletContents pallet={pallet} retained={retained} />
      {pallet.cartons.length > PALLET_OPERATION_LIMIT && <p role="alert">Chỉ soạn pallet tối đa 1000 thùng. Tách thành pallet nhỏ hơn trước khi soạn.</p>}
      <label className="lbl">Cách lấy<select className="inp" disabled={locked} value={mode} onChange={e => { const next = e.target.value as PalletPickMode; setMode(next); setRetained([]); setQuantity(next === 'Full' ? pallet.cartons.length : 1); mutation.setError(''); }}>
        <option value="Full">Lấy nguyên pallet</option><option value="Negative">Lấy một phần · quét thùng giữ lại</option>
      </select></label>
      {mode === 'Negative' && <>
        <label className="lbl">Số thùng cần lấy<input type="number" className="inp" min={1} max={pallet.cartons.length - 1} step={1} value={quantity} disabled={locked} onChange={e => setQuantity(Number(e.target.value))} /></label>
        <PalletScanInput label="Quét từng thùng giữ lại trên pallet" target="thùng" disabled={locked} onScan={async code => {
          try { setRetained(addCartonScan(retained, code, pallet)); mutation.setError(''); }
          catch (e) { mutation.setError(e instanceof Error ? e.message : String(e)); }
        }} />
        <p role="status">Đã quét giữ lại: {retained.length} / {Math.max(0, pallet.cartons.length - quantity)} thùng. Sẽ lấy: {pallet.cartons.length - retained.length} thùng.</p>
        <ul className="warehouse-pallet-codes">{retained.map(code => <li key={code}>{code} <button type="button" className="btn" disabled={locked} aria-label={`Bỏ thùng giữ lại ${code}`} onClick={() => setRetained(current => current.filter(c => c !== code))}>Bỏ quét</button></li>)}</ul>
      </>}
      <button type="button" className="btn btn-primary" disabled={locked || !pallet.cartons.length || pallet.cartons.length > PALLET_OPERATION_LIMIT} onClick={preview}>Kiểm tra &amp; xác nhận lấy {quantity} thùng</button>
    </>}
    {mutation.retry && <div role="status"><p>Chưa xác định được kết quả. Thử lại cùng yêu cầu để tránh soạn trùng.</p><button type="button" className="btn btn-primary" disabled={mutation.busy} onClick={() => void mutation.submit(mutation.retry!)}>Thử lại yêu cầu lấy pallet</button></div>}
    <ConfirmDialog open={!!confirmation} title="Xác nhận soạn pallet" message={confirmation && <><p>Pallet <b>{confirmation.palletCode}</b>: lấy <b>{confirmation.quantity}</b> thùng, giữ lại <b>{confirmation.excludedCartonCodes.length}</b> thùng.</p><p>{confirmation.excludedCartonCodes.length ? `Giữ lại: ${confirmation.excludedCartonCodes.join(', ')}` : 'Lấy toàn bộ thùng trên pallet.'}</p></>} confirmLabel="Xác nhận lấy thùng" onClose={() => { if (!mutation.busy) setConfirmation(null); }} onConfirm={async () => { if (confirmation) { const payload = confirmation; setConfirmation(null); await mutation.submit(payload); } }} />
  </section>;
}
