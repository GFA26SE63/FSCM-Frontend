import type { ReactNode } from 'react';
import { statusLabel, type StatusDomain } from '../lib/status';

export type Tone = 'info' | 'ok' | 'success' | 'violet' | 'danger' | 'warn' | 'neutral' | 'dark' | 'deep';

/** Label → tone, ported from prototype chipStyle(). Keeps one colour language across all screens. */
const toneByLabel: [string[], Tone][] = [
  [['Đã đặt hàng', 'Chờ xác nhận', 'Chờ duyệt', 'Nháp', 'Gợi ý', 'Chờ giao', 'Đề xuất', 'Chưa thu', 'Bổ sung', 'Chưa soạn hàng', 'Đã bổ sung, chờ xem lại'], 'info'],
  [['Đã duyệt', 'Đã xuất kho', 'Đang chạy', 'Hoạt động', 'Bình thường', 'Còn hạn', 'Đã xuất', 'Đã nhập', 'Đã nhập kho', 'Đã xử lý', 'Đã tiêu hủy', 'Đã công bố', 'Đã nhận', 'Đang áp dụng', 'Đã thu đủ', 'Hoàn tất', 'Đạt', 'A'], 'ok'],
  [['Đã xác nhận'], 'ok'],
  [['Kho tổng'], 'deep'],
  [['B', 'Inactive', 'Ngừng hoạt động', 'Ngừng bán', 'Kho vùng', 'Bỏ qua', 'Online', 'Trực tuyến'], 'neutral'],
  [['Đang giao', 'Đang soạn hàng', 'Đang vận chuyển', 'Luân chuyển cận hạn', 'Đang giao quà', 'Chờ điểm bán xác nhận', 'Đã chấp nhận'], 'violet'],
  [['Đã giao', 'Đã giao quà'], 'success'],
  [['Bị từ chối', 'Đã từ chối', 'Hết hạn', 'Đã khóa', 'Quá hạn', 'Chưa đạt', 'Từ chối', 'Đã hủy'], 'danger'],
  [['Cận hạn', 'Tạm dừng', 'Chờ xử lý', 'Tạm ngừng', 'C', 'Hết hiệu lực', 'Gợi ý giảm giá', 'Không có kho đích', 'Bảo trì', 'Tạm nghỉ', 'Chờ bổ sung bằng chứng'], 'warn'],
  [['Đã thu một phần'], 'warn'],
  [['Đang bán'], 'ok'],
  [['Offline', 'Ngoại tuyến'], 'dark'],
];

export const toneOf = (label: string): Tone => toneByLabel.find(([labels]) => labels.includes(label))?.[1] ?? 'neutral';

export function Chip({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`chip tone-${tone}`} title={title}>
      {children}
    </span>
  );
}

/** <StatusChip domain="order" value="Pending" /> → blue "Chờ duyệt". Pass label directly with domain omitted. */
export function StatusChip({ domain, value }: { domain?: StatusDomain; value: string }) {
  const label = domain ? statusLabel(domain, value) : value;
  return <Chip tone={toneOf(label)}>{label}</Chip>;
}
