import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@/shared/router/compat';
import { graphql } from '@/shared/api/graphql';
import { Button, DataTable, PageHeader, StatusChip, type Column } from '@/shared/ui';
import { formatDateTime, formatMoney } from '@/shared/lib';
import { billingPaymentLabel } from '../delivery-waves/billing';
import { InvoicePrintButton } from '../delivery-waves/InvoicePrintButton';

interface InvoiceRow {
  id: string; invoiceCode: string; executionOrderId: string; documentCode: string;
  salesOrderId: string; salesOrderCode: string; purchaseOrderCode: string;
  retailerCode: string; retailerName: string; issuedAt: string;
  amount: number; paymentStatus: string;
}

export function InvoicesPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['receipt-invoices', page, size, search],
    queryFn: async () => {
      const term = search.trim();
      const data = await graphql<{ receiptInvoiceReads: { items: InvoiceRow[]; totalCount: number } }>(`
        query Invoices($page: Int!, $pageSize: Int!, $search: String) {
          receiptInvoiceReads(page: $page, pageSize: $pageSize, search: $search) {
            totalCount items { id invoiceCode executionOrderId documentCode salesOrderId salesOrderCode
              purchaseOrderCode retailerCode retailerName issuedAt amount paymentStatus }
          }
        }`, { page, pageSize: size, search: term || null });
      return data.receiptInvoiceReads;
    },
  });
  const columns: Column<InvoiceRow>[] = [
    { key: 'invoiceCode', header: 'Hóa đơn', render: r => <><strong>{r.invoiceCode}</strong><br /><span className="muted small">{formatDateTime(r.issuedAt)}</span></> },
    { key: 'retailerName', header: 'Nhà bán lẻ', render: r => <>{r.retailerName}<br /><span className="muted small">{r.retailerCode}</span></> },
    { key: 'documentCode', header: 'Đơn liên quan', render: r => <>{r.documentCode}<br /><span className="muted small">{r.purchaseOrderCode} · {r.salesOrderCode}</span></> },
    { key: 'amount', header: 'Giá trị hóa đơn', align: 'right', render: r => formatMoney(r.amount) },
    { key: 'paymentStatus', header: 'Thanh toán', render: r => <StatusChip value={billingPaymentLabel(r.paymentStatus)} /> },
  ];
  return <>
    <PageHeader title="Hóa đơn nội bộ" subtitle="Hóa đơn đã phát hành theo từng DO. Mở dòng để xem đơn giao hàng và PO liên quan."
      actions={<Button onClick={() => navigate('/orders')}>Quay lại đơn hàng</Button>} />
    <DataTable title="Danh sách hóa đơn" columns={columns} rows={query.data?.items}
      loading={query.isLoading} error={query.error} rowKey={r => r.id} excelFileName={null}
      onRowClick={r => navigate(`/orders/${r.executionOrderId}`)}
      rowActions={r => <InvoicePrintButton invoice={r} />}
      searchPlaceholder="Tìm hóa đơn, SO, PO, DO hoặc nhà bán lẻ"
      actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
      server={{ page, size, total: query.data?.totalCount ?? 0, search,
        onPageChange: setPage, onPageSizeChange: value => { setSize(value); setPage(1); },
        onSearchChange: value => { setSearch(value); setPage(1); } }} />
  </>;
}
