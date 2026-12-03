import { useRestPagination } from '@/shared/pagination';
import { paramName, useStringParam } from '@/shared/router/listState';
import { useNavigate, useParams } from '@/shared/router/compat';
import { Button, Callout, Card, DataTable, Fields, PageHeader, QueryState, Select, Stat, StatusChip, type Column, type FilterDef } from '@/shared/ui';
import { formatInstantDate, formatInstantDateTime, formatNumber, formatPercent, statusLabel, statusLabels } from '@/shared/lib';
import { useActivatePromo, usePausePromo, usePromo, usePromoTargets, usePromoUsage } from '../hooks';
import { promoStatus } from '../status';
import type { ProductOption, RetailerOption } from '../types';
import './promoDetail.css';

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const matches = (search: string, ...values: (string | undefined)[]) =>
  values.some(value => value && normalize(value).includes(normalize(search)));

function optionsFor<T>(label: string, rows: T[] | undefined, value: (row: T) => string, display = value): FilterDef<T> {
  const unique = new Map(rows?.map(row => [value(row), display(row)]));
  return { label, value, options: [...unique].map(([value, label]) => ({ value, label }))
    .sort((a, b) => collator.compare(a.label, b.label)) };
}

function sortRows<T extends { id: string }>(
  rows: T[] | undefined,
  sort: ReturnType<typeof useRestPagination>['sort'],
  fields: Record<string, (row: T) => string | number>,
) {
  const select = sort && Object.prototype.hasOwnProperty.call(fields, sort.field) ? fields[sort.field] : undefined;
  if (!sort || !select) return rows;
  if (!rows) return undefined;
  return [...rows].sort((a, b) => {
    const left = select(a);
    const right = select(b);
    const order = typeof left === 'number' && typeof right === 'number'
      ? left - right : collator.compare(String(left), String(right));
    return order * (sort.direction === 'asc' ? 1 : -1) || collator.compare(a.id, b.id);
  });
}

const productCategory = (row: ProductOption) => row.categoryName || row.categoryCode || '—';
const creditTerm = (row: RetailerOption) => row.creditTermDays == null ? '—'
  : row.creditTermDays > 0 ? row.creditTermDays + ' ngày' : 'Trả trước';
const productSort = { sku: (row: ProductOption) => row.sku, name: (row: ProductOption) => row.name, categoryName: productCategory };
const retailerSort = {
  code: (row: RetailerOption) => row.code,
  name: (row: RetailerOption) => row.name,
  salesGroupCode: (row: RetailerOption) => row.salesGroupCode ?? '',
  creditTermDays: (row: RetailerOption) => row.creditTermDays ?? -1,
};
const orderStatusOptions = [
  { value: '', label: 'Tất cả' },
  ...Object.entries(statusLabels.order).map(([value, label]) => ({ value, label: value === 'Withdrawn' ? 'Đã rút đơn' : label })),
];
const usageSortFields = ['at', 'orderCode', 'retailerName', 'itemName', 'quantity', 'discountAmount'];

export function PromoDetailPage() {
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const query = usePromo(id);
  const { products, categories, retailers } = usePromoTargets(query.data);
  const pause = usePausePromo();
  const activate = useActivatePromo();
  const skuPaging = useRestPagination({ stateKey: 'promoSku', initialSort: { field: 'sku' } });
  const customerPaging = useRestPagination({ stateKey: 'promoCustomers', initialSort: { field: 'code' } });
  const usagePaging = useRestPagination({ stateKey: 'promoUsage', initialSort: { field: 'at', direction: 'desc' } });
  const [orderStatus, setOrderStatus] = useStringParam(paramName('promoUsage', 'status'), {
    resets: [paramName('promoUsage', 'page')],
  });
  const itemOrderStatus = orderStatusOptions.some(option => option.value === orderStatus) ? orderStatus : '';
  const itemSort = usageSortFields.includes(usagePaging.sort?.field ?? '') ? usagePaging.sort?.field : 'at';
  const usageQuery = usePromoUsage(query.data?.code, {
    page: usagePaging.page,
    pageSize: usagePaging.pageSize,
    itemSearch: usagePaging.search || undefined,
    itemOrderStatus: itemOrderStatus || undefined,
    itemSort,
    itemSortDescending: usagePaging.sort?.direction !== 'asc',
  });

  const productFilters = [
    optionsFor('Danh mục', products.data, row => row.categoryCode || productCategory(row), productCategory),
    optionsFor('Trạng thái', products.data, row => row.status, row => statusLabel('product', row.status)),
  ];
  const customerFilters = [
    optionsFor('Nhóm bán hàng', retailers.data, row => row.salesGroupCode || '—'),
    optionsFor('Hạn công nợ', retailers.data, row => String(row.creditTermDays ?? '—'), creditTerm),
    optionsFor('Trạng thái', retailers.data, row => row.status, row => statusLabel('retailer', row.status)),
  ];

  const productColumns: Column<ProductOption>[] = [
    { key: 'sku', header: 'Mã SKU', width: '150px' },
    { key: 'name', header: 'Tên sản phẩm', width: '260px' },
    { key: 'categoryName', header: 'Nhóm hàng', width: '180px', text: productCategory },
    { key: 'unit', header: 'Đơn vị tính', width: '110px', text: p => p.unit || '—' },
    { key: 'status', header: 'Trạng thái', width: '130px', text: p => statusLabel('product', p.status) },
  ];
  const retailerColumns: Column<RetailerOption>[] = [
    { key: 'code', header: 'Mã cửa hàng', width: '150px' },
    { key: 'name', header: 'Tên cửa hàng', width: '230px' },
    { key: 'contactName', header: 'Người liên hệ', width: '170px', text: r => r.contactName || '—' },
    { key: 'phone', header: 'Số điện thoại', width: '140px', text: r => r.phone || '—' },
    { key: 'email', header: 'Email', width: '220px', text: r => r.email || '—' },
    { key: 'address', header: 'Địa chỉ', width: '260px', text: r => r.address || '—' },
    { key: 'salesGroupCode', header: 'Nhóm bán hàng', width: '130px', text: r => r.salesGroupCode || '—' },
    { key: 'creditTermDays', header: 'Hạn công nợ', width: '130px', text: creditTerm },
    { key: 'status', header: 'Trạng thái', width: '140px', text: r => statusLabel('retailer', r.status) },
  ];

  return (
    <QueryState query={query}>
      {(p) => {
        const status = promoStatus(p);
        // Older API responses store per-SKU campaigns as individual single-product promotions.
        // Their threshold is safe to show on that SKU without guessing the original campaign mode.
        const singleSkuScope = !p.campaignMode && p.productIds.length === 1 && p.categoryIds.length === 0;
        const perSku = p.campaignMode === 'PerSku' || singleSkuScope;
        const rules = new Map((p.productRules ?? []).map(rule => [rule.productId, rule]));
        const appliedProductColumns: Column<ProductOption>[] = perSku ? [...productColumns,
          { key: 'minimumQuantity', header: 'Tối thiểu (thùng)', width: '150px', align: 'right',
            text: product => formatNumber(rules.get(product.id)?.minimumQuantity ?? p.minimumQuantity) },
          { key: 'discountPercent', header: 'Phần trăm giảm', width: '110px', align: 'right',
            text: product => formatPercent(rules.get(product.id)?.discountPercent ?? p.discountPercent, 2) },
        ] : productColumns;
        return (
          <div className="promo-detail">
            <PageHeader
              back="/promos"
              title={p.name}
              subtitle={`${p.campaignMode === 'PerSku' ? 'Loại 1 · Điều kiện riêng từng SKU' : singleSkuScope ? 'Điều kiện theo SKU' : 'Loại 2 · Cộng số lượng trong nhóm'} · ${formatInstantDate(p.startAt)} – ${formatInstantDate(p.endAt)}`}
              chips={<StatusChip domain="promotion" value={status} />}
              actions={
                <>
                  {(status === 'Running' || status === 'Scheduled') && <Button variant="danger" loading={pause.isPending} onClick={() => pause.mutate(p.id)}>Tạm dừng</Button>}
                  {status === 'Paused' && <Button variant="primary" loading={activate.isPending} onClick={() => activate.mutate(p.id)}>Kích hoạt lại</Button>}
                </>
              }
            />
            {!p.isActive && status !== 'Ended' && <Callout tone="info">Chương trình đã được lưu và đang tạm dừng. Chọn “Kích hoạt lại” để áp dụng cho đơn mới.</Callout>}
            <Card title="Thông tin chương trình"><Fields cols={3} items={[
              { label: 'Mã chương trình', value: p.code },
              { label: 'Tên chương trình', value: p.name },
              { label: 'Hiệu lực từ', value: formatInstantDate(p.startAt) },
              { label: 'Hiệu lực đến', value: formatInstantDate(p.endAt) },
              { label: 'Ngày tạo', value: formatInstantDate(p.createdAt) },
              { label: 'Cập nhật gần nhất', value: formatInstantDate(p.updatedAt) },
            ]} /></Card>
            {!perSku && <Card title="Loại 2 · Điều kiện chung của nhóm">
              <Fields items={[
                { label: 'Tổng số lượng tối thiểu của nhóm', value: `${p.minimumQuantity} thùng` },
                { label: 'Phần trăm giảm', value: formatPercent(p.discountPercent, 1) },
                { label: 'Loại', value: 'Loại 2 · Theo nhóm sản phẩm' },
              ]} />
            </Card>}
            <Card title={perSku ? 'SKU áp dụng · điều kiện từng sản phẩm' : 'SKU áp dụng'}
              actions={<Button size="sm" loading={products.isFetching} onClick={() => void products.refetch()}>Tải lại sản phẩm</Button>}>
              <DataTable key={p.id} stateKey="promoSku"
                showSortDropdown hideDefaultSortOption
                serverSort={{ ...skuPaging.sortProps, sortableFields: Object.keys(productSort) }}
                onClear={() => skuPaging.setSort('sku', 'asc')}
                filters={productFilters}
                matchesSearch={(row, search) => matches(search, row.sku, row.name, row.categoryCode, row.categoryName)}
                columns={appliedProductColumns} rows={products.error ? undefined : sortRows(products.data, skuPaging.sort, productSort)} loading={products.isLoading} error={products.error}
                rowKey={product => product.id} pageSize={5} searchPlaceholder="Tìm mã SKU, tên sản phẩm hoặc nhóm hàng…"
                emptyText={products.data?.length ? undefined : p.categoryIds.length ? 'Phạm vi SKU được xác định theo các nhóm hàng áp dụng bên dưới.' : 'Chương trình chưa có sản phẩm áp dụng.'} />
            </Card>
            {!!p.categoryIds.length && <Card title="Nhóm hàng áp dụng"
              actions={<Button size="sm" loading={categories.isFetching} onClick={() => void categories.refetch()}>Tải lại nhóm hàng</Button>}>
              <DataTable key={p.id} urlState={false} columns={[
                { key: 'code', header: 'Mã nhóm hàng' }, { key: 'name', header: 'Tên nhóm hàng' },
              ]} rows={categories.error ? undefined : categories.data} loading={categories.isLoading} error={categories.error}
                rowKey={category => category.id} pageSize={5} searchPlaceholder="Tìm mã hoặc tên nhóm hàng…" />
            </Card>}
            <Card title="Khách hàng được hưởng ưu đãi"
              actions={<Button size="sm" loading={retailers.isFetching} onClick={() => void retailers.refetch()}>Tải lại khách hàng</Button>}>
              {!p.retailerIds.length && <Callout tone="info">Áp dụng cho tất cả cửa hàng đủ điều kiện. Bảng hiển thị các cửa hàng đang hoạt động hiện tại.</Callout>}
              <DataTable key={p.id} stateKey="promoCustomers"
                showSortDropdown hideDefaultSortOption
                serverSort={{ ...customerPaging.sortProps, sortableFields: Object.keys(retailerSort) }}
                onClear={() => customerPaging.setSort('code', 'asc')}
                filters={customerFilters}
                matchesSearch={(row, search) => matches(search, row.code, row.name, row.contactName, row.phone, row.email, row.address)}
                columns={retailerColumns} rows={retailers.error ? undefined : sortRows(retailers.data, customerPaging.sort, retailerSort)} loading={retailers.isLoading} error={retailers.error}
                rowKey={retailer => retailer.id} pageSize={5} searchPlaceholder="Tìm mã, tên, liên hệ, điện thoại, email hoặc địa chỉ…"
                emptyText={retailers.data?.length ? undefined : p.retailerIds.length ? 'Không có dữ liệu khách hàng áp dụng.' : 'Chưa có cửa hàng đang hoạt động.'} />
            </Card>
            <Card
              title="Đơn hàng đã sử dụng & Hiệu quả khuyến mãi"
              actions={
                <Button
                  size="sm"
                  onClick={() => navigate(`/reports?kind=promotions&program=${encodeURIComponent(p.code)}`)}
                >
                  Mở báo cáo đầy đủ
                </Button>
              }
            >
              {usageQuery.data && (
                <div className="stats-grid promo-usage-stats" aria-label="Thống kê toàn chương trình">
                  <Stat label="Số đơn hàng áp dụng" value={formatNumber(usageQuery.data.summary.appliedOrderCount)} />
                  <Stat label="Tổng giá trị khuyến mãi đã dùng" value={formatNumber(usageQuery.data.summary.totalDiscountAmount) + ' VND'} />
                  <Stat label="Tổng sản lượng tiêu thụ" value={formatNumber(usageQuery.data.summary.totalQuantity) + ' thùng'} />
                </div>
              )}
              <DataTable
                stateKey="promoUsage"
                rows={usageQuery.data?.items}
                rowKey={row => row.id}
                loading={usageQuery.isLoading}
                error={usageQuery.error}
                excelFileName={null}
                server={{ ...usagePaging.pagingProps, total: usageQuery.data?.totalCount ?? 0 }}
                showSortDropdown hideDefaultSortOption
                serverSort={{ ...usagePaging.sortProps, sortableFields: usageSortFields }}
                searchPlaceholder="Tìm mã đơn, nhà bán lẻ, mã SKU hoặc tên sản phẩm…"
                emptyText={usageQuery.data?.summary.appliedOrderCount
                  ? 'Không có đơn hàng phù hợp bộ lọc.'
                  : 'Chưa có đơn hàng nào áp dụng chương trình khuyến mãi này.'}
                filterExtra={
                  <label className="lbl">Trạng thái đơn hàng
                    <Select value={itemOrderStatus} options={orderStatusOptions} onChange={event => setOrderStatus(event.target.value)} />
                  </label>
                }
                onClear={() => {
                  setOrderStatus('');
                  usagePaging.setSort('at', 'desc');
                }}
                columns={[
                  { key: 'at', header: 'Thời gian', text: row => formatInstantDateTime(row.at) },
                  {
                    key: 'orderCode',
                    header: 'Đơn hàng',
                    render: row => row.orderId
                      ? <Button size="sm" onClick={() => navigate('/orders/' + row.orderId)}>{row.orderCode || row.orderId}</Button>
                      : row.orderCode || '—',
                  },
                  { key: 'retailerName', header: 'Nhà bán lẻ', text: row => row.retailerName || row.retailerCode },
                  { key: 'itemName', header: 'Sản phẩm', text: row => row.itemName + ' (' + row.itemCode + ')' },
                  { key: 'quantity', header: 'Số lượng', align: 'right', text: row => formatNumber(row.quantity) },
                  { key: 'discountAmount', header: 'Tiền giảm', align: 'right', text: row => formatNumber(row.discountAmount) + ' VND' },
                  { key: 'status', header: 'Trạng thái', render: row => <StatusChip domain="order" value={row.status} /> },
                ]}
              />
            </Card>
          </div>
        );
      }}
    </QueryState>
  );
}
