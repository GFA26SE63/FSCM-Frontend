import { useState } from 'react';
import { addDays, formatDate, parseIso } from '@/shared/lib/dates';
import { formatCases, formatNumber, formatPercent } from '@/shared/lib/format';
import { Callout, Checkbox, SimpleTable } from '@/shared/ui';
import type { AnalysisLine, Forecast, PlanLine, PlanRun } from './api';
import { monthLabel } from './planning';

const methodNames: Record<string, string> = {
  reference: 'Kỳ đối chiếu',
  lastClosed: 'Tháng đã chốt gần nhất',
  average6: 'Trung bình 6 tháng',
  average12: 'Trung bình 12 tháng',
  average24: 'Trung bình 24 tháng',
  seasonal: 'Trung bình và cùng kỳ',
  seasonWindow: 'Trung bình và cùng mùa',
  trend: 'Điều chỉnh theo xu hướng',
  sparse: 'Nhu cầu gián đoạn',
};
const confidence = { high: 'Cao', medium: 'Trung bình', low: 'Thấp' };
const qty = (n: number) => formatNumber(n, 3);
const wape = (n: number | null) => n == null ? 'Chưa đủ dữ liệu' : formatPercent(n, 2);

export function DemandReason({ f, cutoff, inTrace }: { f: Forecast; cutoff?: string | null; inTrace?: boolean }) {
  return <section>
    <h3>{!inTrace && '1. '}Dự báo nhu cầu · {formatNumber(f.forecast, 6)} thùng</h3>
    <div><strong>{methodNames[f.method] ?? f.method}</strong> · {f.formula}</div>
    <div>{f.explanation}</div>
    <dl className="plan-metrics">
      <div><dt>Tháng có đơn</dt><dd>{f.activeMonths}/{f.historyMonths}</dd></div>
      <div><dt>3 tháng gần nhất so với 3 tháng trước</dt>
        <dd>{f.trendPercent == null ? 'Chưa so sánh được' : (f.trendPercent > 0 ? '+' : '') + formatPercent(f.trendPercent, 1)}</dd></div>
      <div><dt>Sai số kiểm tra (WAPE)</dt><dd>{wape(f.wapePercent)}</dd></div>
      <div><dt>Độ tin cậy</dt><dd>{confidence[f.confidence]}</dd></div>
    </dl>
    <details className="plan-method" open={inTrace}>
      <summary>So sánh các phương pháp dự báo</summary>
      {f.lastClosedCartons != null && <p>Tháng đã chốt gần nhất{cutoff && ' (' + monthLabel(cutoff) + ')'} có {qty(f.lastClosedCartons)} thùng.
        {' '}Kỳ tham chiếu đã chọn chỉ dùng để đối chiếu và tra đơn.</p>}
      <p>Trung bình tối đa 6, 12 và 24 tháng lần lượt là {qty(f.average6)}, {qty(f.average12)} và {qty(f.average24)} thùng/tháng.
        {f.seasonalMonth && f.seasonalCartons != null && <> Cùng kỳ {monthLabel(f.seasonalMonth)} có {qty(f.seasonalCartons)} thùng.</>}
        {f.season && <> {f.season}.</>}</p>
      <p>Khoảng cách dự báo {f.horizonMonths} tháng · {f.validationMonths} tháng kiểm tra.
        {' '}WAPE là tổng sai lệch tuyệt đối chia cho tổng lượng đặt thực tế. Giá trị càng thấp, dự báo càng sát lịch sử.</p>
      {inTrace && <p>Khi kiểm tra, hệ thống chỉ dùng dữ liệu đã chốt trước từng mốc dự báo. Cần tối thiểu 6 tháng huấn luyện
        và 3 tháng kiểm tra. Với chuỗi đủ dữ liệu, chỉ đổi phương pháp cơ sở khi mức giảm sai số vượt một sai số chuẩn.</p>}
      <SimpleTable compact rows={f.candidates} paginate={false} empty="Phiên bản này không lưu các phương pháp để so sánh." columns={[
        { header: 'Phương pháp', cell: c => c.method === f.method
          ? <strong className="text-primary">{methodNames[c.method] ?? c.method} · Đã chọn</strong> : methodNames[c.method] ?? c.method },
        { header: 'Dự báo (thùng)', align: 'right', cell: c => formatNumber(c.forecast, 6) },
        { header: 'WAPE', align: 'right', cell: c => wape(c.wapePercent) },
      ]} />
    </details>
  </section>;
}

export function StockReason({ line, period, inTrace }: { line: AnalysisLine; period: PlanRun['period']; inTrace?: boolean }) {
  const { supply: s } = line;
  // Keep the decisive fraction visible when a rounded net requirement would suggest one carton less.
  const [precise, setPrecise] = useState(Math.ceil(Number(s.netRequirement.toFixed(3))) !== s.suggestedCartons);
  const full = [s.openingStock, s.inboundCartons, s.priorConsumption, s.expiredCartons, s.deferredCartons,
    s.usableStock, s.forecast, s.netRequirement, s.closingStock].some(n => n !== Number(n.toFixed(3)));
  const amount = (n: number) => formatNumber(n, precise ? 10 : 3);
  const first = parseIso(line.month);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const preceding = addDays(line.month, -1);
  const rolled = line.stockAsOf === line.month;
  return <section>
    <h3>{!inTrace && '2. '}Tồn kho có thể bù nhu cầu · {amount(s.usableStock)} thùng</h3>
    {full && <Checkbox checked={precise} onChange={setPrecise} label="Hiện đầy đủ chữ số thập phân trong phép tính tồn kho và sản lượng" />}
    <div className="sku-formula">
      {amount(s.openingStock)} tồn đầu + {amount(s.inboundCartons)} đang về − {amount(s.priorConsumption)} dùng trước kỳ
      {' '}− {amount(s.expiredCartons)} không đủ hạn sử dụng − {amount(s.deferredCartons)} đến muộn
      {' '}→ <strong>{amount(s.usableStock)} thùng</strong>
    </div>
    {rolled ? <div className="muted small">Tồn đầu kỳ chuyển từ cuối tháng {monthLabel(preceding)}.
      {period === 'month'
        ? ' FSCM ưu tiên bản tháng đã công bố, sau đó đến bản năm đang áp dụng. Nếu chưa có kế hoạch, FSCM dự báo lần lượt các tháng trước.'
        : ' FSCM tính lần lượt từng tháng và ưu tiên bản tháng đã công bố.'}</div>
      : s.priorConsumption > 0 && line.stockAsOf && <div className="muted small">
      Từ {formatDate(line.stockAsOf)} đến {formatDate(preceding)}, FSCM chia đều mức mua trung bình
      {' '}của tối đa 6 tháng gần nhất ({amount(line.forecast.average6)} thùng/tháng) theo từng ngày.
      {' '}Ước tính dùng {amount(s.priorConsumption)} thùng trước kỳ, giới hạn theo các lô đủ điều kiện từng ngày.
    </div>}
    <div className="muted small">Ưu tiên dùng lô hết hạn trước. Hạn dùng {s.shelfLifeDays == null ? 'chưa cấu hình' : s.shelfLifeDays + ' ngày'},
      {' '}cần còn tối thiểu {s.minimumRemainingDays} ngày. Hàng đến muộn được chuyển sang kỳ sau.</div>
    <h3>{!inTrace && '3. '}Bù thiếu và dự trữ · {formatCases(s.suggestedCartons)} đề xuất</h3>
    <div>Tồn an toàn = {amount(s.forecast)} × {s.safetyDays} ngày / {days} ngày trong tháng
      {' '}→ <strong>{formatCases(s.safetyCartons)}</strong> sau làm tròn lên.
      {s.safetyDays === 0 && ' Khi chưa cấu hình, số ngày an toàn mặc định là 0.'}</div>
    <div>Nhu cầu cần bù = {amount(s.forecast)} + {amount(s.safetyCartons)} − {amount(s.usableStock)}
      {' '}→ <strong>{amount(s.netRequirement)} thùng</strong> (tối thiểu 0). Làm tròn lên từng thùng cho từng kho.</div>
    <div>Tồn cuối kỳ dự kiến {(s.fixedProduction ?? s.suggestedCartons) !== line.plannedCartons
      ? 'theo số lượng dùng khi dự báo' : 'theo kế hoạch'} · <strong>{amount(s.closingStock)} thùng</strong></div>
  </section>;
}

function comparisonDelta(prev: number, next: number) {
  const delta = next - prev;
  const change = delta === 0 ? 'không đổi' : (delta > 0 ? 'tăng ' : 'giảm ') + formatCases(Math.abs(delta));
  return formatNumber(prev) + ' → ' + formatCases(next) + ' (' + change + ')';
}

export function PlanComparison({ line }: { line: AnalysisLine }) {
  const { comparison: prior, coveredByMonthlyPlan: covered } = line;
  if (!prior) return null;
  const showSuggestion = prior.previousSuggestedCartons !== prior.previousPlannedCartons ||
    line.suggestedCartons !== line.plannedCartons;
  return <section>
    <h3>So với {prior.period === 'month' ? 'kế hoạch tháng' : 'kế hoạch năm'} · Bản {prior.revision}</h3>
    <div><strong>{covered ? 'Kế hoạch theo bản tháng' : 'Kế hoạch'}</strong>
      {' · '}{comparisonDelta(prior.previousPlannedCartons, line.plannedCartons)}</div>
    {showSuggestion && <div>{covered ? 'Đề xuất khi lập bản năm' : 'Đề xuất'}
      {' · '}{comparisonDelta(prior.previousSuggestedCartons, line.suggestedCartons)}</div>}
    {prior.reasons.length > 0 && <ul className="plan-warnings">
      {prior.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
    </ul>}
  </section>;
}

export function ProductionReason({ line, source, run }: { line: AnalysisLine; source?: PlanLine | null; run: PlanRun }) {
  const { forecast, supply, schedule, coveredByMonthlyPlan: covered } = line;
  const warnings = [...new Set([...supply.warnings, ...schedule.warnings])];
  const adjusted = !covered && (line.plannedCartons !== line.suggestedCartons ||
    (source?.previousCartons != null && source.previousCartons !== line.plannedCartons));
  return <div className="sku-reason">
    {!covered && (schedule.blocked || !!schedule.unassignedCartons) && <Callout tone={schedule.blocked ? 'danger' : 'warn'}>
      {schedule.blocked ? 'Chưa thể công bố cho nhà máy.' : 'Cần kiểm tra trước khi duyệt.'}
      {!!schedule.unassignedCartons && ' Chưa xếp được ' + formatCases(schedule.unassignedCartons) + ' vào dây chuyền.'}
    </Callout>}
    {warnings.length > 0 && <Callout tone="warn"><strong>Lưu ý tại {line.warehouseCode}</strong>
      <ul className="plan-warnings">{warnings.map(w => <li key={w}>{w}</li>)}</ul>
    </Callout>}
    <PlanComparison line={line} />
    <DemandReason f={forecast} cutoff={run.forecastAsOf} />
    <StockReason line={line} period={run.period} />
    <section>
      <h3>4. Kế hoạch sản xuất{covered && ' theo bản tháng'} · {formatCases(line.plannedCartons)}</h3>
      {covered && <div>FSCM dùng {formatCases(supply.fixedProduction)} của kế hoạch tháng {monthLabel(line.month)} để tính tồn cuối kỳ.</div>}
      {adjusted && <div>
        Đề xuất {formatCases(line.suggestedCartons)}{source?.previousCartons != null && ' · Bản trước ' + formatCases(source.previousCartons)}
        {' '}→ Chốt {formatCases(line.plannedCartons)}{run.reason && ' · ' + run.reason}
      </div>}
      <div>{schedule.workingDays} ngày làm việc trong tháng · Vận chuyển {schedule.transitDays} ngày đến {line.warehouseName}</div>
      {schedule.lines.map(l => <details className="plan-method" key={l.code}>
        <summary>{l.code} · {formatCases(l.cartons)} · Công suất {l.capacityPerDay == null ? 'chưa cấu hình' : formatCases(l.capacityPerDay) + '/ngày'}</summary>
        <dl className="sku-days">
          {l.dailyCartons.map((n, day) => <div key={day}><dt>Ngày {day + 1}</dt><dd>{formatCases(n)}</dd></div>)}
        </dl>
      </details>)}
    </section>
  </div>;
}
