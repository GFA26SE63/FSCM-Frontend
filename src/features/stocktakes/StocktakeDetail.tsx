import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError, errorMessage } from '@/shared/api/errors';
import { Button, Checkbox, Fields, FormField, Input, Modal, TextArea } from '@/shared/ui';
import { CartonCamera } from '@/features/warehouse-work/CartonCamera';
import { stocktakesApi } from './api';
import { stocktakeAccess } from './access';
import { countEdits, countsPayload, qrQuantity, scanLabel, stocktakeStatusLabels, toggleLabel } from './model';
import type { CountEdit, CountEdits, Stocktake, StocktakeAction } from './types';

const date = (value: string | null) => value ? new Date(value).toLocaleString('vi-VN') : '—';
type Confirmation = StocktakeAction | 'close';
const confirmations: Record<Confirmation, { title: string; message: string; confirm: string }> = {
  submit: { title: 'Gửi duyệt kiểm kê', message: 'Lưu toàn bộ kết quả kiểm đếm rồi gửi duyệt. Tồn kho chỉ được điều chỉnh khi phiếu được phê duyệt.', confirm: 'Xác nhận gửi duyệt' },
  refresh: { title: 'Kiểm đếm lại', message: 'Thao tác này xóa toàn bộ kết quả và lý do đã đếm, rút phiếu đang chờ duyệt và chụp tồn kho mới. Bạn cần kiểm đếm lại tất cả các lô.', confirm: 'Xác nhận kiểm đếm lại' },
  cancel: { title: 'Hủy phiếu kiểm kê', message: 'Hủy phiếu này và kết thúc kiểm kê. Thao tác không điều chỉnh tồn kho.', confirm: 'Xác nhận hủy phiếu' },
  approve: { title: 'Phê duyệt kiểm kê', message: 'Phê duyệt sẽ điều chỉnh tồn kho và ghi lịch sử theo kết quả đã gửi. Hệ thống kiểm tra lại tồn kho, hàng giữ và hàng khóa trước khi điều chỉnh.', confirm: 'Xác nhận phê duyệt' },
  reject: { title: 'Từ chối kiểm kê', message: 'Nhập lý do để thủ kho làm mới phiếu và kiểm đếm lại.', confirm: 'Xác nhận từ chối' },
  close: { title: 'Đóng phiếu chưa lưu', message: 'Các thay đổi kiểm đếm chưa lưu sẽ bị bỏ. Đóng phiếu?', confirm: 'Bỏ thay đổi và đóng' },
};

export function StocktakeDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { user } = useAuth();
  const [document, setDocument] = useState<Stocktake | null>(null);
  const [edits, setEdits] = useState<CountEdits>({});
  const editsRef = useRef(edits);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reloadRequired, setReloadRequired] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [scan, setScan] = useState('');
  const mounted = useRef(true);
  const access = stocktakeAccess(user, document?.status);
  const stale = document?.lines.some(line => line.stale) ?? false;
  const blocked = busy || loading || reloadRequired;
  const editable = access.save && !blocked && !stale;
  const adopt = useCallback((result: Stocktake) => {
    setDocument(result); const next = countEdits(result.lines); editsRef.current = next; setEdits(next); setDirty(false); setScan('');
  }, []);
  const load = useCallback(async () => {
    if (!stocktakeAccess(user).get || inFlight.current) return;
    inFlight.current = true; setLoading(true); setError('');
    try { const result = await stocktakesApi.get(id); if (mounted.current) { adopt(result); setReloadRequired(false); } }
    catch (error) { if (mounted.current) setError(errorMessage(error)); }
    finally { inFlight.current = false; if (mounted.current) setLoading(false); }
  }, [id, user, adopt]);
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);

  function update(lineId: string, edit: CountEdit) {
    const next = { ...editsRef.current, [lineId]: edit }; editsRef.current = next; setEdits(next); setDirty(true); setError(''); setMessage('');
  }
  async function recordScan(code: string) {
    if (!editable || !document) return;
    try {
      const next = scanLabel(document.lines, editsRef.current, code);
      editsRef.current = next; setEdits(next); setDirty(true); setScan(''); setError(''); setMessage('Đã ghi nhận QR thùng.');
    } catch (error) { setError(errorMessage(error)); }
  }
  function close() { if (busy) return; if (dirty) setConfirmation('close'); else onClose(); }
  function ask(action: Confirmation) { setReviewNote(''); setError(''); setConfirmation(action); }
  async function execute(action: StocktakeAction | 'save') {
    if (!document || inFlight.current || reloadRequired || !access[action]) return;
    if ((action === 'save' || action === 'submit' || action === 'approve') && stale) return;
    if (action === 'reject' && !reviewNote.trim()) return;
    inFlight.current = true; setBusy(true); setError(''); setMessage('');
    try {
      let current = document;
      if (action === 'submit') countsPayload(document.lines, editsRef.current, true);
      if (action === 'save' || (action === 'submit' && dirty && access.save)) {
        const lines = countsPayload(document.lines, editsRef.current, action === 'submit');
        current = await stocktakesApi.save(document.id, document.version, lines);
        if (mounted.current) adopt(current);
        onChanged();
      }
      if (action !== 'save') {
        current = await stocktakesApi.action(current.id, action, current.version, reviewNote.trim() || null);
        if (mounted.current) adopt(current);
        onChanged();
      }
      if (mounted.current) { setConfirmation(null); setMessage(action === 'save' ? 'Đã lưu kết quả kiểm đếm.' : 'Đã cập nhật phiếu kiểm kê.'); }
    } catch (error) {
      if (!mounted.current) return;
      setConfirmation(null); setError(errorMessage(error));
      if (error instanceof ApiError && (error.status === 409 || error.status === 0 || error.status >= 500)) setReloadRequired(true);
    } finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  }

  return <>
    <Modal open title={document ? `Phiếu kiểm kê ${document.code}` : 'Phiếu kiểm kê'} width={1150} onClose={close}
      footer={<div className="stocktake-actions">
        <Button disabled={busy} onClick={close} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>
        {access.refresh && <Button disabled={blocked} onClick={() => ask('refresh')}>Làm mới và kiểm đếm lại</Button>}
        {access.cancel && <Button variant="danger" disabled={blocked} onClick={() => ask('cancel')}>Hủy phiếu</Button>}
        {access.save && <Button disabled={!editable} loading={busy} onClick={() => void execute('save')}>Lưu kiểm đếm</Button>}
        {access.submit && <Button variant="primary" disabled={blocked || stale || (dirty && !access.save)} onClick={() => ask('submit')}>Gửi duyệt</Button>}
        {access.reject && <Button variant="danger" disabled={blocked} onClick={() => ask('reject')}>Từ chối</Button>}
        {access.approve && <Button variant="primary" disabled={blocked || stale} onClick={() => ask('approve')}>Phê duyệt</Button>}
      </div>}>
      <div className="stocktake-form">
        {loading && <p role="status">Đang tải phiếu kiểm kê…</p>}
        {error && <p role="alert" className="stocktake-error">{error}</p>}
        {message && <p role="status">{message}</p>}
        {(reloadRequired || (!document && !loading)) && <div className="stocktake-warning">
          <p>Cần tải lại phiếu để xác định trạng thái mới nhất trước khi thao tác. Tải lại sẽ bỏ kết quả chưa lưu.</p>
          <Button disabled={loading} onClick={() => void load()}>Tải lại phiếu</Button>
        </div>}
        {document && <>
          <Fields cols={3} items={[
            { label: 'Trạng thái', value: stocktakeStatusLabels[document.status] }, { label: 'Kho', value: document.warehouseName },
            { label: 'Chụp tồn lúc', value: date(document.snapshotAt) },
          ]} />
          <details className="stocktake-metadata"><summary>Thông tin phiếu & xét duyệt</summary><Fields cols={3} items={[
            { label: 'Người tạo', value: document.createdByName }, { label: 'Ngày tạo', value: date(document.createdAt) },
            { label: 'Gửi duyệt lúc', value: date(document.submittedAt) }, { label: 'Người duyệt', value: document.reviewedByName },
            { label: 'Duyệt lúc', value: date(document.reviewedAt) }, { label: 'Ghi chú', value: document.note },
          ]} /></details>
          {document.reviewNote && <p className="stocktake-warning">Ý kiến xét duyệt: {document.reviewNote}</p>}
          <p className="stocktake-warning">Đếm tồn vật lý, bao gồm hàng đã giữ và đang khóa. Nếu tồn kho hoặc QR thay đổi sau thời điểm chụp tồn, hãy làm mới phiếu và kiểm đếm lại. Chỉ phê duyệt mới điều chỉnh tồn kho.</p>
          {dirty && <p className="stocktake-warning">Có kết quả chưa lưu.</p>}
          {stale && <p role="alert" className="stocktake-warning">Tồn kho đã thay đổi sau thời điểm chụp tồn. Cần làm mới và kiểm đếm lại.</p>}
          {document.status === 'Rejected' && <p className="stocktake-warning">Phiếu bị từ chối. Làm mới và kiểm đếm lại để gửi duyệt lần nữa.</p>}
          {access.save && document.lines.some(line => line.qrTracked) && <section className="stocktake-scanner" aria-label="Đếm QR thùng">
            <div className="row">
              <FormField label="Mã QR thùng"><Input aria-label="Mã QR thùng" value={scan} disabled={!editable} onChange={event => setScan(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void recordScan(scan); } }} placeholder="Quét hoặc nhập mã QR hiện có" /></FormField>
              <Button disabled={!editable || !scan.trim()} onClick={() => void recordScan(scan)}>Ghi nhận QR</Button>
            </div>
            {editable && <CartonCamera disabled={!editable} onScan={recordScan} target="thùng" />}
          </section>}
          <p className="muted">Đơn vị: thùng. Bỏ trống = chưa kiểm đếm; nhập 0 = đã đếm và không có hàng. Mỗi lô chênh lệch cần có lý do.</p>
          {document.lines.map(line => {
            const edit = edits[line.id];
            const actual = line.qrTracked ? (edit.quantity === '' && !edit.labelIds.length ? null : qrQuantity(line, edit.labelIds)) : edit.quantity === '' ? null : Number(edit.quantity);
            const difference = actual === null || !Number.isFinite(actual) ? null : actual - line.systemQuantity;
            return <section className="stocktake-line" key={line.id} aria-label={`Lô ${line.batchCode}`}>
              <h3>{line.batchCode} · {line.sku} · {line.productName}</h3>
              <div className="stocktake-line-metrics">
                <span>HSD: {line.expirationDate ? new Date(line.expirationDate).toLocaleDateString('vi-VN') : '—'}</span>
                <span>Tồn hệ thống: <b>{line.systemQuantity}</b></span><span>Đã giữ: {line.reservedQuantity}</span><span>Đang khóa: {line.lockedQuantity}</span>
                <span>Chênh lệch: <b className={difference ? 'stocktake-difference' : ''}>{difference === null ? 'Chưa kiểm đếm' : difference > 0 ? `+${difference}` : difference}</b></span>
              </div>
              {line.qrTracked ? <>
                <p>Thực đếm: <b>{actual === null ? 'Chưa kiểm đếm' : `${actual} thùng`}</b> · {edit.labelIds.length} mã QR đã đếm</p>
                {access.save && <Checkbox disabled={!editable} label={`Xác nhận kiểm đếm ${line.batchCode} (kể cả 0 thùng)`}
                  checked={actual !== null} onChange={checked => update(line.id, { ...edit, quantity: checked ? String(qrQuantity(line, edit.labelIds)) : '', labelIds: checked ? edit.labelIds : [] })} />}
                <div className="stocktake-labels">
                  {line.labels.map(label => <div key={label.id}>
                    <Checkbox checked={edit.labelIds.includes(label.id)} disabled={!editable} onChange={checked => update(line.id, toggleLabel(line, editsRef.current[line.id], label.id, checked))}
                      label={`${label.qrCode} · ${label.quantity} thùng${label.status === 'Picked' ? ' · Đã soạn, cần giữ nguyên' : label.recoverable ? ' · Có thể khôi phục thùng thiếu' : ''}`} />
                  </div>)}
                  {!line.labels.length && <p>Không có mã QR thuộc lô này. Chỉ xác nhận 0 khi đã kiểm đếm thực tế.</p>}
                </div>
              </> : <FormField label={`Thực đếm ${line.batchCode}`}><Input type="number" min={0} max={999999999} step={1} inputMode="numeric" disabled={!editable}
                value={edit.quantity} placeholder="Chưa kiểm đếm" onChange={event => update(line.id, { ...edit, quantity: event.target.value })} /></FormField>}
              {actual !== null && actual < line.reservedQuantity + line.lockedQuantity && <p className="stocktake-warning">Thực đếm thấp hơn tổng hàng đã giữ và đang khóa. Cần xử lý phân bổ/khóa rồi làm mới và kiểm đếm lại trước khi duyệt.</p>}
              <FormField label={`Lý do chênh lệch ${line.batchCode}`} required={difference !== null && difference !== 0}>
                <TextArea value={edit.reason} rows={2} maxLength={1000} disabled={!editable} placeholder="Giải thích khi thừa hoặc thiếu hàng"
                  onChange={event => update(line.id, { ...edit, reason: event.target.value })} />
              </FormField>
            </section>;
          })}
        </>}
      </div>
    </Modal>
    {confirmation && <Modal open title={confirmations[confirmation].title} width={520} onClose={() => { if (!busy) setConfirmation(null); }} footer={<>
      <Button disabled={busy} onClick={() => setConfirmation(null)}>Quay lại</Button>
      <Button variant={confirmation === 'cancel' || confirmation === 'reject' ? 'danger-solid' : 'primary'} loading={busy}
        disabled={confirmation === 'reject' && !reviewNote.trim()}
        onClick={() => { if (confirmation === 'close') onClose(); else void execute(confirmation); }}>{confirmations[confirmation].confirm}</Button>
    </>}>
      <p>{confirmations[confirmation].message}</p>
      {confirmation === 'reject' && <FormField label="Lý do từ chối" required><TextArea aria-label="Lý do từ chối" value={reviewNote} maxLength={1000} rows={3} disabled={busy} onChange={event => setReviewNote(event.target.value)} /></FormField>}
    </Modal>}
  </>;
}
