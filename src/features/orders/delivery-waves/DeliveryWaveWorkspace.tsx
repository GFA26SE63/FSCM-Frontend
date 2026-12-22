import { useState } from 'react';
import { Button, Callout, ConfirmDialog } from '@/shared/ui';
import { formatDate } from '@/shared/lib';
import { deliveryPlanApi } from './api';
import { DeliveryWaveTable } from './DeliveryWaveTable';
import { DeliveryWaveDetails, type DeliveryOperation } from './DeliveryWaveDetails';
import { DeliveryDraftEditor } from './DeliveryDraftEditor';
import { defaultDeliveryTerms, DeliveryTermsFields } from './DeliveryTermsFields';
import { editableDeliveryWaves, mergeDraftDeliveries, splitDraftDelivery, unassignedDeliveryLines } from './planEditing';
import type { DeliveryCancellation, DeliveryPlan, DeliveryTerms, DeliveryWaveEdit } from './types';

interface Draft { base: DeliveryPlan; waves: DeliveryWaveEdit[]; note: string; terms: DeliveryTerms; dirty?: boolean;
  cancellations: DeliveryCancellation[]; disposition: string; reason: string }

export function DeliveryWaveWorkspace({ plan, orderId, staff, busy, perform, onWithdrawn }: {
  plan: DeliveryPlan; orderId: string; staff: boolean; busy: boolean; perform: DeliveryOperation;
  onWithdrawn: (code: string | null) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [discard, setDiscard] = useState(false);
  const [editor, setEditor] = useState<number | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [error, setError] = useState('');
  const selected = plan.waves.find(w => w.id === details);
  const editable = staff && plan.planId && !['Completed', 'Withdrawn', 'Cancelled'].includes(plan.status);
  if (!draft || !editable) return <>
    {editable && <Button disabled={busy} onClick={() => {
      setDraft({ base: structuredClone(plan), waves: editableDeliveryWaves(plan), note: plan.note ?? '',
        terms: plan.terms ?? defaultDeliveryTerms, cancellations: (plan.demandLines ?? []).filter(l => l.proposedCancelledQuantity > 0)
          .map(l => ({ productId: l.productId, quantity: l.proposedCancelledQuantity })),
        disposition: plan.shortageDisposition ?? 'Backorder', reason: plan.shortageReason ?? '' }); setError('');
    }}>Điều chỉnh lịch</Button>}
    <DeliveryWaveTable plan={{ ...plan, waves: plan.waves.filter(w => w.status !== 'Cancelled') }} onDetails={w => setDetails(w.id)} />
    {plan.waves.some(w => w.status === 'Cancelled') && <details><summary>Lịch sử đợt đã hủy ({plan.waves.filter(w => w.status === 'Cancelled').length})</summary>
      <DeliveryWaveTable plan={{ ...plan, waves: plan.waves.filter(w => w.status === 'Cancelled') }} onDetails={w => setDetails(w.id)} /></details>}
    {selected && <DeliveryWaveDetails plan={plan} wave={selected} orderId={orderId} staff={staff} busy={busy}
      perform={perform} onWithdrawn={onWithdrawn} onClose={() => setDetails(null)} />}
  </>;
  const pool = unassignedDeliveryLines(draft.base, draft.waves, draft.cancellations);
  const update = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch, dirty: true });
  const editorWave = editor === null ? null : draft.waves[editor] ?? { warehouseId: null, deliveryDate: null, lines: [],
    booking: { status: draft.terms.bookingRequired ? 'Pending' as const : 'NotRequired' as const } };
  return <div className="delivery-draft-workspace">
    <Callout tone="info">Bản nháp phiên bản {draft.base.version}. Bỏ đợt sẽ trả số lượng về phần chưa có lịch. Đợt đã có DO được khóa.
      Đổi kho cần duyệt nội bộ; thay ngày, số lượng, số đợt, slot hoặc điều kiện khách hàng cần retailer xác nhận lại.</Callout>
    {plan.version !== draft.base.version && <Callout tone="warn">Phương án trên hệ thống đã thay đổi. Hủy bản nháp rồi mở lại để lấy dữ liệu mới.</Callout>}
    {error && <Callout tone="danger">{error}</Callout>}
    <form onSubmit={e => { e.preventDefault(); perform(async () => {
      const saved = await deliveryPlanApi.update(orderId, draft.base.version, draft.waves, draft.note, {
        terms: draft.terms, proposedCancellations: draft.cancellations, shortageDisposition: draft.disposition, shortageReason: draft.reason });
      setDraft(null); return saved;
    }); }}>
      <div className="tbl-wrap" role="region" aria-label="Bảng đợt bản nháp" tabIndex={0}><table className="tbl">
        <thead><tr><th>Đợt</th><th>Ngày giao</th><th>Kho</th><th>Số thùng</th><th>Booking</th><th>Thao tác</th></tr></thead>
        <tbody>{draft.waves.map((wave, i) => <tr key={wave.id ?? `new-${i}`}><td>{i + 1}</td><td>{wave.deliveryDate ? formatDate(wave.deliveryDate) : 'Chưa chọn'}</td>
          <td>{draft.base.warehouses?.find(w => w.id === wave.warehouseId)?.code ?? 'Chưa chọn'}</td><td>{wave.lines.reduce((n, l) => n + l.quantity, 0)}</td>
          <td>{wave.booking?.status === 'Confirmed' ? wave.booking.reference : 'Chưa xác nhận'}</td><td><div className="row-wrap">
            <Button type="button" onClick={() => setEditor(i)} aria-label={`Chỉnh đợt nháp ${i + 1}`}>Chỉnh</Button>
            <Button type="button" disabled={wave.lines.every(l => l.quantity <= 1) && wave.lines.length < 2}
              onClick={() => update({ waves: draft.waves.flatMap((w, j) => j === i ? splitDraftDelivery(w) : [w]) })}>Tách</Button>
            <Button type="button" disabled={i === 0} onClick={() => { try {
              const merged = mergeDraftDeliveries(draft.waves[i - 1], wave);
              update({ waves: draft.waves.flatMap((w, j) => j === i - 1 ? [merged] : j === i ? [] : [w]) }); setError('');
            } catch (e) { setError((e as Error).message); } }}>Gộp vào đợt trước</Button>
            <Button type="button" onClick={() => update({ waves: draft.waves.filter((_, j) => j !== i) })}>Bỏ đợt</Button>
          </div></td></tr>)}</tbody></table></div>
      {draft.base.status !== 'Queued' && <Button type="button" onClick={() => setEditor(draft.waves.length)}>Thêm đợt giao</Button>}
      <section aria-label="Phần chưa có lịch"><strong>Phần chưa có lịch</strong>
        {pool.length ? pool.map(l => <p key={l.productId} className={l.quantity < 0 ? 'text-danger' : undefined}>{l.sku}: {l.quantity} thùng {l.quantity < 0 ? '(vượt nhu cầu; cần giảm)' : ''}</p>) : <p>Đã bố trí hết nhu cầu còn lại.</p>}
        <p className="muted">Khi còn phần thiếu, cần hạn xử lý trước khi duyệt hoặc đề xuất hủy để retailer xác nhận.</p>
      </section>
      <DeliveryTermsFields value={draft.terms} onChange={terms => update({ terms })} />
      <fieldset><legend>Xử lý phần thiếu</legend>
        <label>Hướng xử lý<select value={draft.disposition} onChange={e => update({ disposition: e.target.value })}>
          <option value="Backorder">Chờ nguồn đến hạn xử lý</option><option value="RequestExtension">Đề xuất gia hạn (retailer phải xác nhận)</option><option value="CancelRemainder">Đề xuất hủy một phần</option></select></label>
        {draft.base.status !== 'Queued' && <details open={draft.cancellations.length > 0}><summary>Đề xuất hủy số thùng (chưa hủy ngay)</summary>
          {draft.base.demandLines?.filter(l => l.planningQuantity + l.proposedCancelledQuantity > 0).map(l => <label key={l.productId}>{l.sku}
            <input type="number" min="0" max={l.planningQuantity + l.proposedCancelledQuantity} step="1" required
              value={draft.cancellations.find(c => c.productId === l.productId)?.quantity ?? 0} onChange={e => update({ cancellations: [
                ...draft.cancellations.filter(c => c.productId !== l.productId), ...(Number(e.target.value) > 0 ? [{ productId: l.productId, quantity: Number(e.target.value) }] : [])] })} /></label>)}
        </details>}
        <label>Lý do / thỏa thuận xử lý phần thiếu<textarea maxLength={1000} required={draft.cancellations.length > 0 || draft.disposition === 'RequestExtension'} value={draft.reason} onChange={e => update({ reason: e.target.value })} /></label>
      </fieldset>
      <label>Lý do điều chỉnh<textarea maxLength={1000} value={draft.note} onChange={e => update({ note: e.target.value })} /></label>
      <div className="row-wrap"><Button type="submit" variant="primary" disabled={busy || pool.some(l => l.quantity < 0) || draft.base.version !== plan.version}>Lưu phương án và giữ nguồn</Button>
        <Button type="button" disabled={busy} onClick={() => draft.dirty ? setDiscard(true) : setDraft(null)}>Hủy chỉnh sửa</Button></div>
    </form>
    {discard && <ConfirmDialog open danger title="Bỏ bản nháp lịch giao?"
      message="Tất cả thay đổi chưa lưu trong phương án giao hàng này sẽ mất." confirmLabel="Bỏ bản nháp"
      onClose={() => setDiscard(false)} onConfirm={() => { setDiscard(false); setDraft(null); }} />}
    {editorWave && editor !== null && <DeliveryDraftEditor key={editor} wave={editorWave} plan={{ ...draft.base, terms: draft.terms }} onClose={() => setEditor(null)}
      onSave={wave => { update({ waves: editor === draft.waves.length ? [...draft.waves, wave] : draft.waves.map((w, i) => i === editor ? wave : w) }); setEditor(null); }} />}
  </div>;
}
