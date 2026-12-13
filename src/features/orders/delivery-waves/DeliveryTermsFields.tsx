import type { DeliveryTerms } from './types';

export const defaultDeliveryTerms: DeliveryTerms = { latestArrivalDate: null, minimumDeliveryCartons: 0,
  maximumDeliveries: 100, bookingRequired: false, customerPickup: false, holdHours: 24, expiryAction: 'AwaitDecision' };

export function DeliveryTermsFields({ value, onChange, template = false }: {
  value: DeliveryTerms; onChange: (value: DeliveryTerms) => void; template?: boolean;
}) {
  const change = (patch: Partial<DeliveryTerms>) => onChange({ ...value, ...patch });
  return <fieldset className="delivery-terms-fields"><legend>Điều kiện giao hàng</legend>
    {!template && <label>Hạn nhận hàng / xử lý phần thiếu<input type="date" value={value.latestArrivalDate ?? ''}
      required={value.expiryAction === 'AutoCancel'} onChange={e => change({ latestArrivalDate: e.target.value || null })} /></label>}
    <label>MOQ mỗi đợt (thùng)<input type="number" min="0" step="1" required value={value.minimumDeliveryCartons}
      onChange={e => change({ minimumDeliveryCartons: Number(e.target.value) })} /></label>
    <label>Số đợt tối đa<input type="number" min="1" max="100" step="1" required value={value.maximumDeliveries}
      onChange={e => change({ maximumDeliveries: Number(e.target.value) })} /></label>
    <label>Thời hạn giữ / phản hồi (giờ)<input type="number" min="1" max="720" step="1" required value={value.holdHours}
      onChange={e => change({ holdHours: Number(e.target.value) })} /></label>
    <label>Xử lý khi hết hạn<select value={value.expiryAction} onChange={e => change({ expiryAction: e.target.value as DeliveryTerms['expiryAction'] })}>
      <option value="AwaitDecision">Nhả giữ hàng, yêu cầu điều phối xử lý</option><option value="AutoCancel">Hủy phần chưa có DO theo thỏa thuận</option></select></label>
    <label className="delivery-check"><input type="checkbox" checked={value.bookingRequired} onChange={e => change({ bookingRequired: e.target.checked })} />Bắt buộc booking / slot nhận</label>
    <label className="delivery-check"><input type="checkbox" checked={value.customerPickup} onChange={e => change({ customerPickup: e.target.checked })} />Retailer tự lấy tại kho (đổi kho cần xác nhận lại)</label>
  </fieldset>;
}
