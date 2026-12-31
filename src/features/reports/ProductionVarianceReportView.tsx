import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { productionPlans } from '@/features/production-plans/api';
import { listWarehouseOptions } from '@/shared/api/directoryReads';
import { http } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import { formatCases, formatNumber } from '@/shared/lib';
import { formatDate, vietnamDate } from '@/shared/lib/dates';
import { downloadExcel } from '@/shared/lib/excel';
import {
  AdvancedFilterCard,
  Button,
  Callout,
  Card,
  Chip,
  DateInput,
  FormField,
  Input,
  PageHeader,
  QueryState,
  SearchSelect,
  Select,
  SimpleTable,
  Stat,
} from '@/shared/ui';
import {
  buildProductionVarianceSheets,
  formatFulfillmentRatio,
  formatSignedCartons,
  monthBounds,
  productionVarianceRangeError,
  varianceStatusMeta,
} from './productionVarianceModel';
import { REPORT_TITLES } from './reportLayout';
import { ExportErrorCallout, ReportNotes } from './reportShared';
import type {
  ProductionVarianceDateRow,
  ProductionVarianceLineRow,
  ProductionVarianceLineSummary,
  ProductionVarianceReportResult,
  ProductionVarianceSkuRow,
  ProductionVarianceStatus,
  ProductionVarianceWarehouseRow,
} from './types';

type Tab = 'sku' | 'date' | 'line' | 'warehouse';
type PresetMode = 'month' | 'fiscal' | 'custom';

interface FilterDraft {
  mode: PresetMode;
  fiscalCode: string;
  monthIso: string;
  fromDate: string;
  toDate: string;
  productionLine: string;
  status: string;
  search: string;
}

function defaultFilters(): FilterDraft {
  const todayMonth = vietnamDate().slice(0, 7);
  const bounds = monthBounds(todayMonth) ?? { fromDate: '2026-01-01', toDate: '2026-01-31' };
  return {
    mode: 'month',
    fiscalCode: '',
    monthIso: todayMonth,
    fromDate: bounds.fromDate,
    toDate: bounds.toDate,
    productionLine: '',
    status: '',
    search: '',
  };
}

function StatusCell({ status }: { status: ProductionVarianceStatus }) {
  const meta = varianceStatusMeta(status);
  return <Chip tone={meta.tone}>{meta.label}</Chip>;
}

function VarianceValue({ value }: { value: number | null }) {
  if (value == null) return <span>—</span>;
  const className = value < 0 ? 'text-danger' : value > 0 ? 'text-primary' : undefined;
  return <strong className={className}>{formatSignedCartons(value)}</strong>;
}

export function ProductionVarianceReportView() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('sku');
  const [draft, setDraft] = useState<FilterDraft>(defaultFilters);
  const [applied, setApplied] = useState<FilterDraft>(defaultFilters);
  const [warehouseId, setWarehouseId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const settings = useQuery({
    queryKey: ['production-plans', 'settings'],
    queryFn: productionPlans.settings,
    enabled: !!user,
  });

  const warehouses = useQuery({
    queryKey: ['report-warehouses', user?.id],
    queryFn: () => listWarehouseOptions<{ id: string; code: string; name: string }>(),
    enabled: !!user,
  });

  const invalid = productionVarianceRangeError(draft.fromDate, draft.toDate);
  const appliedWarehouse = tab === 'warehouse' ? warehouseId : '';

  const query = useQuery({
    queryKey: ['production-variance-report', user?.id, applied, appliedWarehouse],
    queryFn: async () =>
      (
        await http.get<ProductionVarianceReportResult>('/reports/production-variance', {
          params: {
            fromDate: applied.fromDate,
            toDate: applied.toDate,
            productionLine: applied.productionLine || undefined,
            warehouseId: appliedWarehouse || undefined,
            status: applied.status || undefined,
            search: applied.search.trim() || undefined,
          },
        })
      ).data,
    enabled: !!user && !productionVarianceRangeError(applied.fromDate, applied.toDate),
  });

  const fiscalYears = settings.data?.fiscalYears ?? [];

  function handleModeChange(mode: PresetMode) {
    if (mode === 'month') {
      const m = draft.monthIso || vietnamDate().slice(0, 7);
      const b = monthBounds(m);
      setDraft((prev) => ({
        ...prev,
        mode,
        monthIso: m,
        fromDate: b?.fromDate ?? prev.fromDate,
        toDate: b?.toDate ?? prev.toDate,
      }));
      return;
    }
    if (mode === 'fiscal') {
      const picked = fiscalYears.find((y) => y.code === draft.fiscalCode) ?? fiscalYears[0];
      if (picked) {
        setDraft((prev) => ({
          ...prev,
          mode,
          fiscalCode: picked.code,
          fromDate: picked.startDate,
          toDate: picked.endDate,
        }));
        return;
      }
    }
    setDraft((prev) => ({ ...prev, mode }));
  }

  async function handleExport(report: ProductionVarianceReportResult) {
    setExporting(true);
    setExportError('');
    try {
      const info: string[] = [];
      if (applied.productionLine) info.push(`Lọc dây chuyền: ${applied.productionLine}`);
      if (applied.status) info.push(`Lọc trạng thái: ${varianceStatusMeta(applied.status as ProductionVarianceStatus).label}`);
      if (applied.search.trim()) info.push(`Tìm kiếm: ${applied.search.trim()}`);
      if (appliedWarehouse) {
        const wh = warehouses.data?.find((w) => w.id === appliedWarehouse);
        info.push(`Lọc riêng kho nhận: ${wh ? `${wh.code} · ${wh.name}` : appliedWarehouse}`);
      }
      await downloadExcel(
        `doi-chieu-san-xuat-${report.fromDate}_${report.toDate}.xlsx`,
        buildProductionVarianceSheets(report, info),
      );
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Không thể xuất file Excel.');
    } finally {
      setExporting(false);
    }
  }

  const lineOptions = query.data?.availableLines ?? [];

  return (
    <>
      <PageHeader
        title={REPORT_TITLES['production-variance']}
        subtitle="Đối chiếu sản lượng lập lịch của hệ thống và sản lượng thực tế tại nhà máy (gồm hàng đã đóng gói, đã xuất và kho đã thực nhận)."
      />

      <AdvancedFilterCard
        as="form"
        className="report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid) setApplied(draft);
        }}
      >
        <FormField label="Cách chọn kỳ">
          <Select
            value={draft.mode}
            options={[
              { value: 'month', label: 'Theo tháng' },
              { value: 'fiscal', label: 'Theo năm tài chính' },
              { value: 'custom', label: 'Khoảng ngày tùy chỉnh' },
            ]}
            onChange={(event) => handleModeChange(event.target.value as PresetMode)}
          />
        </FormField>

        {draft.mode === 'month' && (
          <FormField label="Tháng">
            <Input
              type="month"
              value={draft.monthIso}
              onChange={(event) => {
                const monthIso = event.target.value;
                const bounds = monthBounds(monthIso);
                setDraft((prev) => ({
                  ...prev,
                  monthIso,
                  fromDate: bounds?.fromDate ?? prev.fromDate,
                  toDate: bounds?.toDate ?? prev.toDate,
                }));
              }}
            />
          </FormField>
        )}

        {draft.mode === 'fiscal' && (
          <FormField label="Năm tài chính">
            <Select
              value={draft.fiscalCode}
              placeholder={fiscalYears.length ? 'Chọn năm tài chính' : 'Chưa cấu hình năm tài chính'}
              options={fiscalYears.map((y) => ({
                value: y.code,
                label: `${y.code} (${formatDate(y.startDate)} – ${formatDate(y.endDate)})`,
              }))}
              onChange={(event) => {
                const code = event.target.value;
                const match = fiscalYears.find((y) => y.code === code);
                setDraft((prev) => ({
                  ...prev,
                  fiscalCode: code,
                  fromDate: match?.startDate ?? prev.fromDate,
                  toDate: match?.endDate ?? prev.toDate,
                }));
              }}
            />
          </FormField>
        )}

        <FormField label="Từ ngày">
          <DateInput
            value={draft.fromDate}
            onChange={(fromDate) => setDraft((prev) => ({ ...prev, mode: 'custom', fromDate }))}
          />
        </FormField>

        <FormField label="Đến ngày">
          <DateInput
            value={draft.toDate}
            onChange={(toDate) => setDraft((prev) => ({ ...prev, mode: 'custom', toDate }))}
          />
        </FormField>

        <FormField label="Dây chuyền">
          <Select
            value={draft.productionLine}
            placeholder="Tất cả dây chuyền"
            options={lineOptions.map((l) => ({ value: l.code, label: `${l.code} · ${l.name}` }))}
            onChange={(event) => setDraft((prev) => ({ ...prev, productionLine: event.target.value }))}
          />
        </FormField>

        <FormField label="Trạng thái">
          <Select
            value={draft.status}
            placeholder="Tất cả trạng thái"
            options={[
              { value: 'short', label: 'Thiếu so với lịch' },
              { value: 'on_target', label: 'Đạt lịch' },
              { value: 'over', label: 'Vượt lịch' },
              { value: 'unscheduled', label: 'Ngoài lịch' },
            ]}
            onChange={(event) => setDraft((prev) => ({ ...prev, status: event.target.value }))}
          />
        </FormField>

        <FormField label={tab === 'warehouse' ? 'Tìm SKU / Kho' : 'Tìm SKU / Sản phẩm'}>
          <Input
            value={draft.search}
            placeholder="Mã SKU hoặc tên sản phẩm"
            onChange={(event) => setDraft((prev) => ({ ...prev, search: event.target.value }))}
          />
        </FormField>

        <Button type="submit" variant="primary" disabled={!!invalid}>
          Áp dụng
        </Button>
        <Button
          onClick={() => {
            const reset = defaultFilters();
            setDraft(reset);
            setApplied(reset);
            setWarehouseId('');
          }}
        >
          Xóa lọc
        </Button>
      </AdvancedFilterCard>

      {invalid && <Callout tone="danger">{invalid}</Callout>}
      <ExportErrorCallout message={exportError} />

      <QueryState query={query}>
        {(report) => {
          const s = report.summary;
          return (
            <div className="stack">
              {!report.factoryAvailable && (
                <Callout tone="warn">
                  Chưa lấy được số liệu thực tế từ hệ thống nhà máy (FSCM-Traceability). Báo cáo đang hiển thị sản lượng lập lịch của hệ thống và để trống cột thực tế để tránh sai lệch giả.
                </Callout>
              )}

              <ReportNotes
                scope={`${formatDate(report.fromDate)} – ${formatDate(report.toDate)}${applied.productionLine ? ` · Dây chuyền ${applied.productionLine}` : ''}`}
                notes={report.notes}
              />

              <div className="report-summary" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
                <Stat label="Lập lịch (Hệ thống)" value={formatCases(s.scheduledCartons)} />
                <Stat
                  label="Thực tế theo lịch"
                  value={s.actualScheduledCartons != null ? formatCases(s.actualScheduledCartons) : '—'}
                  note={`Tỷ lệ đạt: ${formatFulfillmentRatio(s.fulfillmentPercent)}`}
                />
                <Stat
                  label="Chênh lệch (Theo lịch)"
                  value={s.varianceCartons != null ? formatSignedCartons(s.varianceCartons) : '—'}
                  note={
                    report.factoryAvailable
                      ? `${formatNumber(s.shortSkuCount)} thiếu · ${formatNumber(s.onTargetSkuCount)} đạt · ${formatNumber(s.overSkuCount)} vượt`
                      : undefined
                  }
                />
                <Stat
                  label="Bổ sung / ngoài lịch"
                  value={s.actualSupplementalCartons != null ? formatCases(s.actualSupplementalCartons) : '—'}
                  note={s.unscheduledSkuCount != null ? `${formatNumber(s.unscheduledSkuCount)} SKU ngoài lịch` : undefined}
                />
                <Stat
                  label="Tổng thực tế sản xuất"
                  value={s.actualTotalCartons != null ? formatCases(s.actualTotalCartons) : '—'}
                />
                <Stat
                  label="Xuất / Nhận về kho"
                  value={
                    report.factoryAvailable
                      ? `${formatNumber(s.dispatchedFromFactoryCartons)} / ${formatNumber(s.receivedAtWarehouseCartons)}`
                      : '—'
                  }
                  note={s.packedAtFactoryCartons != null ? `Còn tại nhà máy (Packed): ${formatCases(s.packedAtFactoryCartons)}` : undefined}
                />
              </div>

              <div className="row-wrap justify-between items-center">
                <div className="report-tabs-row" role="tablist" aria-label="Góc nhìn đối chiếu sản xuất">
                  {(
                    [
                      ['sku', `Theo SKU (${report.bySku.length})`],
                      ['date', `Theo Ngày × SKU (${report.byDate.length})`],
                      ['line', `Theo Dây chuyền (${report.byLine.length})`],
                      ['warehouse', `Tiến độ về Kho (${report.byWarehouse.length})`],
                    ] as [Tab, string][]
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      variant={tab === key ? 'primary' : 'default'}
                      onClick={() => setTab(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>

                <div className="report-actions">
                  <Button loading={query.isFetching} onClick={() => void query.refetch()}>
                    Tải lại
                  </Button>
                  <Button loading={exporting} onClick={() => void handleExport(report)}>
                    Xuất Excel (.xlsx)
                  </Button>
                </div>
              </div>

              {tab === 'sku' && (
                <Card title="Đối chiếu kế hoạch và thực tế theo SKU" className="report-table">
                  <SimpleTable<ProductionVarianceSkuRow>
                    rows={report.bySku}
                    resetPageKey={`${report.fromDate}|${report.toDate}|${applied.productionLine}|${applied.status}|${applied.search}`}
                    empty="Không có dữ liệu phù hợp bộ lọc."
                    columns={[
                      { header: 'SKU', cell: (r) => <strong>{r.sku}</strong> },
                      { header: 'Sản phẩm', cell: (r) => r.productName },
                      { header: 'Lập lịch', align: 'right', cell: (r) => formatNumber(r.scheduledCartons) },
                      { header: 'Thực tế theo lịch', align: 'right', cell: (r) => formatNumber(r.actualScheduledCartons) },
                      { header: 'Bổ sung / ngoài lịch', align: 'right', cell: (r) => formatNumber(r.actualSupplementalCartons) },
                      { header: 'Tổng thực tế', align: 'right', cell: (r) => formatNumber(r.actualTotalCartons) },
                      { header: 'Chênh lệch', align: 'right', cell: (r) => <VarianceValue value={r.varianceCartons} /> },
                      { header: '% Đạt', align: 'right', cell: (r) => formatFulfillmentRatio(r.fulfillmentPercent) },
                      { header: 'Đã xuất NM', align: 'right', cell: (r) => formatNumber(r.dispatchedCartons) },
                      { header: 'Kho thực nhận', align: 'right', cell: (r) => formatNumber(r.receivedCartons) },
                      { header: 'Còn tại NM', align: 'right', cell: (r) => formatNumber(r.packedCartons) },
                      { header: 'Trạng thái', cell: (r) => <StatusCell status={r.status} /> },
                    ]}
                  />
                </Card>
              )}

              {tab === 'date' && (
                <Card title="Chi tiết đối chiếu theo Ngày × SKU" className="report-table">
                  <SimpleTable<ProductionVarianceDateRow>
                    rows={report.byDate}
                    resetPageKey={`${report.fromDate}|${report.toDate}|${applied.productionLine}|${applied.status}|${applied.search}`}
                    empty="Không có dữ liệu theo ngày phù hợp bộ lọc."
                    columns={[
                      { header: 'Ngày', cell: (r) => formatDate(r.date) },
                      { header: 'SKU', cell: (r) => <strong>{r.sku}</strong> },
                      { header: 'Sản phẩm', cell: (r) => r.productName },
                      { header: 'Lập lịch', align: 'right', cell: (r) => formatNumber(r.scheduledCartons) },
                      { header: 'Thực tế theo lịch', align: 'right', cell: (r) => formatNumber(r.actualScheduledCartons) },
                      { header: 'Bổ sung / ngoài lịch', align: 'right', cell: (r) => formatNumber(r.actualSupplementalCartons) },
                      { header: 'Tổng thực tế', align: 'right', cell: (r) => formatNumber(r.actualTotalCartons) },
                      { header: 'Chênh lệch', align: 'right', cell: (r) => <VarianceValue value={r.varianceCartons} /> },
                      { header: '% Đạt', align: 'right', cell: (r) => formatFulfillmentRatio(r.fulfillmentPercent) },
                      { header: 'Đã xuất NM', align: 'right', cell: (r) => formatNumber(r.dispatchedCartons) },
                      { header: 'Kho thực nhận', align: 'right', cell: (r) => formatNumber(r.receivedCartons) },
                      { header: 'Trạng thái', cell: (r) => <StatusCell status={r.status} /> },
                    ]}
                  />
                </Card>
              )}

              {tab === 'line' && (
                <div className="stack">
                  <Card title="Tổng hợp hiệu suất theo Dây chuyền" className="report-table">
                    <SimpleTable<ProductionVarianceLineSummary>
                      rows={report.lineSummaries}
                      paginate={false}
                      empty="Chưa có dữ liệu dây chuyền trong kỳ."
                      columns={[
                        { header: 'Dây chuyền', cell: (l) => <><strong>{l.productionLine}</strong> · {l.productionLineName}</> },
                        { header: 'Lập lịch', align: 'right', cell: (l) => formatNumber(l.scheduledCartons) },
                        { header: 'Thực tế theo lịch', align: 'right', cell: (l) => formatNumber(l.actualScheduledCartons) },
                        { header: 'Bổ sung / ngoài lịch', align: 'right', cell: (l) => formatNumber(l.actualSupplementalCartons) },
                        { header: 'Tổng thực tế', align: 'right', cell: (l) => formatNumber(l.actualTotalCartons) },
                        { header: 'Chênh lệch', align: 'right', cell: (l) => <VarianceValue value={l.varianceCartons} /> },
                        { header: '% Đạt', align: 'right', cell: (l) => formatFulfillmentRatio(l.fulfillmentPercent) },
                        { header: 'Trạng thái', cell: (l) => <StatusCell status={l.status} /> },
                      ]}
                    />
                  </Card>

                  <Card title="Chi tiết Dây chuyền × SKU" className="report-table">
                    <SimpleTable<ProductionVarianceLineRow>
                      rows={report.byLine}
                      resetPageKey={`${report.fromDate}|${report.toDate}|${applied.productionLine}|${applied.status}|${applied.search}`}
                      empty="Không có dòng Dây chuyền × SKU phù hợp bộ lọc."
                      columns={[
                        { header: 'Dây chuyền', cell: (r) => <><strong>{r.productionLine}</strong> · {r.productionLineName}</> },
                        { header: 'SKU', cell: (r) => r.sku },
                        { header: 'Sản phẩm', cell: (r) => r.productName },
                        { header: 'Lập lịch', align: 'right', cell: (r) => formatNumber(r.scheduledCartons) },
                        { header: 'Thực tế theo lịch', align: 'right', cell: (r) => formatNumber(r.actualScheduledCartons) },
                        { header: 'Bổ sung / ngoài lịch', align: 'right', cell: (r) => formatNumber(r.actualSupplementalCartons) },
                        { header: 'Tổng thực tế', align: 'right', cell: (r) => formatNumber(r.actualTotalCartons) },
                        { header: 'Chênh lệch', align: 'right', cell: (r) => <VarianceValue value={r.varianceCartons} /> },
                        { header: '% Đạt', align: 'right', cell: (r) => formatFulfillmentRatio(r.fulfillmentPercent) },
                        { header: 'Trạng thái', cell: (r) => <StatusCell status={r.status} /> },
                      ]}
                    />
                  </Card>
                </div>
              )}

              {tab === 'warehouse' && (
                <div className="stack">
                  <Callout tone="info">
                    Tab này đối chiếu <strong>hàng đã thực nhận tại kho (theo lịch)</strong> với sản lượng lập lịch cho từng kho; hàng đang vận chuyển (Dispatched) hoặc kiểm đếm thiếu vẫn tính là còn thiếu ở kho. Lượng đang giữ tại nhà máy (Packed) chưa gán kho nhận nên không cộng vào bảng này.
                  </Callout>

                  <Card
                    title="Tiến độ xuất và thực nhận theo Kho"
                    className="report-table"
                    actions={
                      <div style={{ minWidth: 260 }}>
                        <SearchSelect
                          ariaLabel="Lọc kho nhận"
                          placeholder="Tất cả kho nhận"
                          value={warehouseId}
                          options={(warehouses.data ?? []).map((w) => ({
                            value: w.id,
                            label: `${w.code} · ${w.name}`,
                          }))}
                          onChange={setWarehouseId}
                        />
                      </div>
                    }
                  >
                    <SimpleTable<ProductionVarianceWarehouseRow>
                      rows={report.byWarehouse}
                      resetPageKey={`${report.fromDate}|${report.toDate}|${warehouseId}|${applied.productionLine}|${applied.status}|${applied.search}`}
                      empty="Không có dữ liệu phân bổ hoặc giao nhận kho trong kỳ."
                      columns={[
                        { header: 'Kho nhận', cell: (w) => <><strong>{w.warehouseCode}</strong> · {w.warehouseName}</> },
                        { header: 'SKU', cell: (w) => w.sku },
                        { header: 'Sản phẩm', cell: (w) => w.productName },
                        { header: 'Lập lịch kho', align: 'right', cell: (w) => formatNumber(w.scheduledForWarehouseCartons) },
                        {
                          header: 'Đã xuất (theo lịch / bổ sung)',
                          align: 'right',
                          cell: (w) =>
                            w.dispatchedTotalCartons != null
                              ? `${formatNumber(w.dispatchedScheduledCartons)} / ${formatNumber(w.dispatchedSupplementalCartons)}`
                              : '—',
                        },
                        {
                          header: 'Kho thực nhận (theo lịch / bổ sung)',
                          align: 'right',
                          cell: (w) =>
                            w.receivedTotalCartons != null
                              ? `${formatNumber(w.receivedScheduledCartons)} / ${formatNumber(w.receivedSupplementalCartons)}`
                              : '—',
                        },
                        { header: 'Đang đi / hao hụt', align: 'right', cell: (w) => formatNumber(w.inTransitCartons) },
                        { header: 'Chênh lệch kho', align: 'right', cell: (w) => <VarianceValue value={w.warehouseVarianceCartons} /> },
                        { header: '% Đạt kho', align: 'right', cell: (w) => formatFulfillmentRatio(w.warehouseFulfillmentPercent) },
                        { header: 'Trạng thái', cell: (w) => <StatusCell status={w.status} /> },
                      ]}
                    />
                  </Card>
                </div>
              )}
            </div>
          );
        }}
      </QueryState>
    </>
  );
}
