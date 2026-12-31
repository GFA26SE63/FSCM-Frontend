import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDate, formatDateTime, formatMoney, formatNumber, formatPercent } from '@/shared/lib';
import { Fields, Input, QueryState, StatusChip } from '@/shared/ui';
import { billingPaymentLabel, matchingInvoices } from './billing';
import type { ReceiptInvoice } from './billingTypes';
import { deliveryPlanApi } from './api';
import { InvoicePrintButton } from './InvoicePrintButton';

function InvoiceDetail({ invoice, expanded, link, flat }: { invoice: ReceiptInvoice; expanded: boolean; link: boolean; flat: boolean }) {
  const Container = flat ? 'section' : 'details';
  const Heading = flat ? 'header' : 'summary';
  return <Container className="billing-detail" {...(flat ? {} : { open: expanded })}>
    <Heading className={flat ? 'billing-detail-header' : undefined}><span className="billing-row">
      <span><strong>{invoice.invoiceCode}</strong> · {invoice.documentCode}</span>
      <StatusChip value={billingPaymentLabel(invoice.paymentStatus)} />
      <strong>{formatMoney(invoice.amount)}</strong>
    </span></Heading>
    <div className="row-wrap" style={{ justifyContent: 'flex-end', padding: '16px 16px 0' }}><InvoicePrintButton invoice={invoice} /></div>
    <Fields cols={3} items={[
      { label: 'Đơn giao hàng', value: link ? <Link to={`/orders/${invoice.executionOrderId}`}>{invoice.documentCode}</Link> : invoice.documentCode },
      { label: 'Phát hành lúc', value: formatDateTime(invoice.issuedAt) },
      { label: 'Thanh toán', value: invoice.paymentMethod === 'Credit' ? 'Công nợ' : 'Trả trước qua PayOS' },
      { label: 'Đã thu', value: formatMoney(invoice.paidAmount) },
      { label: 'Còn phải thu', value: formatMoney(invoice.outstandingAmount) },
      { label: 'Trả thừa', value: formatMoney(invoice.creditAmount) },
      ...(invoice.dueDate ? [{ label: 'Hạn thanh toán', value: formatDate(invoice.dueDate) }] : []),
    ]} />
    <div className="tbl-wrap" role="region" aria-label={`Lô thực nhận · ${invoice.invoiceCode}`} tabIndex={0}>
      <table className="tbl compact">
        <thead><tr>
          <th scope="col">SKU / lô</th><th scope="col">Thùng nhận</th><th scope="col">HSD tại POD</th>
          <th scope="col">Giá trần PO</th><th scope="col">Giá sau giảm HSD</th>
          <th scope="col">Đơn giá tính tiền</th><th scope="col">Thành tiền</th>
        </tr></thead>
        <tbody>{invoice.lines.map((line, index) => <tr key={`${line.productId}-${line.batchCode}-${index}`}>
          <td><strong>{line.sku}</strong><br />{line.batchCode}</td>
          <td>{formatNumber(line.quantity)}</td>
          <td>{formatPercent(line.remainingPercent, 2)}</td>
          <td>{formatMoney(line.ceilingUnitPrice)}</td><td>{formatMoney(line.actualUnitPrice)}</td>
          <td><b>{formatMoney(line.unitPrice)}</b><br />
            {line.actualUnitPrice > line.ceilingUnitPrice && <span className="muted small">Áp trần PO</span>}</td>
          <td><strong>{formatMoney(line.amount)}</strong></td>
        </tr>)}</tbody>
      </table>
    </div>
  </Container>;
}

export function ReceiptInvoices({ invoices, link = true }: { invoices: ReceiptInvoice[]; link?: boolean }) {
  const [search, setSearch] = useState('');
  const filtered = matchingInvoices(invoices, search);
  return <div className="billing-list">
    {invoices.length > 1 && <Input type="search" aria-label="Tìm hóa đơn, DO, SKU hoặc mã lô" placeholder="Tìm hóa đơn, DO, SKU hoặc mã lô"
      value={search} onChange={e => setSearch(e.target.value)} />}
    {filtered.map(invoice => <InvoiceDetail key={invoice.id} invoice={invoice} expanded={filtered.length === 1} flat={invoices.length === 1} link={link} />)}
    {!filtered.length && <p className="muted">{invoices.length ? 'Không tìm thấy hóa đơn phù hợp.' : 'Chưa có hóa đơn nội bộ.'}</p>}
  </div>;
}

// The receivables dialog mounts this only for the selected order, never for each report row.
export function ReportInvoiceLookup({ orderId, orderCode }: { orderId: string; orderCode: string }) {
  const query = useQuery({ queryKey: ['delivery-plan', orderId, 'billing'], queryFn: () => deliveryPlanApi.billing(orderId), retry: false });
  return <QueryState query={query}>{billing => billing && <section className="billing-list" aria-label="Hóa đơn theo giao nhận">
    <strong>Hóa đơn nội bộ hiện tại · {billing.salesOrderCode} · {billing.purchaseOrderCode ?? 'Chưa có PO'}</strong>
    <ReceiptInvoices invoices={billing.salesOrderCode === orderCode ? billing.invoices : billing.invoices.filter(i => i.executionOrderId === orderId)} />
  </section>}</QueryState>;
}
