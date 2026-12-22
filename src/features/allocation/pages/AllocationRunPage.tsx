import { useQuery } from '@tanstack/react-query';
import { http } from '@/shared/api/http';
import { Link, useNavigate } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { allocationTracePath, allocationTracePermission } from '../allocationTraceApi';
import { useEnumParam } from '@/shared/router/listState';
import { useRestPagination, paginationQueryKeys } from '@/shared/pagination';
import {
  DataTable,
  PageHeader,
  Select,
  StatusChip,
  type Column,
} from '@/shared/ui';
import { formatCases, formatMoney, formatShortDateTime, statusLabel } from '@/shared/lib';
import type { OrderStatus, OrderSummary } from '@/features/orders/types';
import { fetchAllocationOrdersPage } from '../allocationOrdersApi';
import { DeliveryPlanningBatches } from '../components/DeliveryPlanningBatches';
import { PurchaseOrderBatches } from '../components/PurchaseOrderBatches';

/**
 * Per-order allocation history remains available below the batch review.
 *
 * BACKEND DEPENDENCY — date range filter (from/to) requires Backend to add
 * `from` and `to` query params to GET /api/v1/orders. See allocationOrdersApi.ts.
 *
 * BACKEND DEPENDENCY — per-status global order counts require an aggregation endpoint.
 * GET /api/v1/orders only returns page-level data; GET /api/v1/dashboard returns
 * ordersByStatus but is a general dashboard scope. No allocation-specific aggregate exists.
 */

/**
 * These are OrderStatus values (not AllocationRun statuses).
 * GET /api/v1/orders?status=X filters by the Sales Order status field.
 * The allocation-phase statuses exposed here cover the monitoring use case.
 */
const ORDER_STATUS_FILTER_VALUES = [
  '', 'Allocating', 'AwaitingAllocationApproval', 'Quoted', 'AllocationFailed', 'OutOfStock', 'AllocationConflict',
] as const;
type OrderStatusFilter = (typeof ORDER_STATUS_FILTER_VALUES)[number];

const STATUS_OPTIONS = [
  { label: 'Tất cả trạng thái', value: '' },
  { label: 'Đang phân bổ', value: 'Allocating' },
  { label: 'Chờ duyệt phân bổ', value: 'AwaitingAllocationApproval' },
  { label: 'Đã báo giá', value: 'Quoted' },
  { label: 'Phân bổ thất bại', value: 'AllocationFailed' },
  { label: 'Hết hàng', value: 'OutOfStock' },
  { label: 'Xung đột allocation', value: 'AllocationConflict' },
];
const SORT_VALUES = ['desc', 'asc'] as const;

export function AllocationRunPage() {
  const { user } = useAuth();
  const canTrace = hasOperation(user, allocationTracePermission);
  const navigate = useNavigate();
  const schedule = useQuery({ queryKey: ['allocation-cutoff-times'],
    queryFn: async () => (await http.get<string[]>('/allocation/purchase-order-batches/schedule')).data });

  const [statusFilter, setStatusFilter] = useEnumParam<OrderStatusFilter>(
    'status',
    ORDER_STATUS_FILTER_VALUES,
    '',
    { resets: ['page'] },
  );
  const [sort, setSort] = useEnumParam<'desc' | 'asc'>('sort', SORT_VALUES, 'desc', { resets: ['page'] });

  const { page, pageSize, search, pagingProps: basePagingProps } = useRestPagination({
    defaultPageSize: 20,
    pageSizeOptions: [10, 20, 50],
    urlState: true,
  });

  const query = useQuery({
    queryKey: paginationQueryKeys.restPage('allocation-orders', {
      page,
      size: pageSize,
      search,
      filters: { status: statusFilter, sort },
    }),
    queryFn: () =>
      fetchAllocationOrdersPage({
        page,
        pageSize,
        search: search || undefined,
        status: statusFilter || undefined,
        sort,
      }),
    placeholderData: (prev) => prev,
  });

  const totalCount = query.data?.totalCount ?? 0;
  const totalPages = query.data?.totalPages ?? Math.max(1, Math.ceil(totalCount / pageSize));
  const pagingProps = { ...basePagingProps, total: totalCount, totalPages };

  const rows = query.data?.items ?? [];

  // BACKEND DEPENDENCY: per-status global counts require a dedicated aggregate endpoint.
  // Page-level counts removed to avoid presenting partial counts as global statistics.

  const columns: Column<OrderSummary>[] = [
    {
      key: 'received',
      header: 'Hệ thống tiếp nhận',
      width: '145px',
      text: (order) => formatShortDateTime(order.createdAt),
    },
    {
      key: 'order',
      header: 'Mã đơn và nhà bán lẻ',
      width: '220px',
      text: (order) => `${order.orderCode} ${order.retailerCode} ${order.retailerName}`,
      render: (order) => (
        <>
          <div className="strong">{order.orderCode}</div>
          <div className="muted small">{order.retailerCode} · {order.retailerName}</div>
        </>
      ),
    },
    {
      key: 'demand',
      header: 'Nhu cầu',
      width: '120px',
      render: (order) => (
        <>
          {order.lineCount} SKU
          <br />
          <span className="muted small">{formatCases(order.totalCartons)}</span>
        </>
      ),
    },
    {
      key: 'allocation',
      header: 'Kết quả phân bổ',
      text: (order) => `${statusLabel('allocation', order.allocationState)} ${statusLabel('allocation', order.allocationResult ?? '')}`,
      render: (order) => (
        <>
          <div className="strong">{statusLabel('allocation', order.allocationResult ?? order.allocationState ?? '—')}</div>
          <div className="muted small">
            {order.allocationRunId
              ? canTrace
                ? <Link to={allocationTracePath(order.allocationRunId)} onClick={e => e.stopPropagation()}
                    aria-label={'Xem các bước phân bổ ' + order.orderCode}>Xem các bước</Link>
                : `Lần phân bổ: ${order.allocationRunId.slice(0, 8)}…`
              : order.finalPricePendingAllocation
                ? 'Đang tính giá HSD'
                : null}
          </div>
        </>
      ),
    },
    {
      key: 'amount',
      header: 'Giá sau phân bổ',
      width: '150px',
      align: 'right',
      render: (order) => (
        <>
          {formatMoney(order.officialAmount ?? order.indicativeAmount)}
          <br />
          <span className="muted small">
            {order.officialAmount == null ? 'đang tính' : 'chính thức'}
          </span>
        </>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '165px',
      render: (order) => <StatusChip domain="order" value={order.status as OrderStatus} />,
    },
  ];

  return (
    <>
      <PageHeader title="Phân bổ đơn hàng" />
      <p className="muted" role="status">{schedule.data ? `Yêu cầu đặt hàng được gom theo các giờ chốt ${schedule.data.join(', ')} (giờ Việt Nam).`
          : schedule.isError ? 'Không đọc được lịch phân bổ. Vui lòng tải lại trang.' : 'Đang tải lịch phân bổ…'}
      </p>
      <DeliveryPlanningBatches />
      <PurchaseOrderBatches />
      <DataTable
        title="Lịch sử xử lý đơn hàng"
        rows={rows}
        loading={query.isLoading || query.isFetching}
        error={query.error}
        rowKey={(order) => order.id}
        columns={columns}
        searchPlaceholder="Mã yêu cầu, mã PO, mã SO, nhà bán lẻ…"
        filterExtra={
          <><Select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as OrderStatusFilter)}
            options={STATUS_OPTIONS}
          /><Select aria-label="Sắp xếp theo thời gian" value={sort} onChange={e => setSort(e.target.value as 'desc' | 'asc')} options={[{ value: 'desc', label: 'Mới nhất' }, { value: 'asc', label: 'Cũ nhất' }]} /></>
        }
        server={pagingProps}
        onRowClick={(order) => navigate(`/orders/${order.id}`)}
      />
    </>
  );
}
