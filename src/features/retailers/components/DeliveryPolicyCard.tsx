import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http, put } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import { errorMessage } from '@/shared/api/errors';
import { Button, Callout, Card, QueryState } from '@/shared/ui';
import { DeliveryTermsFields } from '@/features/orders/delivery-waves/DeliveryTermsFields';
import type { DeliveryRetailerPolicy } from '@/features/orders/delivery-waves/types';
import '@/features/orders/delivery-waves/deliveryPlan.css';

export function DeliveryPolicyCard({ retailerId }: { retailerId: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [draft, setDraft] = useState<DeliveryRetailerPolicy | null>(null);
  const key = ['retailer-delivery-policy', retailerId];
  const query = useQuery({ queryKey: key, queryFn: () => http.get<DeliveryRetailerPolicy>(`/retailers/${retailerId}/delivery-policy`).then(r => r.data),
    enabled: user?.role === 'Admin' || user?.role === 'Operator' });
  const save = useMutation({ mutationFn: (value: DeliveryRetailerPolicy) => put<DeliveryRetailerPolicy>(`/retailers/${retailerId}/delivery-policy`, {
    expectedVersion: value.version, terms: value.terms, maximumBackorderDays: value.maximumBackorderDays, agreementReference: value.agreementReference }),
    onSuccess: value => { client.setQueryData(key, value); setDraft(null); } });
  if (user?.role !== 'Admin' && user?.role !== 'Operator') return null;
  return <Card title="Điều kiện giao mặc định"><QueryState query={query}>{value => <div className="delivery-plan">
    <p>Chỉ áp dụng cho SO mới. Điều chỉnh trên từng SO vẫn cần duyệt theo mức ảnh hưởng tới khách hàng.</p>
    {save.error && <Callout tone="danger">{errorMessage(save.error)}</Callout>}
    {draft ? <form onSubmit={e => { e.preventDefault(); save.mutate(draft); }}>
      <DeliveryTermsFields template value={draft.terms} onChange={terms => setDraft({ ...draft, terms })} />
      <label>Số ngày tối đa chờ / nhận phần thiếu<input type="number" min="1" max="365" step="1" required={draft.terms.expiryAction === 'AutoCancel'}
        value={draft.maximumBackorderDays ?? ''} onChange={e => setDraft({ ...draft, maximumBackorderDays: e.target.value ? Number(e.target.value) : null })} /></label>
      <label>Tham chiếu thỏa thuận khách hàng<textarea maxLength={1000} required={draft.terms.expiryAction === 'AutoCancel'} value={draft.agreementReference ?? ''}
        onChange={e => setDraft({ ...draft, agreementReference: e.target.value })} /></label>
      <div className="row-wrap"><Button type="submit" disabled={save.isPending}>Lưu mặc định</Button><Button type="button" disabled={save.isPending} onClick={() => setDraft(null)}>Hủy</Button></div>
    </form> : <>
      <p>MOQ {value.terms.minimumDeliveryCartons} thùng/đợt · Tối đa {value.terms.maximumDeliveries} đợt · Giữ / phản hồi {value.terms.holdHours} giờ.</p>
      <p>Hạn xử lý: {value.maximumBackorderDays ? `${value.maximumBackorderDays} ngày từ khi nhận SO` : 'Đặt riêng trên SO'} · {value.terms.bookingRequired ? 'Bắt buộc booking' : 'Không bắt buộc booking'}.</p>
      <p>{value.terms.expiryAction === 'AutoCancel' ? 'Tự hủy phần chưa có DO khi quá hạn theo thỏa thuận.' : 'Nhả nguồn, yêu cầu điều phối xử lý khi quá hạn.'} {value.agreementReference}</p>
      {user?.role === 'Admin' && <Button onClick={() => setDraft(structuredClone(value))}>Sửa điều kiện mặc định</Button>}
    </>}
  </div>}</QueryState></Card>;
}
