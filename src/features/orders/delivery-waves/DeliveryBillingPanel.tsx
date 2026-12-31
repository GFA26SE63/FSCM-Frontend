import { Callout, Fields, StatusChip } from '@/shared/ui';
import { formatMoney } from '@/shared/lib';
import { billingPaymentLabel, fulfillmentLabel, hasInvalidShelfLife, quoteLabel } from './billing';
import type { DeliveryBilling } from './billingTypes';
import type { DeliveryPlan } from './types';
import { deliveryPlanLabels } from './planLabels';

export function DeliveryBillingPanel({ billing, plan, executionOrderId }: {
  billing: DeliveryBilling; plan: DeliveryPlan; executionOrderId?: string; waveId?: string | null;
}) {
  const invoices = executionOrderId ? billing.invoices.filter(i => i.executionOrderId === executionOrderId) : billing.invoices;
  const invoice = invoices[0];
  const reference = `${billing.salesOrderCode} · ${billing.purchaseOrderCode ?? 'Chưa có PO'}`;
  return <section className="billing-list" aria-label="Báo giá và hóa đơn">
    <strong>{reference}</strong>
    {executionOrderId ? invoice ? <Fields cols={3} items={[
      { label: 'Hóa đơn nội bộ', value: invoice.invoiceCode },
      { label: 'Giá trị thực nhận', value: formatMoney(invoice.amount) },
      { label: 'Thanh toán', value: <StatusChip value={billingPaymentLabel(invoice.paymentStatus)} /> },
      { label: 'Đã thu', value: formatMoney(invoice.paidAmount) },
      { label: 'Còn phải thu', value: formatMoney(invoice.outstandingAmount) },
      { label: 'Trả thừa', value: formatMoney(invoice.creditAmount) },
    ]} /> : <p className="muted">Chưa có hóa đơn cho DO này. Nhà bán lẻ xác nhận DO và phương thức thanh toán theo PO hiện có.</p>
      : <Fields cols={3} items={[
        { label: 'Trạng thái lịch', value: <StatusChip value={deliveryPlanLabels[plan.status] ?? plan.status} /> },
        { label: 'Phiên bản', value: plan.version },
        { label: 'Báo giá', value: <StatusChip value={quoteLabel(billing.quoteStatus)} /> },
        { label: 'Thực hiện đơn hàng', value: <StatusChip value={fulfillmentLabel(billing.fulfillmentStatus)} /> },
        { label: 'Thanh toán', value: <StatusChip value={billingPaymentLabel(billing.paymentStatus)} /> },
        { label: 'Tổng báo giá', value: billing.quoteStatus === 'Draft' ? '—' : formatMoney(billing.quotedAmount) },
        { label: 'Đã lập hóa đơn', value: formatMoney(billing.invoicedAmount) },
        { label: 'Đã thu', value: formatMoney(billing.paidAmount) },
        { label: 'Còn phải thu', value: formatMoney(billing.outstandingAmount) },
        { label: 'Trả thừa', value: formatMoney(billing.creditAmount) },
      ]} />}
    {!executionOrderId && hasInvalidShelfLife(billing) && <Callout tone="warn">Có nguồn hàng dưới hạn sử dụng tối thiểu vào ngày giao dự kiến. Kiểm tra chi tiết báo giá và điều chỉnh nguồn trước khi xác nhận.</Callout>}

  </section>;
}
