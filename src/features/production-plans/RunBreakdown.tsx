import { useMemo, useState } from 'react';
import { ChartNoAxesCombined, RotateCcw } from 'lucide-react';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { formatDateTime } from '@/shared/lib/dates';
import { formatCases, formatNumber } from '@/shared/lib/format';
import { Button, Card, Checkbox, ConfirmDialog, FormField, Input, SearchSelect, Select, SimpleTable, type SimpleColumn } from '@/shared/ui';
import type { PlanDetail, PlanLine, PlanRun } from './api';
import { SkuDialog, type AnalysisScope } from './SkuDialog';
import { OrderCount } from './OrderCount';
import type { PlanAction } from './PlanDialog';
import { changeBaseline, changed, groupLabels, lineKey, maxCartons, monthLabel, pairTotals, totals, validCartons, type GroupBy } from './planning';

type View = 'lines' | 'pairs' | GroupBy;
const views = [
  { value: 'lines', label: 'SKU và kho theo tháng' },
  ...Object.entries(groupLabels).map(([value, label]) => ({ value, label: 'Tổng theo ' + (value === 'sku' ? label : label.toLowerCase()) })),
];
const multiMonthViews = [{ value: 'pairs', label: 'Tổng theo SKU và kho' }, ...views];

type Pair = ReturnType<typeof pairTotals>[number];
type Row = PlanLine | Pair;
type Inspect = ((scope: AnalysisScope) => void) | undefined;

function SkuLink({ name, scope, inspect }: { name: string; scope: AnalysisScope; inspect: Inspect }) {
  return inspect ? <button type="button" className="plan-sku-link" onClick={() => inspect(scope)}
    aria-haspopup="dialog" aria-label={['Xem xu hướng và cách tính', scope.sku, scope.warehouseCode,
      !('months' in scope) && scope.month && monthLabel(scope.month)].filter(Boolean).join(' · ')}>
    <ChartNoAxesCombined size={16} aria-hidden="true" />{name}
  </button> : <strong>{name}</strong>;
}

function identities(inspect: Inspect): SimpleColumn<Row>[] {
  return [
    { header: 'SKU', cell: l => <><SkuLink name={l.sku} scope={l} inspect={inspect} />
      <div className="small muted">{l.productName}</div></> },
    { header: 'Kho', cell: l => <>{l.warehouseCode}<div className="small muted">{l.warehouseName}</div></> },
  ];
}
const history: SimpleColumn<Row>[] = [
  { header: 'Thùng đã đặt', align: 'right', cell: l => formatNumber(l.orderedCartons, 3) },
  { header: 'Đề xuất (thùng)', align: 'right', cell: l => formatNumber(l.suggestedCartons) },
  { header: 'Đã công bố (thùng)', align: 'right', cell: l => formatNumber(l.publishedCartons) },
];

const audit: SimpleColumn<Row>[] = [
  { header: 'Ngày chỉnh sửa', cell: l => l.modifiedAt
    ? <time dateTime={l.modifiedAt}>{formatDateTime(l.modifiedAt)}</time> : '—' },
  { header: 'Người chỉnh sửa', cell: l => <>{l.modifiedBy ?? '—'}
    {!('months' in l) && l.recalculated && <div className="small muted">Tự tính lại</div>}</> },
];

function PlannedQuantity({ row }: { row: Row }) {
  const previous = 'months' in row ? null : row.previousCartons;
  const baseline = 'months' in row ? row.publishedCartons : changeBaseline(row);
  const delta = baseline == null ? 0 : row.plannedCartons - baseline;
  const showPrevious = previous != null && previous !== row.publishedCartons && previous !== row.plannedCartons;
  return <>
    <strong className="text-primary">{formatNumber(row.plannedCartons)}</strong>
    {delta !== 0 && <span className="plan-change">{delta > 0 ? '+' : '−'}{formatNumber(Math.abs(delta))}</span>}
    {showPrevious && <div className="small muted">Trước {formatNumber(previous)}</div>}
    {'months' in row && row.changedMonths > 0 &&
      <div className="small plan-month-changes">{row.changedMonths} tháng thay đổi</div>}
  </>;
}

function PairTable({ lines, run, onInspect, inspect }: {
  inspect: Inspect;
  lines: PlanLine[]; run: PlanDetail['run']; onInspect: (product: string, warehouse: string) => void;
}) {
  const rows = useMemo(() => pairTotals(lines), [lines]);
  return <div className="plan-wide plan-pairs"><SimpleTable<Pair> rows={rows} compact columns={[
    ...identities(inspect),
    { header: 'Số đơn', align: 'right', cell: l =>
      <OrderCount run={run} line={l} months={l.months} /> },
    ...history,
    { header: 'Kế hoạch (thùng)', align: 'right', cell: l => <PlannedQuantity row={l} /> },
    ...audit,
    { header: 'Chi tiết', align: 'right', cell: l => <Button size="sm" onClick={() => onInspect(l.productId, l.warehouseId)}
      aria-label={'Xem tháng của ' + l.sku + ' tại ' + l.warehouseCode}>Xem tháng</Button> },
  ]} /></div>;
}

function TotalTable({ lines, by, inspect, run }: { lines: PlanLine[]; by: GroupBy; inspect: Inspect; run: PlanRun }) {
  const rows = useMemo(() => totals(lines, by, run), [lines, by, run]);
  const peak = rows.reduce((max, row) => Math.max(max, row.cartons), 1);
  return <div className="plan-totals">
    {by === 'week' && <p className="plan-note">Tuần tính từ thứ Hai đến Chủ nhật. Chỉ cộng những ngày trong kỳ đang xem.</p>}
    <SimpleTable rows={rows} columns={[
      { header: groupLabels[by], cell: row => by === 'sku' && inspect
        ? <SkuLink name={row.name} scope={{ productId: row.key, sku: row.name }} inspect={inspect} />
        : row.name },
      { header: 'So với mức cao nhất', cell: row =>
        <progress aria-hidden="true" value={row.cartons} max={peak} /> },
      { header: 'Sản lượng', align: 'right', cell: row => <strong>{formatCases(row.cartons)}</strong> },
    ]} />
  </div>;
}

export function RunBreakdown({ detail, editableMonths, onSubmit, draft, setDraft }: {
  detail: PlanDetail; editableMonths: Set<string>; onSubmit: (action: PlanAction) => void;
  draft: Record<string, string> | null; setDraft: (value: Record<string, string> | null) => void;
}) {
  const { run, lines } = detail;
  const { user } = useAuth();
  const [analysis, setAnalysis] = useState<AnalysisScope | null>(null);
  const [view, setView] = useState<View>(run.period === 'year' ? 'pairs' : 'lines');
  const [product, setProduct] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [month, setMonth] = useState('');
  const [changesOnly, setChangesOnly] = useState(false);
  const [discard, setDiscard] = useState(false);
  const inspect: Inspect = run.algorithmVersion === 2 && hasOperation(user, 'api:ProductionPlans.Analysis')
    ? scope => setAnalysis({ ...scope, month: month || (view === 'lines' ? scope.month : undefined), warehouseId: warehouse || scope.warehouseId })
    : undefined;

  const { products, warehouses, months, changeCount } = useMemo(() => {
    const skus = new Map<string, string>();
    const locations = new Map<string, string>();
    const dates = new Set<string>();
    let changeCount = 0;
    for (const line of lines) {
      skus.set(line.productId, line.sku + ' · ' + line.productName);
      locations.set(line.warehouseId, line.warehouseCode + ' · ' + line.warehouseName);
      dates.add(line.month);
      if (changed(line)) changeCount++;
    }
    const options = (map: Map<string, string>) => [...map].map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    return {
      products: options(skus), warehouses: options(locations),
      months: [...dates].sort().map(value => ({ value, label: monthLabel(value) })), changeCount,
    };
  }, [lines]);
  const filtered = useMemo(() => lines.filter(line =>
    (!product || line.productId === product) && (!warehouse || line.warehouseId === warehouse) &&
    (!month || line.month === month) && (!changesOnly || changed(line))),
  [lines, product, warehouse, month, changesOnly]);
  const displayedTotal = filtered.reduce((sum, line) => sum + line.plannedCartons, 0);
  // Keep edits across all pages and filters, including a temporary empty input while retyping.
  const edits = draft ? lines.flatMap(line => {
    const value = draft[lineKey(line)];
    if (value === undefined || (validCartons(line, value, run) && Number(value) === line.plannedCartons)) return [];
    return [{ line, cartons: Number(value), valid: validCartons(line, value, run) }];
  }) : [];
  const invalid = edits.filter(edit => !edit.valid);
  const columns: SimpleColumn<PlanLine>[] = [
    ...identities(inspect),
    { header: 'Tháng đối chiếu → sản xuất', cell: l => <>{monthLabel(l.historyMonth)} → {monthLabel(l.month)}</> },
    { header: 'Số đơn', align: 'right', cell: l =>
      <OrderCount run={run} line={l} months={[l]} /> },
    ...history,
    { header: 'Kế hoạch (thùng)', align: 'right', cell: line => {
      if (draft && editableMonths.has(line.month)) {
        const key = lineKey(line);
        const value = draft[key] ?? String(line.plannedCartons);
        const invalid = !validCartons(line, value, run);
        const max = maxCartons(line, run);
        return <>
          <Input type="number" min={0} max={max} step={1} value={value} required
            invalid={invalid} aria-invalid={invalid} aria-label={line.sku + ' · ' + line.warehouseCode + ' · ' + monthLabel(line.month)}
            onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
          {invalid ? <div className="field-err">Nhập số nguyên từ 0 đến {formatNumber(max)}</div> :
            <div className="small muted">Gốc {formatNumber(line.plannedCartons)}</div>}
        </>;
      }
      return <PlannedQuantity row={line} />;
    } },
    ...audit,
  ];
  const filterKey = [product, warehouse, month, changesOnly, view].join('/');
  return <Card title={run.period === 'year' ? 'Sản lượng bản năm' : 'Sản lượng'} actions={editableMonths.size > 0 && (draft ?
    <div className="plan-actions">
      <Button onClick={() => edits.length ? setDiscard(true) : setDraft(null)}>Hủy chỉnh sửa</Button>
      <Button variant="primary" disabled={!edits.length || !!invalid.length} onClick={() => onSubmit({ type: 'adjust', run, edits })}>
        Xem lại ({edits.length})</Button>
    </div> :
    <Button onClick={() => { setView('lines'); setDraft({}); }}>Điều chỉnh</Button>)}>
    <div className="plan-stack">
      <div className="plan-fields">
        <FormField label="Xem theo">
          <Select value={view} options={run.period === 'year' || months.length > 1 ? multiMonthViews : views} disabled={!!draft}
            onChange={e => setView(e.target.value as View)} />
        </FormField>
        <FormField label="SKU">
          <SearchSelect ariaLabel="SKU" value={product} options={[{ value: '', label: 'Tất cả SKU' }, ...products]}
            placeholder="Tìm mã hoặc tên sản phẩm…" retainSelection onChange={setProduct} />
        </FormField>
        <FormField label="Kho">
          <SearchSelect ariaLabel="Kho" value={warehouse} options={[{ value: '', label: 'Tất cả kho' }, ...warehouses]}
            placeholder="Tìm mã hoặc tên kho…" retainSelection onChange={setWarehouse} />
        </FormField>
        {(run.period === 'year' || months.length > 1) && <FormField label="Tháng sản xuất">
          <Select value={month} options={months} placeholder={run.period === 'year' ? 'Cả năm' : 'Cả kỳ'} onChange={e => setMonth(e.target.value)} />
        </FormField>}
      </div>
      <div className="plan-actions">
        <strong className="spacer" aria-live="polite">{draft ? 'Tổng gốc' : 'Tổng'} theo bộ lọc · {formatCases(displayedTotal)}</strong>
        {(product || warehouse || month || changesOnly) && <Button size="sm" onClick={() => {
          setProduct(''); setWarehouse(''); setMonth(''); setChangesOnly(false);
        }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>}
        {changeCount > 0 && <Checkbox label={'Chỉ xem dòng đã điều chỉnh (' + changeCount + ')'}
          checked={changesOnly} onChange={setChangesOnly} />}
      </div>
      {inspect && (view === 'sku' || view === 'pairs' || view === 'lines') && <div className="muted">Chọn mã SKU để xem xu hướng mua theo kho, nhà bán lẻ và cách tính sản lượng.
        {draft && ' Phân tích dùng số liệu đã lưu, chưa tính các thay đổi đang nhập.'}</div>}
      {draft && <div className="muted">Chỉ sửa được phần kế hoạch chưa bắt đầu và chưa bị thay thế trong từng tháng.
        Khi xem lại, mọi thay đổi ở các trang và bộ lọc đều được giữ.</div>}
      {(view === 'lines' || view === 'pairs') && <div className="small muted">
        Cột “Đã công bố” ghi số thùng theo lịch áp dụng trước khi lập bản này.
        {changeCount > 0 && ' Nếu chưa có lịch công bố, mức tăng giảm được tính từ số trước khi điều chỉnh.'}
        {view === 'pairs' && ' Bảng hiển thị người sửa gần nhất. Chọn “Xem tháng” để đối chiếu từng tháng.'}
      </div>}
      {invalid.length > 0 && <div role="alert" className="text-danger">Kiểm tra lại {invalid.length} dòng.
        {' '}Dòng đầu tiên · {invalid[0].line.sku} · {invalid[0].line.warehouseCode} · {monthLabel(invalid[0].line.month)}</div>}
      {view === 'pairs' ? <PairTable key={filterKey} lines={filtered} run={run} inspect={inspect} onInspect={(sku, wh) => {
        setProduct(sku); setWarehouse(wh); setView('lines');
      }} /> : view === 'lines' ? <div className="plan-wide plan-lines">
        <SimpleTable rows={filtered} resetPageKey={filterKey} columns={columns} compact />
      </div> : <TotalTable key={filterKey} lines={filtered} by={view} inspect={inspect} run={run} />}
    </div>
    {inspect && analysis && <SkuDialog scope={analysis} detail={detail} onClose={() => setAnalysis(null)} />}
    {discard && <ConfirmDialog open danger title="Bỏ chỉnh sửa sản lượng?"
      message={`Bạn sẽ mất thay đổi chưa lưu trên ${edits.length} dòng, kể cả những dòng đang ẩn theo bộ lọc.`}
      confirmLabel="Bỏ thay đổi" onClose={() => setDiscard(false)} onConfirm={() => { setDiscard(false); setDraft(null); }} />}
  </Card>;
}
