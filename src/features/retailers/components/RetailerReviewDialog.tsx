import { useCreditTermOptions } from '../useCreditTermOptions';
import { useRetailerModelTypes } from '@/shared/hooks/useRetailerModelTypes';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { post } from '@/shared/api/http';
import { ImagePreview } from '@/shared/ui/ImagePreview';
import { retailerApi } from '../api';
import { Callout, ConfirmDialog, FormDialog } from '@/shared/ui';

type Retailer = { id: string; code: string; name: string; contactName?: string; phone?: string; address?: string; status: string; retailerType: string; salesGroupCode: string; creditTermDays: number; creditLimit: number };
type RetailerDetail = Retailer & {
  email?: string;
  storefrontImageUrl?: string | null;
  forecastRevenue: number;
  storeSizeSquareMeters: number;
  purchasingCapacity: number;
  purchaseFrequencyPerMonth: number;
  requestedCreditTermDays?: number;
  assessmentNote?: string;
  latitude?: number;
  longitude?: number;
  mlorDeclarations: {
    scope: string;
    categoryName?: string;
    productName?: string;
    minimumLifeRatio: number;
    minimumLifeHours?: number;
  }[];
};

export function RetailerReviewDialog({ retailer, onClose }: { retailer: Pick<Retailer, 'id' | 'code'>; onClose: () => void }) {
  const terms = useCreditTermOptions();
  const models = useRetailerModelTypes();
  const client = useQueryClient();
  const [pendingDecision, setPendingDecision] = useState<{ approve: boolean; creditTermDays: number | null; creditLimit: number | null; reason: string } | null>(null);
  const detail = useQuery({ queryKey: ['retailer', retailer.id, 'review'], queryFn: async () => await retailerApi.get(retailer.id) as unknown as RetailerDetail, refetchInterval: 45_000 });
  if (detail.isLoading || terms.isLoading) return <FormDialog open width={760} title={`Đang tải khai báo ${retailer.code}`} submitLabel="Đang tải" initial={{}} fields={[]} onClose={onClose} onSubmit={() => undefined} />;
  if (detail.error || terms.error || !detail.data) return <FormDialog open width={760} title={`Không tải được ${retailer.code}`} submitLabel="Đóng" initial={{}} fields={[]} onClose={onClose} onSubmit={onClose} note={<Callout tone="danger">Không thể tải chi tiết khai báo để xét duyệt.</Callout>} />;
  const r = detail.data;
  const modelLabel = models.data?.find(model => model.code === r.retailerType)?.label ?? r.retailerType;
  const initialCreditTermDays = r.creditTermDays ?? 0;
  return <><FormDialog key={`review-${r.id}`} open width={900} columns={3} title={`Xét duyệt khai báo ${r.code}`} subtitle="Thiết lập kỳ hạn và hạn mức công nợ theo nghiệp vụ trước khi duyệt." submitLabel="Xác nhận quyết định" initial={{ decision: 'approve', reason: '', creditTermDays: String(initialCreditTermDays), creditLimit: String(initialCreditTermDays === 0 ? 0 : r.creditLimit ?? 0) }} fields={[
    { key: 'name', type: 'info', label: 'Tên nhà bán lẻ', info: () => r.name }, { key: 'contact', type: 'info', label: 'Người liên hệ', info: () => r.contactName ?? '—' }, { key: 'phone', type: 'info', label: 'Số điện thoại', info: () => r.phone ?? '—' },
    { key: 'email', type: 'info', label: 'Email', info: () => r.email ?? '—' }, { key: 'address', type: 'info', label: 'Địa chỉ', span: 2, info: () => r.address ?? '—' }, { key: 'salesGroup', type: 'info', label: 'Nhóm bán hàng', info: () => r.salesGroupCode },
    { key: 'type', type: 'info', label: 'Loại mô hình', info: () => modelLabel }, { key: 'area', type: 'info', label: 'Diện tích', info: () => `${r.storeSizeSquareMeters} m²` }, { key: 'capacity', type: 'info', label: 'Sức mua', info: () => `${r.purchasingCapacity} thùng/tháng` },
    { key: 'frequency', type: 'info', label: 'Tần suất mua', info: () => `${r.purchaseFrequencyPerMonth} lần/tháng` }, { key: 'revenue', type: 'info', label: 'Doanh thu dự báo', info: () => new Intl.NumberFormat('vi-VN').format(r.forecastRevenue) + ' VND' }, { key: 'location', type: 'info', label: 'Tọa độ', info: () => r.latitude != null && r.longitude != null ? `${r.latitude}, ${r.longitude}` : '—' },
    { key: 'photo', type: 'info', label: 'Ảnh mặt tiền', span: 3, info: () => <ImagePreview src={r.storefrontImageUrl} alt="Mặt tiền nhà bán lẻ" onRetry={() => void detail.refetch()} /> },
    { key: 'note', type: 'info', label: 'Ghi chú nhân viên bán hàng', span: 3, info: () => r.assessmentNote ?? '—' }, { key: 'mlor', type: 'info', label: 'Khai báo yêu cầu HSD tối thiểu', span: 3, info: () => r.mlorDeclarations.length ? r.mlorDeclarations.map((item) => `${item.productName ?? item.categoryName ?? item.scope}: ${(item.minimumLifeRatio * 100).toFixed(0)}%${item.minimumLifeHours ? ` · ${item.minimumLifeHours} giờ` : ''}`).join(' | ') : 'Không có' },
    { key: 'decision', type: 'select', label: 'Quyết định', required: true, options: [{ value: 'approve', label: 'Duyệt nhà bán lẻ' }, { value: 'reject', label: 'Từ chối khai báo' }] },
    { key: 'creditTermDays', type: 'select', label: 'Kỳ hạn công nợ', required: true,
      visible: v => v.decision === 'approve', options: terms.options,
      onValueChange: value => value === '0' ? { creditLimit: '0' } : {},
    },
    { key: 'creditLimit', type: 'number', label: 'Hạn mức công nợ (VNĐ)', required: true,
      visible: v => v.decision === 'approve', readOnly: v => v.creditTermDays === '0',
      validate: v => Number(v) >= 0 ? undefined : 'Hạn mức công nợ không được âm.',
    }, { key: 'reason', type: 'textarea', label: 'Lý do / ghi chú', required: true, span: 3, placeholder: 'Bắt buộc cho cả duyệt và từ chối' },
  ]} onClose={onClose} onSubmit={(value) => {
    const approve = value.decision === 'approve';
    const creditTermDays = approve ? Number(value.creditTermDays) : null;
    const creditLimit = approve ? (creditTermDays === 0 ? 0 : Number(value.creditLimit)) : null;
    setPendingDecision({ approve, creditTermDays, creditLimit, reason: value.reason });
  }} />
  <ConfirmDialog
    open={pendingDecision !== null}
    title={pendingDecision?.approve ? 'Xác nhận duyệt và tạo tài khoản nhà bán lẻ' : 'Xác nhận từ chối khai báo'}
    confirmLabel={pendingDecision?.approve ? 'Duyệt và tạo tài khoản' : 'Xác nhận từ chối'}
    danger={pendingDecision?.approve === false}
    onClose={() => setPendingDecision(null)}
    onConfirm={async () => {
      if (!pendingDecision) return;
      await post(`/retailers/${r.id}/review`, pendingDecision);
      await client.invalidateQueries({ queryKey: ['retailers'] });
      await client.invalidateQueries({ queryKey: ['retailer'] });
      setPendingDecision(null);
      onClose();
    }}
    message={pendingDecision?.approve ? (
      <div style={{ display: 'grid', gap: 10 }}>
        <Callout tone="warn">
          Khi xác nhận, hệ thống sẽ đồng thời tạo tài khoản User Account chưa kích hoạt và gán tài khoản đó cho nhà bán lẻ này.
        </Callout>
        <dl style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 8, margin: 0 }}>
          <dt>Nhà bán lẻ</dt><dd style={{ margin: 0 }}>{r.name}</dd>
          <dt>Họ tên</dt><dd style={{ margin: 0 }}>{r.contactName ?? '—'}</dd>
          <dt>Email</dt><dd style={{ margin: 0 }}>{r.email ?? '—'}</dd>
          <dt>Số điện thoại</dt><dd style={{ margin: 0 }}>{r.phone ?? '—'}</dd>
        </dl>
        <p className="muted" style={{ margin: 0 }}>Chủ nhà bán lẻ sẽ xác minh OTP và tự thiết lập mật khẩu trong lần đăng nhập đầu tiên.</p>
      </div>
    ) : 'Khai báo sẽ bị từ chối và không tạo tài khoản User Account cho nhà bán lẻ.'}
  /></>;
}


