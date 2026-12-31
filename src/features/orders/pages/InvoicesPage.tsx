import { OrderListTabs } from '../components/OrderListTabs';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@/shared/router/compat';
import { useQueryParams } from '@/shared/router/listState';
import { useCursorPagination } from '@/shared/pagination';
import { parsePageSize } from '@/shared/pagination/urlSync';
import { exportCursorPages } from '@/shared/lib/exportPages';
import { Button, DataTable, PageHeader, StatusChip, type Column } from '@/shared/ui';
import { formatDateTime, formatMoney } from '@/shared/lib';
import { DeliveryInvoiceAction } from '../delivery-waves/DeliveryInvoiceAction';
import { fetchDeliveryOrders, type DeliveryOrderRow } from '../deliveryOrders';

export function InvoicesPage() {
  const navigate = useNavigate();
  const { params } = useQueryParams();
  const after = params.get('after') ?? undefined;
  const before = after ? undefined : params.get('before') ?? undefined;
  const size = parsePageSize(params.get('size'), [10, 20, 50], 20);
  const search = params.get('q') ?? '';
  const query = useQuery({ queryKey: ['orders', 'deliveries', size, after, before, search],
    queryFn: () => fetchDeliveryOrders({ size, after, before, search }), placeholderData: previous => previous });
  const { pagingProps } = useCursorPagination({ pageInfo: query.data?.pageInfo, totalCount: query.data?.totalCount,
    loading: query.isFetching, error: query.isPlaceholderData ? undefined : query.error,
    defaultPageSize: 20, pageSizeOptions: [10, 20, 50], urlState: true });
  const columns: Column<DeliveryOrderRow>[] = [
    { key: 'orderCode', header: 'Phiếu giao hàng', text: row => row.orderCode },
    { key: 'retailer', header: 'Nhà bán lẻ', text: row => row.retailerNameSnapshot + ' · ' + row.retailerCodeSnapshot },
    { key: 'createdAt', header: 'Ngày tạo', text: row => formatDateTime(row.createdAt) },
    { key: 'amount', header: 'Giá trị phân bổ', align: 'right', text: row => row.finalPricePendingAllocation ? 'Chưa chốt' : formatMoney(row.finalAmount) },
    { key: 'status', header: 'Trạng thái', render: row => <StatusChip domain="order" value={row.status} /> },
  ];
  return <>
    <PageHeader title="Đơn hàng" />
    <OrderListTabs value="invoices" />
    <DataTable title="Danh sách phần giao" columns={columns} rows={query.data?.rows}
      loading={query.isLoading} error={query.error} rowKey={row => row.id}
      loadExportRows={() => exportCursorPages(cursor => fetchDeliveryOrders({ size: 50, after: cursor ?? undefined, search }))}
      onRowClick={row => navigate(`/orders/${row.id}`)}
      rowActions={row => <DeliveryInvoiceAction orderId={row.id} />}
      searchPlaceholder="Tìm phiếu giao hàng, hóa đơn hoặc nhà bán lẻ"
      reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
      cursor={pagingProps} />
  </>;
}
