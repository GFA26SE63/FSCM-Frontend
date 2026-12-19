import type { DeliveryBilling, QuoteLine, ReceiptInvoice } from './billingTypes';

const fulfillment: Record<string, string> = {
  Planning: 'Đang lập lịch', Scheduled: 'Đã lên lịch', Processing: 'Đang chuẩn bị',
  Delivering: 'Đang giao', PartiallyDelivered: 'Đã giao một phần', Delivered: 'Đã giao',
  ShortClosed: 'Đã đóng phần thiếu', Completed: 'Hoàn tất', Cancelled: 'Đã hủy',
};
const payment: Record<string, string> = {
  Unpaid: 'Chưa thu', PartiallyPaid: 'Đã thu một phần', Paid: 'Đã thu đủ',
  Overdue: 'Quá hạn', RefundPending: 'Chờ hoàn tiền',
};
const quote: Record<string, string> = {
  Draft: 'Nháp', Issued: 'Chờ xác nhận', Accepted: 'Đã xác nhận',
};

export const fulfillmentLabel = (status: string) => fulfillment[status] ?? status;
export const billingPaymentLabel = (status: string) => payment[status] ?? status;
export const quoteLabel = (status: string) => quote[status] ?? status;

// Backorders can carry an indicative value, but no minimum shelf life can be checked yet.
export const awaitingSource = (line: QuoteLine) => line.sourceKind === 'Unscheduled';
export const hasInvalidShelfLife = (billing?: DeliveryBilling | null) =>
  billing?.lines.some(line => !awaitingSource(line) && !line.mlorEligible) ?? false;

export function groupQuote(lines: QuoteLine[]) {
  const groups = new Map<string, { sku: string; quantity: number; projectedAmount: number; pending: number; lines: QuoteLine[] }>();
  for (const line of lines) {
    const group = groups.get(line.productId) ?? {
      sku: line.sku, quantity: 0, projectedAmount: 0, pending: 0, lines: [] as QuoteLine[],
    };
    group.quantity += line.quantity;
    group.projectedAmount += line.projectedAmount;
    if (awaitingSource(line)) group.pending += line.quantity;
    group.lines.push(line);
    groups.set(line.productId, group);
  }
  return [...groups.values()];
}

export function matchingInvoices(invoices: ReceiptInvoice[], search: string) {
  const term = search.trim().toLowerCase();
  if (!term) return invoices;
  return invoices.filter(inv =>
    [inv.invoiceCode, inv.documentCode].some(code => code.toLowerCase().includes(term)) ||
    inv.lines.some(line => [line.sku, line.batchCode].some(code => code.toLowerCase().includes(term))));
}
