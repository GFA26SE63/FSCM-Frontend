import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { addDays, formatDate, formatDateTime } from '@/shared/lib/dates';
import { formatCases, formatNumber } from '@/shared/lib/format';
import { Button, Callout, Card, Checkbox, EmptyState, FormField, PageHeader, SearchSelect, Select, SimpleTable, StatusChip } from '@/shared/ui';
import { RunTrace } from '@/shared/ui/RunTrace';
import { productionPlans, type AnalysisLine, type PlanDetail, type PlanLine, type PlanRun, type SkuAnalysis } from './api';
import { OrderCount } from './OrderCount';
import { dayBounds, lineKey, monthLabel, overrideNote, periodLabel, statusLabels } from './planning';
import { DemandReason, PlanComparison, StockReason } from './ProductionReason';
import { PurchaseTrend } from './PurchaseTrend';
import './sku-analysis.css';

type Selection = { run: PlanRun; line: PlanLine; analysis?: AnalysisLine };

function LinePicker({ lines, line, select }: { lines: PlanLine[]; line: PlanLine; select: (line: PlanLine) => void }) {
  const products = new Map(lines.map(l => [l.productId, l.sku + ' · ' + l.productName]));
  const product = lines.filter(l => l.productId === line.productId);
  const sites = new Map(product.map(l => [l.warehouseId, l.warehouseCode + ' · ' + l.warehouseName]));
  const pair = product.filter(l => l.warehouseId === line.warehouseId);

  // A frozen monthly override can add a pair for just one month of an annual plan.
  function choose(rows: PlanLine[]) {
    const sameSite = rows.filter(l => l.warehouseId === line.warehouseId);
    const choices = sameSite.length ? sameSite : rows;
    select(choices.find(l => l.month === line.month) ?? choices[0]);
  }
  return <div className="plan-fields plan-trace-fields">
    <FormField label="SKU">
      <SearchSelect value={line.productId} ariaLabel="SKU" retainSelection
        options={[...products].map(([value, label]) => ({ value, label }))}
        onChange={id => choose(lines.filter(l => l.productId === id))} />
    </FormField>
    <FormField label="Kho nhận">
      <SearchSelect value={line.warehouseId} ariaLabel="Kho nhận" placeholder="Tìm mã hoặc tên kho…" retainSelection
        options={[...sites].map(([value, label]) => ({ value, label }))}
        onChange={id => choose(product.filter(l => l.warehouseId === id))} />
    </FormField>
    <FormField label="Tháng sản xuất">
      <Select value={line.month} options={pair.map(l => ({ value: l.month, label: monthLabel(l.month) }))}
        onChange={e => select(pair.find(l => l.month === e.target.value)!)} />
    </FormField>
  </div>;
}

function Sources({ run, line, data }: Selection & { data?: SkuAnalysis }) {
  return <div className="plan-stack">
    <div className="sku-result">
      <strong>Tháng đối chiếu {monthLabel(line.historyMonth)} · {formatNumber(line.orderedCartons, 3)} thùng</strong>
      <div>Đơn gốc tại {line.warehouseCode} · <OrderCount run={run} line={line} months={[line]} /></div>
    </div>
    <div>Hệ thống lấy ngày tiếp nhận đơn bán gốc (SO) theo giờ Việt Nam. Với mỗi SKU và kho, một SO chỉ được đếm
      một lần dù chia nhiều đợt giao. Chỉ cộng phần đã giữ hoặc đã xuất, loại đơn đã rút và phần đã giải phóng hoặc hết hạn.</div>
    {data && <>
      <h3>Dữ liệu dự báo từ {formatDate(data.historyStart)} đến {formatDate(data.historyEnd)}</h3>
      <div>Hệ thống dùng tối đa 24 tháng trọn vẹn. Các tháng trống sau lần phân bổ đầu tiên được tính là 0.
        Tháng đối chiếu chỉ dùng để tra cứu đơn.</div>
      {data.history.some(h => h.warehouseId === line.warehouseId)
        ? <PurchaseTrend data={data} warehouse={line.warehouseId} initialSize={24} />
        : <Callout>Không có lịch sử mua đã lưu của SKU tại kho này.</Callout>}
    </>}
  </div>;
}

function Warnings({ warnings }: { warnings?: string[] | null }) {
  if (!warnings?.length) return null;
  return <Callout tone="warn"><ul className="plan-warnings">
    {warnings.map((warning, index) => <li key={index}>{warning}</li>)}
  </ul></Callout>;
}

function DailySchedule({ run, line, analysis }: Selection) {
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const v2 = run.algorithmVersion === 2;
  const schedule = analysis?.schedule;
  const transit = v2 ? schedule?.transitDays : 1;
  const { from, until } = dayBounds(run, line.month, line.dailyCartons.length);
  const days = line.dailyCartons.map((cartons, i) => ({ date: addDays(line.month, i), cartons, i })).slice(from, until);
  const rows = includeEmpty ? days : days.filter(d => d.cartons > 0);
  // An annual V2 plan may retain the calendar of a V1 month without machine assignments.
  const missingLoads = schedule && line.plannedCartons > 0 && !schedule.lines.length && !schedule.unassignedCartons;
  return <div className="plan-stack">
    {!analysis?.coveredByMonthlyPlan && line.suggestedCartons !== line.plannedCartons && <div className="sku-result">
      <strong>Đề xuất {formatCases(line.suggestedCartons)} → Xếp lịch {formatCases(line.plannedCartons)}</strong>
      {line.recalculated ? 'Tự tính lại' : line.modifiedBy ? 'Điều chỉnh bởi ' + line.modifiedBy :
        analysis?.supply.fixedProduction != null && 'Áp dụng sản lượng cố định'}
    </div>}
    {missingLoads && <Callout>Phiên bản này có lịch theo ngày nhưng thiếu chi tiết xếp dây chuyền.</Callout>}
    {schedule && !missingLoads && <>
      <dl className="plan-metrics">
        <div><dt>Kế hoạch</dt><dd>{formatCases(line.plannedCartons)}</dd></div>
        <div><dt>{until - from < line.dailyCartons.length ? 'Ngày làm việc trong kỳ' : 'Ngày làm việc kịp giao'}</dt><dd>{schedule.workingDays}</dd></div>
        <div><dt>Vận chuyển đến kho</dt><dd>{schedule.transitDays} ngày</dd></div>
        <div><dt>Đã xếp lên dây chuyền</dt><dd>{formatCases(schedule.lines.reduce((n, l) => n + l.cartons, 0))}</dd></div>
      </dl>
      {!analysis.coveredByMonthlyPlan && <div>{run.period === 'range'
        ? 'Hệ thống chỉ xếp lịch trong khoảng đã chọn, trừ ngày nghỉ. Hàng có thể đến kho sau ngày kết thúc.'
        : 'Hệ thống loại ngày nghỉ và ngày giao không kịp trong tháng.'} SKU có ít dây chuyền
        phù hợp được xếp trước, tiếp đến là kho có thời gian vận chuyển dài hơn. Khi bằng nhau, hệ thống xét mã SKU rồi mã kho.
        Sau khi chia đều mục tiêu theo ngày, hệ thống ưu tiên dây chuyền đã cấu hình công suất và còn nhiều chỗ hơn.
        Nếu thiếu chỗ, hệ thống thử ngày khác rồi hoán đổi lịch.</div>}
      {schedule.lines.map(l => <div className="sku-result" key={l.code}>
        <strong>{l.code} · {formatCases(l.cartons)}</strong>
        <span>Công suất dùng chung · {l.capacityPerDay == null ? 'Chưa cấu hình' : formatCases(l.capacityPerDay) + '/ngày'}</span>
      </div>)}
      {(schedule.blocked || !!schedule.unassignedCartons) && <Callout tone={schedule.blocked ? 'danger' : 'warn'}>
        {schedule.blocked ? 'Chưa thể công bố.' : 'Cần xác nhận trước khi duyệt.'}
        {!!schedule.unassignedCartons && <> Chưa xếp được {formatCases(schedule.unassignedCartons)} vào dây chuyền.
          Kế hoạch theo ngày vẫn bao gồm phần này.</>}
      </Callout>}
      <div className="small muted">Lịch đã lưu chỉ cho biết kết quả xếp cuối cùng.
        Hệ thống không ghi lại từng lần thử ngày hay đổi dây chuyền.</div>
    </>}
    <Warnings warnings={schedule?.warnings} />
    <div className="plan-actions">
      <h3 className="spacer">Lịch theo ngày · {monthLabel(line.month)}</h3>
      <Checkbox label="Hiện cả ngày không sản xuất" checked={includeEmpty} onChange={setIncludeEmpty} />
    </div>
    <SimpleTable rows={rows} compact paginate={rows.length > 10} resetPageKey={String(includeEmpty)}
      empty={days.length ? 'Không có ngày sản xuất cho dòng này.' : 'Không có lịch ngày đã lưu.'}
      columns={[
        { header: 'Ngày sản xuất', cell: d => <>{formatDate(d.date)}{run.overriddenDates?.includes(d.date) &&
          <div className="small muted">Đã thay thế</div>}</> },
        { header: 'Kế hoạch (thùng)', align: 'right', cell: d => <strong>{formatNumber(d.cartons)}</strong> },
        ...(schedule && !missingLoads ? [{ header: 'Dây chuyền đã xếp', cell: (d: typeof rows[number]) =>
          schedule.lines.filter(l => l.dailyCartons[d.i] > 0)
            .map(l => l.code + ' · ' + formatCases(l.dailyCartons[d.i])).join(', ') || '—' }] : []),
        ...(transit != null ? [{ header: 'Dự kiến đến kho', cell: (d: typeof rows[number]) =>
          d.cartons > 0 ? formatDate(addDays(d.date, transit)) : '—' }] : []),
      ]} />
  </div>;
}

function Outcome({ run, line, analysis }: Selection) {
  return <div className="plan-stack sku-reason">
    <dl className="plan-metrics">
      <div><dt>Đề xuất</dt><dd>{formatCases(line.suggestedCartons)}</dd></div>
      <div><dt>Đã công bố khi lập</dt><dd>{formatCases(line.publishedCartons)}</dd></div>
      <div><dt>Trước điều chỉnh</dt><dd>{formatCases(line.previousCartons)}</dd></div>
      <div><dt>Kế hoạch của dòng</dt><dd className="text-primary">{formatCases(line.plannedCartons)}</dd></div>
    </dl>
    {(line.modifiedAt || line.modifiedBy || line.recalculated) && <div>
      <strong>{line.recalculated ? 'Tự tính lại sau điều chỉnh' : 'Chỉnh sửa gần nhất'}</strong>
      {line.modifiedBy && ' · ' + line.modifiedBy}{line.modifiedAt && ' · ' + formatDateTime(line.modifiedAt)}
    </div>}
    {run.reason && <div>Lý do điều chỉnh phiên bản · {run.reason}</div>}
    {analysis && <PlanComparison line={analysis} />}
    <div className="sku-result">
      <strong>Tổng sản lượng bản {run.revision} · {formatCases(run.plannedCartons)}</strong>
      <span>{formatNumber(run.skuCount)} SKU · {formatNumber(run.warehouseCount)} kho</span>
    </div>
    {run.status === 'Pending' && <Callout tone={run.blocked ? 'danger' : 'info'}>
      {run.blocked ? 'Có ràng buộc chưa đáp ứng, chưa thể công bố.' : 'Bản này đang chờ duyệt. Nhà máy vẫn dùng lịch đã công bố.'}
    </Callout>}
    {run.rejectionReason && <Callout tone="danger">Lý do từ chối · {run.rejectionReason}</Callout>}
    {!!run.warnings?.length && <details className="plan-method">
      <summary>{run.warnings.length} lưu ý của cả phiên bản</summary><Warnings warnings={run.warnings} />
    </details>}
  </div>;
}

function Steps({ detail }: { detail: PlanDetail }) {
  const { run, lines } = detail;
  const { user } = useAuth();
  const [key, setKey] = useState(() => lineKey(lines[0]));
  const line = lines.find(l => lineKey(l) === key) ?? lines[0];
  const v2 = run.algorithmVersion === 2;
  const allowed = v2 && hasOperation(user, 'api:ProductionPlans.Analysis');
  const query = useQuery({
    queryKey: ['production-plans', run.id, 'analysis', line.productId],
    queryFn: ({ signal }) => productionPlans.analysis(run.id, line.productId, signal),
    gcTime: 0, retry: false, enabled: allowed,
  });
  const data = allowed && query.data?.productId === line.productId ? query.data : undefined;
  const analysis = data?.lines.find(l => l.month === line.month && l.warehouseId === line.warehouseId);
  const notice = !allowed ? <Callout>Bạn chưa có quyền xem phân tích dự báo của SKU.</Callout> :
    query.isPending ? <div className="plan-loading" role="status">Đang tải phân tích của {line.sku}…</div> :
    query.isError ? <EmptyState title="Không tải được phân tích" description={errorMessage(query.error)}
      action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} /> :
      <Callout tone="warn">Không có dữ liệu phân tích đã lưu cho SKU, kho và tháng này.</Callout>;
  const selection = { line, run, analysis };
  const note = overrideNote(run, line.month);
  const steps = [
    {
      title: 'Đơn đầu vào',
      description: v2 ? 'Đối chiếu đơn tham chiếu với lịch sử dùng để dự báo.' : 'Xác định đơn hợp lệ theo tháng đối chiếu của phiên bản V1.',
      content: <Sources {...selection} data={data} />,
    },
    ...(v2 ? [
      {
        title: 'So sánh dự báo',
        description: 'Xem dự báo và sai số của từng phương pháp cùng lý do hệ thống chọn một phương pháp.',
        content: analysis && <div className="sku-reason"><DemandReason inTrace f={analysis.forecast} cutoff={run.forecastAsOf} /></div>,
      },
      {
        title: 'Cân đối tồn kho',
        description: 'Tính lượng còn thiếu sau khi trừ tồn dùng được và cộng phần dự trữ an toàn.',
        content: analysis && <div className="sku-reason">
          <StockReason key={key} inTrace line={analysis} run={run} />
          <Warnings warnings={analysis.supply.warnings} />
        </div>,
      },
    ] : [{
      title: 'Tính đề xuất',
      description: run.period === 'range'
        ? 'V1 nhân số thùng tháng đối chiếu với tỷ lệ ngày đã chọn trong tháng sản xuất, làm tròn lên và chưa trừ tồn kho.'
        : 'V1 làm tròn lên số thùng đã phân bổ tại kho trong tháng đối chiếu, chưa trừ tồn kho.',
      content: <div className="sku-result">
        <span>Tháng {monthLabel(line.historyMonth)} · {formatNumber(line.orderedCartons, 3)} thùng đã đặt</span>
        <strong>Đề xuất tháng {monthLabel(line.month)} · {formatCases(line.suggestedCartons)}</strong>
      </div>,
    }]),
    {
      title: v2 ? 'Xếp dây chuyền' : 'Chia theo ngày',
      description: v2 ? 'Đối chiếu lịch theo ngày với phần đã xếp lên từng dây chuyền.' :
        'V1 chia đều kế hoạch trên các ngày sản xuất và rải phần dư để mỗi ngày chênh tối đa một thùng.',
      content: <DailySchedule key={key} {...selection} />,
    },
    {
      title: 'Kết quả',
      description: 'So sánh đề xuất với kế hoạch đã lưu và kiểm tra những thay đổi của phiên bản.',
      content: <Outcome {...selection} />,
    },
  ];
  return <RunTrace steps={steps.map(step => ({ ...step, content: <Card key={key}>
    <div className="plan-stack">{v2 && !analysis && notice}{step.content}</div>
  </Card> }))}>
    <Card><LinePicker line={line} lines={lines} select={l => setKey(lineKey(l))} /></Card>
    {note ? <Callout tone="warn">{note}</Callout> : analysis?.coveredByMonthlyPlan ? <Callout>
      Khi lập bản năm, hệ thống giữ {formatCases(line.plannedCartons)} và lịch của bản tháng đã công bố làm cơ sở.
      Dự báo và đề xuất thuộc bản năm. Khi tính tồn, hệ thống ưu tiên lịch theo khoảng ngày đã công bố cho các ngày trùng nhau.
    </Callout> : run.status === 'Published' && run.period === 'year' && !run.activeMonths.includes(line.month) &&
      <Callout tone="warn">Đây là số liệu đã lưu trong bản năm. Nhà máy đang dùng lịch tháng riêng cho tháng {monthLabel(line.month)}.</Callout>}
  </RunTrace>;
}

export function PlanTrace({ detail }: { detail: PlanDetail }) {
  const { run } = detail;
  return <div className="plan-stack plan-trace">
    <PageHeader back={'/production-plans/' + run.id} title={<h1>Các bước lập kế hoạch sản xuất</h1>}
      chips={<StatusChip value={statusLabels[run.status]} />}
      subtitle={<>{periodLabel(run)} · Bản {run.revision} · Master Plan V{run.algorithmVersion ?? 1}
        {' · '}{run.createdBy} · {formatDateTime(run.createdAt)} · {formatNumber(detail.lines.length)} dòng</>} />
    {detail.lines.length ? <Steps detail={detail} /> : <EmptyState title="Phiên bản này không có dòng kế hoạch." />}
  </div>;
}
