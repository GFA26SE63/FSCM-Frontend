import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/errors';
import { formatDate } from '@/shared/lib/dates';
import { formatCases, formatNumber } from '@/shared/lib/format';
import { Button, Callout, EmptyState, FormField, Modal, SearchSelect, Select, SimpleTable } from '@/shared/ui';
import { productionPlans, type AnalysisLine, type PlanDetail, type PlanLine, type SkuAnalysis } from './api';
import { monthLabel, overrideNote, periodLabel } from './planning';
import { PurchaseTrend } from './PurchaseTrend';
import { ProductionReason } from './ProductionReason';
import './sku-analysis.css';

export type AnalysisScope = Pick<PlanLine, 'productId' | 'sku'> &
  Partial<Pick<PlanLine, 'warehouseId' | 'warehouseCode' | 'month'>>;

function WarehouseOverview({ rows, select }: { rows: AnalysisLine[]; select: (id: string) => void }) {
  return <div className="plan-wide">
    <SimpleTable rows={rows} compact paginate={rows.length > 10} columns={[
      { header: 'Kho', cell: l => <><strong>{l.warehouseCode}</strong><div className="small muted">{l.warehouseName}</div></> },
      { header: 'Dự báo', align: 'right', cell: l => formatNumber(l.forecast.forecast, 2) },
      { header: 'Tồn an toàn', align: 'right', cell: l => formatNumber(l.supply.safetyCartons) },
      { header: 'Tồn dùng được', align: 'right', cell: l => formatNumber(l.supply.usableStock, 2) },
      { header: 'Đề xuất', align: 'right', cell: l => formatNumber(l.suggestedCartons) },
      { header: 'Kế hoạch', align: 'right', cell: l => <strong className="text-primary">{formatNumber(l.plannedCartons)}</strong> },
      { header: 'Chi tiết', align: 'right', cell: l => <Button size="sm" onClick={() => select(l.warehouseId)}
        aria-label={'Cách tính tại ' + l.warehouseCode}>Cách tính</Button> },
    ]} />
  </div>;
}

function Analysis({ data, scope, detail }: { data: SkuAnalysis; scope: AnalysisScope; detail: PlanDetail }) {
  const { run } = detail;
  const { months, warehouses } = useMemo(() => {
    const dates = new Set<string>();
    const sites = new Map<string, string>();
    for (const line of data.lines) {
      dates.add(line.month);
      sites.set(line.warehouseId, line.warehouseCode + ' · ' + line.warehouseName);
    }
    return {
      months: [...dates].sort().map(value => ({ value, label: monthLabel(value) })),
      warehouses: [...sites].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'vi')),
    };
  }, [data]);
  const [month, setMonth] = useState(scope.month ?? months.find(m => run.activeMonths.includes(m.value))?.value ?? months[0]?.value);
  const [warehouse, setWarehouse] = useState(scope.warehouseId ?? '');
  const [trend, setTrend] = useState(true);
  const rows = data.lines.filter(item => item.month === month && (!warehouse || item.warehouseId === warehouse));
  const selected = warehouse ? rows[0] : null;
  const planLine = selected && detail.lines.find(l => l.productId === data.productId && l.month === month && l.warehouseId === warehouse);
  const covered = rows.some(item => item.coveredByMonthlyPlan);
  const inactive = run.status === 'Published' && run.period === 'year' && !run.activeMonths.includes(month);
  const note = overrideNote(run, month);
  const count = rows.reduce((sum, l) => sum + l.plannedCartons, 0);
  const forecast = rows.reduce((sum, l) => sum + l.forecast.forecast, 0);
  return <div className="plan-stack sku-analysis">
    <div className="plan-fields">
      <FormField label="Kho phân tích">
        <SearchSelect ariaLabel="Kho phân tích" value={warehouse} options={[{ value: '', label: 'Tất cả kho' }, ...warehouses]}
          placeholder="Tìm mã hoặc tên kho…" retainSelection onChange={setWarehouse} />
      </FormField>
      <FormField label="Tháng sản xuất">
        <Select value={month} options={months} onChange={e => setMonth(e.target.value)} />
      </FormField>
      <div className="sku-switch" role="group" aria-label="Nội dung phân tích">
        <Button variant={trend ? 'primary' : 'default'} aria-pressed={trend} onClick={() => setTrend(true)}>Xu hướng mua</Button>
        <Button variant={!trend ? 'primary' : 'default'} aria-pressed={!trend} onClick={() => setTrend(false)}>Cách tính sản lượng</Button>
      </div>
    </div>
    {note ? <Callout tone="warn">{note}</Callout> : covered ? <Callout tone="info">
      Lịch và sản lượng kế hoạch lấy từ bản tháng {monthLabel(month)}. Dự báo và đề xuất lấy từ bản năm.
      Nhà máy ưu tiên lịch theo khoảng ngày đã công bố cho các ngày trùng nhau.
    </Callout> : inactive && <Callout tone="warn">
      Nhà máy dùng bản tháng riêng cho tháng {monthLabel(month)}. Dưới đây là số liệu của bản năm.
    </Callout>}
    {rows.length > 0 ? <div className="sku-result">
      <div>
        <strong>{formatCases(count)} theo kế hoạch</strong>
        <span> · {monthLabel(month)} · {selected ? selected.warehouseCode : rows.length + ' kho'}</span>
      </div>
      {selected ? <div className="sku-formula">
        {formatNumber(forecast, 3)} dự báo + {formatNumber(selected.supply.safetyCartons)} an toàn − {formatNumber(selected.supply.usableStock, 3)} tồn dùng được
        {' '}→ <strong>{formatCases(selected.suggestedCartons)} đề xuất</strong>
      </div> : <span>Dự báo {formatNumber(forecast, 2)} thùng · Xem cách tính theo từng kho</span>}
    </div> : <Callout>Không có dòng kế hoạch cho tháng và kho đã chọn.</Callout>}
    {trend ? <PurchaseTrend key={warehouse} data={data} warehouse={warehouse} /> :
      selected ? <ProductionReason key={warehouse + month} line={selected} source={planLine} run={run} /> :
        rows.length > 0 && <WarehouseOverview rows={rows} select={setWarehouse} />}
  </div>;
}

export function SkuDialog({ detail, scope, onClose }: { detail: PlanDetail; scope: AnalysisScope; onClose: () => void }) {
  const { run } = detail;
  const query = useQuery({
    queryKey: ['production-plans', run.id, 'analysis', scope.productId],
    queryFn: ({ signal }) => productionPlans.analysis(run.id, scope.productId, signal),
    gcTime: 0, retry: false,
  });
  return <Modal open width={1100} title={'Phân tích ' + (query.data?.sku ?? scope.sku)}
    subtitle={[query.data?.productName, periodLabel(run), 'Bản ' + run.revision,
      run.forecastAsOf && 'Chốt đơn ngày ' + formatDate(run.forecastAsOf)].filter(Boolean).join(' · ')} onClose={onClose}>
    {query.isPending ? <div role="status" aria-busy="true" className="plan-loading">Đang tải phân tích…</div>
      : query.isError ? <EmptyState title="Không tải được phân tích" description={errorMessage(query.error)}
        action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />
      : !query.data.lines.length || query.data.productId !== scope.productId
        ? <EmptyState title="Không có dữ liệu phân tích của SKU trong bản này." />
        : <Analysis data={query.data} scope={scope} detail={detail} />}
  </Modal>;
}
