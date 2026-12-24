import { OrderListTabs } from '../components/OrderListTabs';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@/shared/router/compat';
import { useDateParam, useEnumParam, useQueryParams, useStringParam } from '@/shared/router/listState';
import { useCursorPagination } from '@/shared/pagination';
import { decodeSort, PAGINATION_PARAM_NAMES, PAGINATION_RESETS, parsePageSize } from '@/shared/pagination/urlSync';
import {
  Button,
  Callout,
  DataTable,
  DateInput,
  PageHeader,
  SearchSelect,
  StatusChip,
  type Column,
} from '@/shared/ui';
import {
  formatMoney,
  formatShortDateTime,
  vietnamDate,
  paymentLabel,
  statusLabel,
} from '@/shared/lib';
import { useOrdersPage } from '../hooks';
import { readOrderBillingStatuses } from '../delivery-waves/billingGraphql';
import { billingPaymentLabel, fulfillmentLabel } from '../delivery-waves/billing';
import { FULFILLMENT_STATUSES, isFulfillmentStatus, ORDER_PAGE_SIZES, ORDER_SORT_MAP, ORDER_SORTABLE_FIELDS, type OrderPageSize, type OrderSortField } from '../ordersGraphql';
import type { OrderSummary } from '../types';
import { useOrderSales } from '../orderSales';
import { ORDER_DISPLAY_STATUSES, ORDER_DISPLAY_STATUS_LABELS } from '../orderDisplayStatus';

const LEGACY_STATUSES = ORDER_DISPLAY_STATUSES.filter(status => !isFulfillmentStatus(status));
const STATUS_VALUES = ['', ...FULFILLMENT_STATUSES, ...LEGACY_STATUSES] as const;
type StatusFilterValue = (typeof STATUS_VALUES)[number];

const PAGE_RESETS = PAGINATION_RESETS;
const DEFAULT_SORT = { field: 'createdAt', direction: 'desc' } as const;
const sourceFilterOptions = [
  { label: 'Tất cả', value: '' },
  { label: 'Online', value: 'Online' },
  { label: 'Offline', value: 'Offline' },
];

const statusFilterOptions = [
  { label: 'Tất cả', value: '' },
  ...FULFILLMENT_STATUSES.map(value => ({ label: fulfillmentLabel(value), value })),
  ...LEGACY_STATUSES.map(value => ({ label: `Đơn gốc · ${ORDER_DISPLAY_STATUS_LABELS[value]}`, value })),
];

export function OrdersPage() {
  const navigate = useNavigate();
  const { params } = useQueryParams();

  // Read cursor params directly from URL (same source as useCursorPagination)
  const after = params.get('after') ?? undefined;
  const before = after ? undefined : (params.get('before') ?? undefined);
  const pageSize = parsePageSize(params.get('size'), ORDER_PAGE_SIZES, 20) as OrderPageSize;

  // Server-side filters — resets cursor on change
  const [statusFilter, setStatusFilter] = useEnumParam<StatusFilterValue>(
    'status', STATUS_VALUES, '', { resets: PAGE_RESETS },
  );
  const [from, setFrom] = useDateParam('from', { resets: PAGE_RESETS });
  const [to, setTo] = useDateParam('to', { resets: PAGE_RESETS });
  const search = params.get('q') ?? undefined;
  const [rawSource, setSource] = useStringParam('nguon', { resets: PAGE_RESETS });
  const source = sourceFilterOptions.find((option) => option.value.toLowerCase() === rawSource.toLowerCase())?.value;

  // Read sort from URL synchronously — available before query runs
  const rawSort = decodeSort(params.get(PAGINATION_PARAM_NAMES.SORT));
  const activeSort = rawSort?.field && ORDER_SORT_MAP[rawSort.field as OrderSortField]
    ? { field: rawSort.field as OrderSortField, direction: rawSort.direction }
    : params.get(PAGINATION_PARAM_NAMES.SORT) === 'oldest'
      ? { field: 'createdAt' as const, direction: 'asc' as const }
      : DEFAULT_SORT;
  const timeSort = activeSort.field !== 'createdAt'
    ? 'other'
    : activeSort?.direction === 'asc' ? 'oldest' : 'newest';

  // GraphQL cursor-paginated query
  const query = useOrdersPage({
    size: pageSize,
    after,
    before,
    status: statusFilter || undefined,
    from: from || undefined,
    to: to || undefined,
    source: source || undefined,
    search,
    sort: activeSort,
  });

  // Phase 0 cursor pagination hook — reads same URL params, provides navigation + sort callbacks
  const { pagingProps, sortProps } = useCursorPagination({
    pageInfo: query.data?.pageInfo,
    totalCount: query.data?.totalCount,
    loading: query.isLoading || query.isFetching,
    error: query.isPlaceholderData ? undefined : query.error,
    defaultPageSize: 20,
    pageSizeOptions: ORDER_PAGE_SIZES,
    urlState: true,
  });

  // Keep the current page visually consistent while a server-side date-filter request is in flight.
  const visibleRows = useMemo(
    () => (query.data?.rows ?? []).filter((order) =>
      (!from || vietnamDate(order.createdAt) >= from)
      && (!to || vietnamDate(order.createdAt) <= to)),
    [query.data?.rows, from, to],
  );

  const creatorIds = useMemo(
    () => visibleRows.map((order) => order.createdByUserId),
    [visibleRows],
  );
  const { salesNameOf, salesSearchTextOf } = useOrderSales(creatorIds);

  // Cursor pages contain at most 50 SOs. Resolve their commercial state in a single scoped read.
  const orderIds = visibleRows.map(row => row.id);
  const billing = useQuery({
    queryKey: ['orders', 'billing-statuses', orderIds],
    queryFn: () => readOrderBillingStatuses(orderIds),
    enabled: orderIds.length > 0 && !query.isPlaceholderData,
    retry: false,
    staleTime: 15_000,
    select: rows => new Map(rows.map(row => [row.id, row])),
  });
  const billingFor = (order: OrderSummary) => billing.data?.get(order.id);
  const paymentText = (order: OrderSummary) => {
    if (billing.isLoading) return '…';
    if (billing.isError) return 'Chưa tải được';
    const status = billingFor(order)?.paymentStatus;
    return status ? billingPaymentLabel(status) : paymentLabel(order.paymentMethod);
  };
  const statusText = (order: OrderSummary) => {
    const status = billingFor(order)?.fulfillmentStatus;
    if (status) return fulfillmentLabel(status);
    return order.displayStatus ? ORDER_DISPLAY_STATUS_LABELS[order.displayStatus] : statusLabel('order', order.status);
  };

  const columns: Column<OrderSummary>[] = [
    {
      key: 'orderCode',
      header: 'Mã đơn',
      width: '104px',
      sortable: true,
      render: (order) => <>
        <span className="bold">{order.orderCode}</span>
        {billingFor(order)?.purchaseOrderCode && <div className="muted small">{billingFor(order)?.purchaseOrderCode}</div>}
      </>,
    },
    {
      key: 'retailer',
      header: 'Nhà bán lẻ',
      text: (order) => `${order.retailerCode} ${order.retailerName}`,
      render: (order) => (
        <>
          <div className="strong">{order.retailerName}</div>
          <div className="muted small">{order.retailerCode}</div>
        </>
      ),
    },
    {
      key: 'sales',
      header: 'Người đặt đơn',
      width: '135px',
      text: (order) => salesSearchTextOf(order.createdByUserId),
      render: (order) => (
        <div className="strong" title={salesNameOf(order.createdByUserId)}>
          {salesNameOf(order.createdByUserId)}
        </div>
      ),
    },
    {
      key: 'lines',
      header: 'Đơn hàng',
      width: '95px',
      text: (order) => `${order.lineCount} SKU ${order.totalCartons} thùng`,
      render: (order) => (
        <div style={{ whiteSpace: 'nowrap' }}>
          <div>{order.lineCount} SKU</div>
          <div className="muted small">{order.totalCartons} thùng</div>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Ngày nhận đơn',
      width: '105px',
      sortable: true,
      text: (order) => formatShortDateTime(order.createdAt),
    },
    {
      key: 'source',
      header: 'Nguồn',
      width: '78px',
      render: (order) => (
        <StatusChip
          domain="channel"
          value={order.source === 'Offline' ? 'Offline' : 'Online'}
        />
      ),
    },
    {
      key: 'payment',
      header: 'Thanh toán',
      width: '105px',
      text: paymentText,
      render: (order) => billingFor(order)?.paymentStatus ? <StatusChip value={paymentText(order)} /> : paymentText(order),
    },
    {
      key: 'amount',
      header: 'Giá trị',
      width: '115px',
      align: 'right',
      render: (order) => {
        const summary = billingFor(order);
        if (billing.isLoading) return '…';
        if (billing.isError) return 'Chưa tải được';
        if (summary) {
          if (summary.deliveryAmount != null) return <>
            {formatMoney(summary.deliveryAmount)}
            <div className="muted small">Tổng giá trị DO</div>
          </>;
          const draft = summary.quoteStatus === 'Draft';
          return <>
            {draft ? '—' : formatMoney(summary.quotedAmount)}
            <div className="muted small">{draft ? 'Chưa báo giá' : summary.quoteStatus === 'Accepted' ? 'Báo giá đã chốt' : 'Báo giá'}</div>
          </>;
        }
        return <>
          {formatMoney(order.officialAmount ?? order.indicativeAmount)}
          <div className="muted small">{order.officialAmount == null ? 'dự kiến' : 'chính thức'}</div>
        </>;
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '150px',
      text: statusText,
      render: (order) => (
        <div className="order-status-cell">
          {billingFor(order)?.fulfillmentStatus || order.displayStatus
            ? <StatusChip value={statusText(order)} />
            : <span title="Thông tin nghiệp vụ riêng">{statusText(order)}</span>}
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Phân bổ / giao',
      width: '110px',
      text: (order) => `${statusLabel('allocation', order.allocationResult ?? order.allocationState)} ${order.shipmentCount}`,
      render: (order) => (
        <>
          {statusLabel('allocation', order.allocationResult ?? order.allocationState)}
          <br />
          <span className="muted small">{order.shipmentCount} phần giao</span>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Đơn hàng"
        subtitle="Mở đơn để xem báo giá, lịch giao từng đợt, hóa đơn theo thực nhận và số tiền còn phải thu."
      />

      <OrderListTabs value="orders" />
      {billing.isError && <Callout tone="warn">Chưa tải được giá trị và trạng thái thanh toán. Nhấn “Tải lại” để thử lại.</Callout>}
      <DataTable
        title="Danh sách đơn hàng"
        reloadAction={
          <>
          <Button loading={query.isFetching || billing.isFetching} onClick={() => {
            void query.refetch();
            if (orderIds.length) void billing.refetch();
          }}>
            Tải lại
          </Button></>
        }
        rows={visibleRows}
        loading={query.isLoading || query.isPlaceholderData}
        error={query.isPlaceholderData ? undefined : query.error}
        rowKey={(order) => order.id}
        columns={columns}
        summaryColumns={['orderCode', 'retailer', 'sales', 'createdAt', 'amount', 'status', 'payment']}
        searchPlaceholder="Mã đơn, mã hoặc tên nhà bán lẻ…"
        filterClassName="orders-filter-card"
        onClear={() => {
          setStatusFilter('');
          setSource('');
          setFrom('');
          setTo('');
          sortProps.onChange('createdAt', 'desc');
        }}
        cursor={pagingProps}
        serverSort={{ ...sortProps, ...activeSort, sortableFields: ORDER_SORTABLE_FIELDS }}
        sortSlot={
          <label className="lbl">
            Thời gian
            <SearchSelect searchable={false}
              value={timeSort}
              options={[
                ...(timeSort === 'other' ? [{ value: 'other', label: 'Theo cột khác' }] : []),
                { value: 'newest', label: 'Mới nhất' },
                { value: 'oldest', label: 'Cũ nhất' },
              ]}
              onChange={value => sortProps.onChange('createdAt', value === 'oldest' ? 'asc' : 'desc')}
            />
          </label>
        }
        filterExtra={
          <>
            <label className="lbl">
              Nguồn
              <SearchSelect searchable={false} value={source ?? ''} options={sourceFilterOptions} onChange={setSource} />
            </label>
            <label className="lbl">
              Trạng thái thực hiện
              <SearchSelect searchable={false}
                value={statusFilter}
                options={statusFilterOptions}
                onChange={value => setStatusFilter(value as StatusFilterValue)}
              />
            </label>
            <label className="lbl">
              Từ ngày
              <DateInput
                value={from}
                max={to || undefined}
                onChange={(value) => {
                  setFrom(value);
                  if (value && to && value > to) setTo(value);
                }}
              />
            </label>
            <label className="lbl">
              Đến ngày
              <DateInput
                value={to}
                min={from || undefined}
                onChange={(value) => {
                  setTo(value);
                  if (value && from && value < from) setFrom(value);
                }}
              />
            </label>
          </>
        }
        onRowClick={(order) => navigate(`/orders/${order.id}`)}
      />

    </>
  );
}
