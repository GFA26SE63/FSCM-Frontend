import { Link } from 'react-router-dom';
import { formatDate } from '@/shared/lib';
import { billingPaymentLabel } from './billing';
import type { DeliveryPlan, DeliveryWave } from './types';

export const deliveryExecutionLabels: Record<string, string> = {
  AwaitingStaffReview: 'Chờ duyệt lô và giá', Allocating: 'Đang phân bổ lô', AllocationFailed: 'Phân bổ lỗi',
  AllocationConflict: 'Tồn kho thay đổi', OutOfStock: 'Chưa đủ hàng thực tế', Quoted: 'Chờ xác nhận giá',
  PaymentPending: 'Chờ thanh toán đủ DO', ConvertedToPo: 'Đã phát hành PO', Picking: 'Đang soạn',
  Issued: 'Đã xuất', Delivering: 'Đang giao', Delivered: 'Đã nhận hàng', Completed: 'Hoàn tất',
  QuoteExpired: 'Báo giá hết hạn', QuoteRejected: 'Đã từ chối báo giá', Withdrawn: 'Đã rút',
};
export function deliveryWaveStatus(plan: DeliveryPlan, wave: DeliveryWave): string {
  if (wave.status === 'Cancelled') return 'Đợt đã hủy';
  if (wave.preparationError) return 'Cần kiểm tra chuẩn bị DO';
  if (wave.executionStatus === 'Quoted' && wave.status !== 'Quoted') return 'Chờ duyệt lô và giá';
  if (plan.billing && wave.executionStatus === 'Quoted') return 'Chờ xác nhận DO và cách thanh toán';
  if (plan.billing && wave.executionStatus === 'ConvertedToPo') return 'Đã xác nhận DO';
  if (wave.executionStatus) return deliveryExecutionLabels[wave.executionStatus] ?? wave.executionStatus;
  if (!wave.warehouseId) return 'Chưa có lịch';
  if (plan.holdStatus === 'Expired' || plan.holdStatus === 'Released') return 'Cần giữ lại nguồn';
  if (plan.status === 'AwaitingApproval') return 'Chờ duyệt nội bộ';
  if (plan.status === 'Approved') return 'Chờ retailer xác nhận';
  if (plan.status === 'Confirmed') return wave.preparationBlockReason ?? (wave.lines.some(l => l.sourceKind === 'Production') ? 'Chờ sản xuất nhập kho' : 'Chờ tự động chuẩn bị DO');
  return 'Đợt dự kiến';
}
export function deliverySourceLabel(wave: Pick<DeliveryWave, 'lines'>): string {
  const labels = { Inventory: 'Tồn kho', Production: 'Kế hoạch SX', Unscheduled: 'Chờ nguồn' };
  return [...new Set(wave.lines.map(l => labels[l.sourceKind]))].join(' + ');
}

export function DeliveryWaveTable({ plan, onDetails }: { plan: DeliveryPlan; onDetails: (wave: DeliveryWave) => void }) {
  const invoices = new Map(plan.billing?.invoices.map(i => [i.executionOrderId, i]));
  return <div className="tbl-wrap delivery-waves-table-wrap" role="region" aria-label="Bảng đợt giao" tabIndex={0}>
    <table className="tbl delivery-waves-table">
      <thead><tr><th scope="col">Đợt</th><th scope="col">Ngày giao dự kiến</th><th scope="col">Kho</th>
        <th scope="col">Tổng thùng</th><th scope="col">Nguồn</th><th scope="col">Booking</th><th scope="col">Trạng thái</th>
        {plan.billing && <th scope="col">Hóa đơn / thu tiền</th>}</tr></thead>
      <tbody>{plan.waves.map(wave => {
        const invoice = wave.executionOrderId ? invoices.get(wave.executionOrderId) : null;
        return <tr key={wave.id} className={wave.status === 'Cancelled' ? 'delivery-wave-cancelled' : 'clickable'} tabIndex={0} onClick={() => onDetails(wave)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onDetails(wave); } }}>
          <td><Link to={wave.executionOrderId ? `/orders/${wave.executionOrderId}` : `/orders/${plan.salesOrderId}/waves/${wave.id}`} onClick={event => event.stopPropagation()}>Đợt {wave.sequence}</Link></td><td>{wave.deliveryDate ? formatDate(wave.deliveryDate) : 'Chờ bố trí'}</td><td>{wave.warehouseCode ?? '—'}</td>
          <td>{wave.lines.reduce((sum, l) => sum + l.quantity, 0)}</td><td>{deliverySourceLabel(wave)}</td>
          <td>{wave.status === 'Cancelled' ? 'Đã hủy' : wave.booking?.status === 'Confirmed' ? wave.booking.reference : wave.booking?.status === 'Pending' || plan.terms?.bookingRequired ? 'Chờ booking' : 'Không yêu cầu'}</td>
          <td>{plan.billing && wave.documentCode && <div><strong>{wave.documentCode}</strong></div>}<span>{deliveryWaveStatus(plan, wave)}</span></td>
          {plan.billing && <td>{invoice
            ? <>{invoice.invoiceCode}<br />{billingPaymentLabel(invoice.paymentStatus)}</>
            : '—'}</td>}
        </tr>;
      })}</tbody>
    </table>
    {!plan.waves.length && <p className="muted">Chưa có đợt giao được bố trí.</p>}
  </div>;
}
