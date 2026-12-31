import { Download, RotateCcw } from 'lucide-react';
import { useRememberedFilters } from '@/shared/hooks/useRememberedFilters';
import { PagedRows } from '@/shared/pagination/components/PagedRows';
import { listWarehouseOptions } from '@/shared/api/directoryReads';
import { hasOperation } from '@/shared/auth/permissions';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHistory } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { graphql } from '@/shared/api/graphql';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { AdvancedFilterCard, Button, Callout, Card, Chip, DateInput, EmptyState, Fields, Input, Modal, PageHeader, QueryState, Stat, SearchSelect } from '@/shared/ui';
import { formatDate, formatNumber } from '@/shared/lib';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { downloadExcel } from '@/shared/lib/excel';
import { defaultDashboardDates } from '@/features/dashboard/dashboardModel';
import { canAccessReport } from '@/features/reports/reportLayout';
import { useWarehouseReportRegions } from '@/features/reports/reportShared';
import {
  DEFAULT_TOP,
  GROUP_LABELS,
  MAX_WAREHOUSES,
  METRICS,
  TOP_OPTIONS,
  buildSkuComparisons,
  buildWarehouseChartData,
  buildWarehouseHealth,
  keepSelectable,
  nextSort,
  rangeError,
  selectableWarehouses,
  sortProducts,
  warehouseReportSheets,
  type MetricGroup,
  type MetricSort,
  type SkuComparisonRow,
  type WarehouseHealthStatus,
  type WarehouseOption,
  type WarehouseReport,
  type WarehouseReportFilters,
  type WarehouseReportProductStock,
  type WarehouseReportWarehouse,
} from './warehouseReportModel';
import './warehouseReport.css';

const loadReport = async (filters: WarehouseReportFilters): Promise<WarehouseReport> => {
    const data = await graphql<{ warehouseLogistics: WarehouseReport }>(`
      query WarehouseLogistics($query: WarehouseLogisticsReportQueryInput!) {
        warehouseLogistics(query: $query) {
          fromDate toDate regionId top
          topProducts {
            productId sku name rank soldQuantity
          }
          warehouses {
            id code name regionId regionName driverCount vehicleCount
            products {
              productId sku name rank onHand valid nearExpiry expired locked disposed factoryReceipt
              transferReceipt salesIssue transferIssue disposedInPeriod
            }
          }
        }
      }
    `, { query: { ...filters, regionId: filters.regionId || undefined } });
    return data.warehouseLogistics;
  };
const DEFAULT_PICKED_WAREHOUSES = 8;

const HEALTH_BADGE: Record<WarehouseHealthStatus, { label: string; tone: 'danger' | 'warn' | 'success' | 'neutral' }> = {
  shortage: { label: 'Thiếu hàng · Bán chạy', tone: 'danger' },
  overstock: { label: 'Dư hàng · Bán chậm', tone: 'warn' },
  balanced: { label: 'Cân đối', tone: 'success' },
  idle: { label: 'Chưa phát sinh', tone: 'neutral' },
};

function Qty({ value, tone }: { value: number; tone: string }) {
  return <span className={`wr-qty wr-${tone}${value ? '' : ' wr-zero'}`}>{formatNumber(value)}</span>;
}

export function WarehouseReportPage() {
  const { user } = useAuth();
  const history = useHistory();
  const canCreateTransfer = hasOperation(user, 'api:WarehouseDocuments.CreateRequest');

  const [filters, setFilters, clearFilters] = useRememberedFilters<WarehouseReportFilters>(user?.id, 'warehouse-report', () => ({
    ...defaultDashboardDates(),
    regionId: '',
    top: DEFAULT_TOP,
    warehouseIds: [],
  }));
  const [initializedPick, setInitializedPick] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [warehouseSearch, setWarehouseSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [activeTab, setActiveTab] = useState<'overview' | 'compare' | 'detail'>('overview');
  const [detailWarehouseId, setDetailWarehouseId] = useState('');
  const [sort, setSort] = useState<MetricSort>(null);
  const [selectedSkuRow, setSelectedSkuRow] = useState<SkuComparisonRow | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ warehouse: WarehouseReportWarehouse; product: WarehouseReportProductStock } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const invalid = rangeError(filters.fromDate, filters.toDate);
  const regions = useWarehouseReportRegions(user);
  const warehouseList = useQuery({
    queryKey: ['warehouse-report-warehouses', user?.id],
    queryFn: () => listWarehouseOptions<WarehouseOption>(),
    enabled: !!user,
  });

  const scopedWarehouses = (warehouseList.data ?? []).filter((w) => {
    if (user?.role !== 'WarehouseKeeper') return true;
    const wIds = user.scope?.warehouseIds ?? [];
    const rIds = user.scope?.regionIds ?? [];
    if (wIds.length === 0 && rIds.length === 0) return false;
    return wIds.includes(w.id) || rIds.includes(w.regionId);
  });
  const options = selectableWarehouses(scopedWarehouses, filters.regionId);
  const warehouseSearchTerm = warehouseSearch.trim().toLocaleLowerCase('vi');
  const matchingWarehouses = options.filter(w => `${w.name} ${w.code}`.toLocaleLowerCase('vi').includes(warehouseSearchTerm));
  const picked = filters.warehouseIds ?? [];

  useEffect(() => {
    if (!initializedPick && picked.length === 0 && options.length > 0) {
      setFilters((f) => ({ ...f, warehouseIds: options.slice(0, DEFAULT_PICKED_WAREHOUSES).map((w) => w.id) }));
      setInitializedPick(true);
    }
  }, [initializedPick, options, picked.length, setFilters]);

  const togglePicked = (id: string) =>
    setFilters((f) => {
      const ids = f.warehouseIds ?? [];
      return { ...f, warehouseIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, MAX_WAREHOUSES) };
    });

  const report = useQuery({
    queryKey: ['warehouse-logistics-report', user?.id, filters],
    queryFn: () => loadReport(filters),
    enabled: !invalid && !!user && picked.length > 0,
  });

  async function exportExcel() {
    if (!report.data) return;
    setExporting(true);
    setExportError('');
    try {
      const sheets = warehouseReportSheets(report.data, {
        regionName: regions.data?.find((r) => r.id === filters.regionId)?.name,
        sort,
        exportedAt: formatInstantDateTime(new Date().toISOString()),
      });
      await downloadExcel(`bao-cao-kho-van-${filters.fromDate}-${filters.toDate}.xlsx`, sheets);
    } catch (error) {
      setExportError(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  const reportActions = <>
    <Button onClick={() => void report.refetch()} loading={report.isFetching} disabled={!!invalid || picked.length === 0}>
      Tải lại
    </Button>
    <Button disabled={!!invalid || !report.data || report.isFetching} loading={exporting} onClick={() => void exportExcel()}>
      {!exporting && <Download size={16} aria-hidden />} Xuất Excel
    </Button>
    {canCreateTransfer && (
      <Button variant="primary" onClick={() => history.push('/warehouse-transfers/new')}>
        Tạo phiếu điều chuyển
      </Button>
    )}
  </>;

  return (
    <>
      <PageHeader
        title="Báo cáo kho vận"
        actions={
          <div className="wr-chips">
            {canAccessReport('inventory-risk', user) && <Button onClick={() => history.push('/reports?kind=inventory-risk')}>
              Rủi ro &amp; Cận hạn
            </Button>}
            {canAccessReport('fulfillment', user) && <Button onClick={() => history.push('/reports?kind=fulfillment')}>
              SLA Giao nhận
            </Button>}
          </div>
        }
      />
      {exportError && <Callout tone="danger">{exportError}</Callout>}

      <AdvancedFilterCard className="wr-filters">
        <label className="lbl">
          Từ ngày
          <DateInput required value={filters.fromDate} onChange={(fromDate) => setFilters((f) => ({ ...f, fromDate }))} />
        </label>
        <label className="lbl">
          Đến ngày
          <DateInput required min={filters.fromDate} value={filters.toDate} onChange={(toDate) => setFilters((f) => ({ ...f, toDate }))} />
        </label>
        <label className="lbl">
          Khu vực
          <SearchSelect
            placeholder="Gõ để tìm…"
            value={filters.regionId}
            options={[{ value: '', label: 'Tất cả khu vực' }, ...(regions.data ?? []).map((r) => ({ value: r.id, label: r.name }))]}
            onChange={(regionId) => {
              const nextOptions = selectableWarehouses(scopedWarehouses, regionId);
              const kept = keepSelectable(filters.warehouseIds ?? [], nextOptions);
              setFilters((f) => ({
                ...f,
                regionId,
                warehouseIds: kept.length > 0 ? kept : nextOptions.slice(0, DEFAULT_PICKED_WAREHOUSES).map((w) => w.id),
              }));
            }}
          />
        </label>
        <label className="lbl">
          So sánh SKU
          <SearchSelect placeholder="Gõ để tìm…" value={selectedProductId} onChange={setSelectedProductId}
            options={[{ value: '', label: 'Tất cả SKU đang hiển thị' }, ...(report.data?.topProducts ?? []).map((p) => ({ value: p.productId, label: `${p.sku} · ${p.name}` }))]} />
        </label>
        <label className="lbl">
          Phạm vi SKU
          <SearchSelect
            placeholder="Gõ để tìm…"
            value={filters.allSkus ? 'all' : String(filters.top)}
            options={[...TOP_OPTIONS.map((n) => ({ value: String(n), label: `Top ${n} bán chạy` })), { value: 'all', label: 'Tất cả SKU có tồn / biến động' }]}
            onChange={(v) => {
              // Typing clears the value to ''; keep the current scope until an option is picked.
              if (!v) return;
              setFilters((f) => (v === 'all' ? { ...f, allSkus: true } : { ...f, allSkus: false, top: Number(v) }));
            }}
          />
        </label>
        <div className="wr-filter-actions">
          <Button onClick={() => setPickerOpen(true)} disabled={options.length === 0}>
            Chọn kho ({formatNumber(picked.length)}/{formatNumber(options.length)})
          </Button>
          <Button onClick={() => { clearFilters(); setInitializedPick(false); setSelectedProductId(''); }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
        </div>
      </AdvancedFilterCard>

      {regions.isError && (
        <Callout tone="danger">
          Không tải được danh sách khu vực.{'\n'}{errorMessage(regions.error)} <Button size="sm" onClick={() => void regions.refetch()}>Thử lại</Button>
        </Callout>
      )}

      {invalid ? (
        <Callout tone="danger">{invalid}</Callout>
      ) : picked.length === 0 ? (
        <EmptyState
          title="Chưa chọn kho hiển thị."
          description="Nhấn nút “Chọn kho” trên thanh lọc để chọn các kho cần so sánh."
          action={<Button variant="primary" onClick={() => setPickerOpen(true)}>Chọn kho ngay</Button>}
        />
      ) : (
        <QueryState query={report}>
          {(data) => {
            const comparisons = buildSkuComparisons(data);
            const filteredComparisons = selectedProductId ? comparisons.filter((c) => c.productId === selectedProductId) : comparisons;
            const warehouseHealth = buildWarehouseHealth(data, selectedProductId || undefined);
            const warehouseChartData = buildWarehouseChartData(data, selectedProductId || undefined);
            const skuChartData = comparisons.slice(0, 10).map((c) => ({
              sku: c.sku,
              name: c.name,
              totalValid: c.totalValid,
              totalNearExpiry: c.totalNearExpiry,
              totalSales: c.totalSales,
            }));
            const totalValid = filteredComparisons.reduce((s, c) => s + c.totalValid, 0);
            const totalNear = filteredComparisons.reduce((s, c) => s + c.totalNearExpiry, 0);
            const totalSales = filteredComparisons.reduce((s, c) => s + c.totalSales, 0);
            const transferOpportunities = filteredComparisons.filter((c) => c.transferSuggestion !== null).length;
            const shortageCount = warehouseHealth.filter((w) => w.status === 'shortage').length;
            const overstockCount = warehouseHealth.filter((w) => w.status === 'overstock').length;

            const detailRows = data.warehouses
              .filter((w) => !detailWarehouseId || w.id === detailWarehouseId)
              .flatMap((w) =>
                sortProducts(
                  selectedProductId ? w.products.filter((p) => p.productId === selectedProductId) : w.products,
                  sort,
                ).map((p) => ({ warehouse: w, product: p })),
              );

            return (
              <>
                <p className="muted small wr-scope">
                  {formatNumber(data.warehouses.length)} kho · {selectedProductId
                    ? comparisons.find(item => item.productId === selectedProductId)?.sku
                    : filters.allSkus ? 'Tất cả SKU' : `Top ${data.top} SKU`}
                  {' · Đơn vị thùng. Số tồn tại thời điểm lập báo cáo, số xuất bán theo kỳ đã chọn.'}
                </p>
                <div className="wr-summary">
                  <Stat label="Tổng tồn khả dụng (Còn hạn)" value={formatNumber(totalValid)} note={totalNear > 0 ? `Cận hạn cần đẩy: ${formatNumber(totalNear)}` : undefined} />
                  <Stat label="Tổng xuất bán trong kỳ" value={formatNumber(totalSales)} />
                  <Stat label="Kho thiếu hàng / Bán chạy" value={formatNumber(shortageCount)} color={shortageCount > 0 ? 'var(--c-danger)' : undefined} note="Ngày tồn ước tính ≤ 7 ngày" />
                  <Stat label="Kho dư hàng / Gợi ý điều chuyển" value={`${formatNumber(overstockCount)} kho · ${formatNumber(transferOpportunities)} SKU`} color={overstockCount > 0 ? 'var(--c-warn)' : undefined} />
                </div>

                <div className="wr-charts">
                  <Card
                    title={
                      <h2 className="sec">
                        So sánh Tồn kho vs. Xuất bán theo Kho
                        {selectedProductId ? ` (${comparisons.find((c) => c.productId === selectedProductId)?.sku ?? ''})` : ''}
                      </h2>
                    }
                    actions={<Chip tone="neutral">{formatNumber(warehouseChartData.length)} kho</Chip>}
                  >
                    <div className="wr-chart-box">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={warehouseChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                          <CartesianGrid vertical={false} stroke="var(--c-border-soft)" strokeDasharray="4 4" />
                          <XAxis dataKey="code" stroke="var(--c-muted)" tickLine={false} axisLine={false} />
                          <YAxis width={56} stroke="var(--c-muted)" tickLine={false} axisLine={false} />
                          <Tooltip formatter={(value) => formatNumber(Number(value ?? 0))} />
                          <Legend />
                          <Bar dataKey="valid" name="Tồn còn hạn" fill="var(--c-success)" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="nearExpiry" name="Tồn cận hạn" fill="var(--c-chart-3)" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="salesIssue" name="Xuất bán trong kỳ" fill="var(--c-violet)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>

                  <Card
                    title={<h2 className="sec">Top SKU Tồn kho vs. Bán chạy</h2>}
                    actions={<Chip tone="info">{formatNumber(skuChartData.length)} SKU</Chip>}
                  >
                    <div className="wr-chart-box">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={skuChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                          <CartesianGrid vertical={false} stroke="var(--c-border-soft)" strokeDasharray="4 4" />
                          <XAxis dataKey="sku" stroke="var(--c-muted)" tickLine={false} axisLine={false} />
                          <YAxis width={56} stroke="var(--c-muted)" tickLine={false} axisLine={false} />
                          <Tooltip formatter={(value) => formatNumber(Number(value ?? 0))} />
                          <Legend />
                          <Bar dataKey="totalValid" name="Tổng tồn còn hạn" fill="var(--c-success)" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="totalSales" name="Tổng xuất bán" fill="var(--c-violet)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                </div>

                <div className="wr-tabs" role="tablist" aria-label="Chế độ xem bảng báo cáo">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'overview'}
                    className={`wr-tab${activeTab === 'overview' ? ' active' : ''}`}
                    onClick={() => setActiveTab('overview')}
                  >
                    Xếp hạng Kho: Dư / Thiếu · Bán chạy / Bán ế ({formatNumber(warehouseHealth.length)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'compare'}
                    className={`wr-tab${activeTab === 'compare' ? ' active' : ''}`}
                    onClick={() => setActiveTab('compare')}
                  >
                    So sánh SKU × Kho &amp; Điều chuyển ({formatNumber(filteredComparisons.length)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'detail'}
                    className={`wr-tab${activeTab === 'detail' ? ' active' : ''}`}
                    onClick={() => setActiveTab('detail')}
                  >
                    Bảng chi tiết Kho × SKU ({formatNumber(detailRows.length)})
                  </button>
                </div>

                {activeTab === 'overview' ? (
                  <Card
                    flush
                    title={<h2 className="sec">Phân tích hiệu suất kho (Dư / Thiếu · Bán chạy / Bán ế)</h2>}
                    actions={<div className="row-wrap">
                      {selectedProductId && <Button onClick={() => setSelectedProductId('')}>Xem tất cả SKU</Button>}
                      {reportActions}
                    </div>}
                  >
                    {warehouseHealth.length === 0 ? (
                      <EmptyState title="Chưa có dữ liệu kho trong kỳ đã chọn." />
                    ) : (
                      <PagedRows rows={warehouseHealth}>{pageRows => (
<div tabIndex={0} role="region" aria-labelledby="wr-health-caption" className="wr-table-wrap">
                        <table className="tbl compact wr-grid">
                          <caption id="wr-health-caption" className="wr-sr-only">
                            Bảng xếp hạng tình trạng tồn kho và sức bán theo từng kho
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Kho</th>
                              <th scope="col">Tình trạng</th>
                              <th scope="col" className="wr-right">Tồn khả dụng</th>
                              <th scope="col" className="wr-right">Xuất bán</th>
                              <th scope="col" className="wr-right">Tiêu thụ</th>
                              <th scope="col" className="wr-right">Ngày tồn</th>
                              <th scope="col">SKU bán chạy nhất</th>
                              <th scope="col">SKU bán ế / tồn nhiều nhất</th>
                              <th scope="col">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map((row) => {
                              const badge = HEALTH_BADGE[row.status];
                              return (
                                <tr key={row.warehouse.id}>
                                  <th scope="row">
                                    <span className="bold">{row.warehouse.code}</span>
                                    <div className="muted small">{row.warehouse.name}</div>
                                  </th>
                                  <td><Chip tone={badge.tone}>{badge.label}</Chip></td>
                                  <td className="wr-right">
                                    <div className="wr-chips" style={{ justifyContent: 'flex-end' }}>
                                      <Qty value={row.valid} tone="valid" />
                                      {row.nearExpiry > 0 && <Qty value={row.nearExpiry} tone="near" />}
                                    </div>
                                  </td>
                                  <td className="wr-right"><Qty value={row.salesIssue} tone="out-sales" /></td>
                                  <td className="wr-right">
                                    <div className="wr-velocity-bar">
                                      <div className="wr-velocity-track" aria-hidden>
                                        <div className="wr-velocity-fill" style={{ width: `${row.sellThroughRate}%` }} />
                                      </div>
                                      <span className="small bold">{row.sellThroughRate}%</span>
                                    </div>
                                  </td>
                                  <td className="wr-right">
                                    {row.daysOfSupply !== null ? (
                                      <span className={row.daysOfSupply <= 7 ? 'bold' : undefined}>
                                        {formatNumber(row.daysOfSupply)} ngày
                                      </span>
                                    ) : row.available > 0 ? (
                                      <span className="muted small">Tồn đọng</span>
                                    ) : (
                                      <span className="muted">—</span>
                                    )}
                                  </td>
                                  <td>
                                    {row.topSellingSku ? (
                                      <div className="wr-cell-stack">
                                        <span className="bold">{row.topSellingSku.sku}</span>
                                        <span className="muted small">{row.topSellingSku.name} · bán {formatNumber(row.topSellingSku.salesIssue)}</span>
                                      </div>
                                    ) : (
                                      <span className="muted small">Chưa có bán</span>
                                    )}
                                  </td>
                                  <td>
                                    {row.slowestSku ? (
                                      <div className="wr-cell-stack">
                                        <span className="bold">{row.slowestSku.sku}</span>
                                        <span className="muted small">
                                          tồn {formatNumber(row.slowestSku.valid + row.slowestSku.nearExpiry)} · {row.slowestSku.salesIssue === 0 ? 'chưa bán' : `bán ${formatNumber(row.slowestSku.salesIssue)}`}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="muted small">Không có tồn đọng</span>
                                    )}
                                  </td>
                                  <td>
                                    <Button
                                      size="sm"
                                      onClick={() => {
                                        setDetailWarehouseId(row.warehouse.id);
                                        setActiveTab('detail');
                                      }}
                                    >
                                      Xem SKU
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
)}</PagedRows>
                    )}
                  </Card>
                ) : activeTab === 'compare' ? (
                  <Card
                    flush
                    title={<h2 className="sec">So sánh tồn kho &amp; sức bán theo SKU để điều chuyển</h2>}
                    actions={<div className="row-wrap">
                      {selectedProductId && <Button onClick={() => setSelectedProductId('')}>Xem tất cả SKU</Button>}
                      {reportActions}
                    </div>}
                  >
                    {filteredComparisons.length === 0 ? (
                      <EmptyState title="Chưa có dữ liệu SKU trong kỳ đã chọn." />
                    ) : (
                      <PagedRows rows={filteredComparisons}>{pageRows => (
<div tabIndex={0} role="region" aria-labelledby="wr-compare-caption" className="wr-table-wrap">
                        <table className="tbl compact wr-grid">
                          <caption id="wr-compare-caption" className="wr-sr-only">
                            So sánh tồn kho và sức bán theo từng SKU giữa các kho
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col" className="wr-center">#</th>
                              <th scope="col">SKU · Sản phẩm</th>
                              <th scope="col">Kho dư / tồn nhiều nhất</th>
                              <th scope="col">Kho bán ế nhất</th>
                              <th scope="col">Kho bán chạy nhất</th>
                              <th scope="col">Gợi ý điều chuyển</th>
                              <th scope="col">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map((row) => (
                              <tr key={row.productId}>
                                <td className="wr-center">{row.rank}</td>
                                <th scope="row" className="wr-product" title={`${row.sku} · ${row.name}`}>
                                  <span className="bold">{row.sku}</span>
                                  <span className="muted small">{row.name}</span>
                                </th>
                                <td>
                                  {row.highestStock ? (
                                    <div className="wr-cell-stack">
                                      <span className="bold">{row.highestStock.code} · {row.highestStock.name}</span>
                                      <div className="wr-chips">
                                        <Qty value={row.highestStock.valid} tone="valid" />
                                        {row.highestStock.nearExpiry > 0 && <Qty value={row.highestStock.nearExpiry} tone="near" />}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="muted">Không có tồn</span>
                                  )}
                                </td>
                                <td>
                                  {row.slowestStock ? (
                                    <div className="wr-cell-stack">
                                      <span className="bold">{row.slowestStock.code} · {row.slowestStock.name}</span>
                                      <span className="muted small">
                                        tồn {formatNumber(row.slowestStock.valid + row.slowestStock.nearExpiry)} · {row.slowestStock.salesIssue === 0 ? 'chưa bán' : `bán ${formatNumber(row.slowestStock.salesIssue)}`}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="muted">—</span>
                                  )}
                                </td>
                                <td>
                                  {row.topSales ? (
                                    <div className="wr-cell-stack">
                                      <span className="bold">{row.topSales.code} · {row.topSales.name}</span>
                                      <div className="wr-chips">
                                        <Qty value={row.topSales.salesIssue} tone="out-sales" />
                                        <span className="muted small">(tồn: {formatNumber(row.topSales.valid)})</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="muted">Chưa có xuất bán</span>
                                  )}
                                </td>
                                <td>
                                  {row.transferSuggestion ? (
                                    <span className="wr-transfer-pill">
                                      {row.transferSuggestion.fromCode} → {row.transferSuggestion.toCode}
                                    </span>
                                  ) : (
                                    <span className="muted small">Cân đối</span>
                                  )}
                                </td>
                                <td>
                                  <div className="wr-chips">
                                    <Button size="sm" onClick={() => setSelectedSkuRow(row)}>So sánh kho</Button>
                                    {canCreateTransfer && row.transferSuggestion && (
                                      <Button size="sm" variant="primary" onClick={() => history.push('/warehouse-transfers/new')}>
                                        Điều chuyển
                                      </Button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
)}</PagedRows>
                    )}
                  </Card>
                ) : (
                  <Card
                    flush
                    title={<h2 className="sec">Chi tiết tồn kho &amp; xuất nhập theo Kho</h2>}
                    actions={
                      <div className="wr-card-actions">
                        <div className="wr-header-select">
                          <SearchSelect
                            ariaLabel="Lọc theo kho"
                            placeholder="Gõ để tìm…"
                            value={detailWarehouseId}
                            onChange={setDetailWarehouseId}
                            options={[{ value: '', label: `Tất cả kho đã chọn (${data.warehouses.length})` }, ...data.warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))]}
                          />
                        </div>
                        {reportActions}
                      </div>
                    }
                  >
                    {detailRows.length === 0 ? (
                      <EmptyState title="Chưa có dữ liệu tồn kho hoặc xuất nhập." />
                    ) : (
                      <PagedRows rows={detailRows}>{pageRows => (
<div tabIndex={0} role="region" aria-labelledby="wr-detail-caption" className="wr-table-wrap">
                        <table className="tbl compact wr-grid">
                          <caption id="wr-detail-caption" className="wr-sr-only">
                            Chi tiết tồn kho và xuất nhập theo từng kho và SKU
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col" rowSpan={2}>Kho</th>
                              <th scope="col" rowSpan={2}>SKU · Sản phẩm</th>
                              {(Object.keys(GROUP_LABELS) as MetricGroup[]).map((group) => (
                                <th key={group} scope="colgroup" colSpan={METRICS.filter((m) => m.group === group).length} className={`wr-center wr-group wr-group-${group}`}>
                                  {GROUP_LABELS[group]}
                                </th>
                              ))}
                            </tr>
                            <tr>
                              {METRICS.map((m) => {
                                const active = sort?.key === m.key ? sort.dir : null;
                                return (
                                  <th
                                    key={m.key}
                                    scope="col"
                                    className="wr-right"
                                    aria-sort={active === 'desc' ? 'descending' : active === 'asc' ? 'ascending' : undefined}
                                  >
                                    <button
                                      type="button"
                                      className={`wr-sort${active ? ' active' : ''}`}
                                      title={`${m.hint}. Nhấn để sắp xếp`}
                                      onClick={() => setSort((s) => nextSort(s, m.key))}
                                    >
                                      {m.short}
                                      <span className="wr-sort-icon" aria-hidden="true">{active === 'desc' ? '▼' : active === 'asc' ? '▲' : '↕'}</span>
                                    </button>
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map(({ warehouse, product }) => (
                              <tr key={`${warehouse.id}-${product.productId}`} className="clickable" onClick={() => setSelectedCell({ warehouse, product })}>
                                <th scope="row">
                                  <span className="bold">{warehouse.code}</span>
                                  <div className="muted small">{warehouse.name}</div>
                                </th>
                                <td className="wr-product" title={`${product.sku} · ${product.name}`}>
                                  <span className="bold">{product.sku}</span>
                                  <span className="muted small">{product.name}</span>
                                </td>
                                {METRICS.map((m) => (
                                  <td key={m.key} className="wr-right"><Qty value={product[m.key]} tone={m.tone} /></td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
)}</PagedRows>
                    )}
                  </Card>
                )}
              </>
            );
          }}
        </QueryState>
      )}

      <Modal
        open={pickerOpen}
        width={760}
        title={`Chọn kho so sánh · Đã chọn ${formatNumber(picked.length)} / ${formatNumber(options.length)}`}
        onClose={() => setPickerOpen(false)}
        footer={
          <div className="wr-chips">
            <Button size="sm" disabled={options.length === 0} onClick={() => setFilters((f) => ({ ...f, warehouseIds: options.slice(0, MAX_WAREHOUSES).map((w) => w.id) }))}>
              Chọn tất cả
            </Button>
            <Button size="sm" disabled={picked.length === 0} onClick={() => setFilters((f) => ({ ...f, warehouseIds: [] }))}>
              Bỏ chọn
            </Button>
            <Button variant="primary" onClick={() => setPickerOpen(false)}>Xong</Button>
          </div>
        }
      >
        <label className="lbl">Tìm kho
          <Input value={warehouseSearch} onChange={event => setWarehouseSearch(event.target.value)} placeholder="Tên hoặc mã kho" />
        </label>
        <QueryState query={warehouseList}>
          {() => options.length === 0 ? (
            <p className="muted">Không có kho đang hoạt động trong khu vực đã chọn.</p>
          ) : (
            <div className="wr-picker" role="group" aria-label="Chọn kho hiển thị">
              {!matchingWarehouses.length && <p className="muted">Không tìm thấy kho phù hợp.</p>}
              {matchingWarehouses.map((w) => {
                const on = picked.includes(w.id);
                return (
                  <label key={w.id} className={`wr-pick${on ? ' on' : ''}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && picked.length >= MAX_WAREHOUSES}
                      onChange={() => togglePicked(w.id)}
                    />
                    <span><b>{w.code}</b> · {w.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </QueryState>
      </Modal>

      <Modal
        open={!!selectedSkuRow}
        width={820}
        title={selectedSkuRow ? `So sánh các kho · ${selectedSkuRow.sku} · ${selectedSkuRow.name}` : ''}
        subtitle={`${formatDate(filters.fromDate)} – ${formatDate(filters.toDate)}`}
        onClose={() => setSelectedSkuRow(null)}
        footer={
          <div className="wr-chips">
            {canCreateTransfer && selectedSkuRow?.transferSuggestion && (
              <Button variant="primary" onClick={() => history.push('/warehouse-transfers/new')}>
                Tạo phiếu điều chuyển ({selectedSkuRow.transferSuggestion.fromCode} → {selectedSkuRow.transferSuggestion.toCode})
              </Button>
            )}
            <Button onClick={() => setSelectedSkuRow(null)} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>
          </div>
        }
      >
        {selectedSkuRow && (
          <PagedRows rows={selectedSkuRow.slices}>{pageRows => (
<table className="tbl compact">
            <thead>
              <tr>
                <th>Kho</th>
                <th className="wr-right">Còn hạn</th>
                <th className="wr-right">Cận hạn</th>
                <th className="wr-right">Xuất bán</th>
                <th className="wr-right">Nhập nhà máy</th>
                <th className="wr-right">Tồn vật lý</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((s) => (
                <tr key={s.warehouseId}>
                  <td><b>{s.code}</b> · {s.name}</td>
                  <td className="wr-right"><Qty value={s.valid} tone="valid" /></td>
                  <td className="wr-right"><Qty value={s.nearExpiry} tone="near" /></td>
                  <td className="wr-right"><Qty value={s.salesIssue} tone="out-sales" /></td>
                  <td className="wr-right"><Qty value={s.product.factoryReceipt} tone="in-factory" /></td>
                  <td className="wr-right">{formatNumber(s.onHand)}</td>
                </tr>
              ))}
            </tbody>
          </table>
)}</PagedRows>
        )}
      </Modal>

      <Modal
        open={!!selectedCell}
        width={760}
        title={selectedCell ? `${selectedCell.product.sku} · ${selectedCell.product.name}` : ''}
        subtitle={selectedCell ? `${selectedCell.warehouse.code} · ${selectedCell.warehouse.name} · ${formatDate(filters.fromDate)} – ${formatDate(filters.toDate)}` : undefined}
        onClose={() => setSelectedCell(null)}
        footer={<Button onClick={() => setSelectedCell(null)} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>}
      >
        {selectedCell && (
          <div className="stack" style={{ gap: 16 }}>
            <Fields
              cols={3}
              items={[
                { label: 'Hạng bán chạy', value: `#${selectedCell.product.rank}` },
                { label: 'Tồn vật lý hiện tại', value: formatNumber(selectedCell.product.onHand) },
                { label: 'Tiêu hủy trong kỳ', value: formatNumber(selectedCell.product.disposedInPeriod ?? 0) },
                { label: 'Khu vực', value: selectedCell.warehouse.regionName || '—' },
              ]}
            />
            <div className="wr-chips">
              <Chip tone="info">{formatNumber(selectedCell.warehouse.driverCount)} tài xế</Chip>
              <Chip tone="info">{formatNumber(selectedCell.warehouse.vehicleCount)} xe</Chip>
            </div>
            {(Object.keys(GROUP_LABELS) as MetricGroup[]).map((group) => (
              <div key={group}>
                <h3 className="sec" style={{ marginBottom: 8 }}>{GROUP_LABELS[group]}</h3>
                <Fields
                  cols={METRICS.filter((m) => m.group === group).length > 2 ? 3 : 2}
                  items={METRICS.filter((m) => m.group === group).map((m) => ({
                    label: m.label,
                    value: <span title={m.hint}><Qty value={selectedCell.product[m.key]} tone={m.tone} /></span>,
                  }))}
                />
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
