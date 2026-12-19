import { useState } from 'react';
import { Button, Callout, Fields, Modal, StatusChip } from '@/shared/ui';
import { formatMoney } from '@/shared/lib';
import { billingPaymentLabel, fulfillmentLabel, hasInvalidShelfLife, quoteLabel } from './billing';
import { QuoteBreakdown } from './QuoteBreakdown';
import { ReceiptInvoices } from './ReceiptInvoices';
import type { DeliveryBilling } from './billingTypes';
import type { DeliveryPlan } from './types';

export function DeliveryBillingPanel({ billing, plan, executionOrderId, waveId }: {
  billing: DeliveryBilling; plan: DeliveryPlan; executionOrderId?: string; waveId?: string | null;
}) {
  const [view, setView] = useState<'quote' | 'invoices' | null>(null);
  const currentWave = waveId ?? plan.waves.find(w => w.executionOrderId === executionOrderId)?.id;
  const lines = executionOrderId ? billing.lines.filter(l => l.waveId === currentWave) : billing.lines;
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
        { label: 'Báo giá', value: <StatusChip value={quoteLabel(billing.quoteStatus)} /> },
        { label: 'Thực hiện đơn hàng', value: <StatusChip value={fulfillmentLabel(billing.fulfillmentStatus)} /> },
        { label: 'Thanh toán', value: <StatusChip value={billingPaymentLabel(billing.paymentStatus)} /> },
        { label: 'Tổng báo giá', value: billing.quoteStatus === 'Draft' ? '—' : formatMoney(billing.quotedAmount) },
        { label: 'Đã lập hóa đơn', value: formatMoney(billing.invoicedAmount) },
        { label: 'Đã thu', value: formatMoney(billing.paidAmount) },
        { label: 'Còn phải thu', value: formatMoney(billing.outstandingAmount) },
        { label: 'Trả thừa', value: formatMoney(billing.creditAmount) },
      ]} />}
    <p>Mỗi DO có một hóa đơn nội bộ khi nhà bán lẻ xác nhận thực nhận (POD). Mỗi lô tính theo số thùng thực nhận và đơn giá thấp hơn giữa giá trần PO và giá sau giảm HSD tại POD.</p>
    {!executionOrderId && hasInvalidShelfLife(billing) && <Callout tone="warn">Có nguồn hàng dưới hạn sử dụng tối thiểu vào ngày giao dự kiến. Kiểm tra chi tiết báo giá và điều chỉnh nguồn trước khi xác nhận.</Callout>}
    <div className="row-wrap">
      {lines.length > 0 && <Button onClick={() => setView('quote')}>Chi tiết báo giá{executionOrderId ? ' của đợt' : ' theo SKU'}</Button>}
      {invoices.length > 0 && <Button onClick={() => setView('invoices')}>Xem hóa đơn nội bộ ({invoices.length})</Button>}
    </div>
    {view && <Modal open onClose={() => setView(null)} width={1120} subtitle={reference}
      title={view === 'quote' ? 'Báo giá theo SKU và đợt giao' : 'Hóa đơn theo thực nhận'}>
      {view === 'quote' ? <QuoteBreakdown lines={lines} plan={plan} /> : <ReceiptInvoices invoices={invoices} link={!executionOrderId} />}
    </Modal>}
  </section>;
}
