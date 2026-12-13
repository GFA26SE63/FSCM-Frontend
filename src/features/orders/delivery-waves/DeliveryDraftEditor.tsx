import { useState } from 'react';
import { Button, Callout, Drawer } from '@/shared/ui';
import type { DeliveryPlan, DeliveryWaveEdit } from './types';
import { useDeliveryDialogFocus } from './useDeliveryDialogFocus';

function localInput(value?: string | null) {
  return value ? new Date(new Date(value).getTime() + 7 * 3600000).toISOString().slice(0, 16) : '';
}
function offsetInput(value: string) { return value ? `${value}:00+07:00` : null; }

export function DeliveryDraftEditor({ wave, plan, onSave, onClose }: {
  wave: DeliveryWaveEdit; plan: DeliveryPlan; onSave: (wave: DeliveryWaveEdit) => void; onClose: () => void;
}) {
  const [value, setValue] = useState(() => structuredClone(wave));
  const [error, setError] = useState('');
  const content = useDeliveryDialogFocus('Chỉnh đợt giao');
  const products = plan.demandLines ?? [...new Map(plan.waves.flatMap(w => w.lines).map(l => [l.productId,
    { productId: l.productId, sku: l.sku, productName: l.sku }])).values()];
  const booking = value.booking ?? { status: plan.terms?.bookingRequired ? 'Pending' : 'NotRequired' };
  const changeBooking = (patch: Partial<typeof booking>) => setValue({ ...value, booking: { ...booking, ...patch } });
  return <Drawer open title="Chỉnh đợt giao" subtitle="Bản nháp; chỉ lưu vào hệ thống khi Lưu phương án" onClose={onClose} width={760}>
    <div ref={content}><form className="delivery-draft-editor" onSubmit={e => {
      e.preventDefault();
      const lines = value.lines.filter(l => l.quantity > 0);
      if (!value.warehouseId || !value.deliveryDate || !lines.length) { setError('Chọn kho, ngày và ít nhất một SKU có số thùng dương.'); return; }
      onSave({ ...value, lines });
    }}>
      {error && <Callout tone="danger">{error}</Callout>}
      <label>Kho xuất<select autoFocus required value={value.warehouseId ?? ''} onChange={e => setValue({ ...value, warehouseId: e.target.value || null })}>
        <option value="">Chọn kho</option>{plan.warehouses?.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
      </select></label>
      <label>Ngày giao dự kiến<input required type="date" value={value.deliveryDate ?? ''}
        onChange={e => setValue({ ...value, deliveryDate: e.target.value || null })} /></label>
      <fieldset><legend>Số thùng từng SKU (0 để bỏ khỏi đợt)</legend>{products.map(product => <label key={product.productId}>
        {product.sku} · {product.productName}<input type="number" min="0" step="1" required
          value={value.lines.find(l => l.productId === product.productId)?.quantity ?? 0} onChange={e => {
            const line = value.lines.find(l => l.productId === product.productId) ?? {
              productId: product.productId, sku: product.sku, quantity: 0, sourceKind: 'Unscheduled' as const, sourceKey: null };
            setValue({ ...value, lines: [...value.lines.filter(l => l.productId !== product.productId), { ...line, quantity: Number(e.target.value) }] });
          }} /></label>)}</fieldset>
      <fieldset><legend>Booking / slot nhận hàng</legend>
        <p className="muted">Ghi nhận lịch hẹn đã đăng ký với bên nhận. Hệ thống không tự đặt slot với DC.</p>
        <label>Trạng thái<select value={booking.status} onChange={e => changeBooking({ status: e.target.value as typeof booking.status })}>
          <option value="NotRequired">Không yêu cầu</option><option value="Pending">Chờ đăng ký / xác nhận</option><option value="Confirmed">Đã xác nhận</option></select></label>
        {booking.status === 'Confirmed' && <>
          <label>Mã booking<input required maxLength={100} value={booking.reference ?? ''} onChange={e => changeBooking({ reference: e.target.value })} /></label>
          <label>Bắt đầu slot (giờ Việt Nam)<input required type="datetime-local" value={localInput(booking.slotStart)} onChange={e => changeBooking({ slotStart: offsetInput(e.target.value) })} /></label>
          <label>Kết thúc slot (giờ Việt Nam)<input required type="datetime-local" value={localInput(booking.slotEnd)} onChange={e => changeBooking({ slotEnd: offsetInput(e.target.value) })} /></label>
        </>}
      </fieldset>
      <Callout tone="info">Hệ thống kiểm tra lại nguồn khi lưu phương án: tồn kho theo FEFO/MLOR, lịch sản xuất và lượng đã giữ cho các SO khác.</Callout>
      <div className="row-wrap"><Button type="submit" variant="primary">Áp dụng vào bản nháp</Button><Button type="button" onClick={onClose}>Bỏ thay đổi đợt</Button></div>
    </form></div>
  </Drawer>;
}
