import { useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { formatDate, formatDateTime, vietnamDate } from '@/shared/lib/dates';
import { formatCases, formatNumber } from '@/shared/lib/format';
import { Link } from '@/shared/router/compat';
import { Button, Callout, Card, PageHeader, StatusChip } from '@/shared/ui';
import type { FiscalYearOption, PlanDetail, PlanRun } from './api';
import { PlanDialog, type PlanAction } from './PlanDialog';
import { RunBreakdown } from './RunBreakdown';
import { PlanCalendar } from './PlanCalendar';
import { changed, coverageLabel, factorySchedule, fiscalYearForRun, historyLabel, monthLabel, publicationDate, runLabel, statusLabels } from './planning';

function RunSummary({ detail, runs }: { detail: PlanDetail; runs: PlanRun[] }) {
  const { run } = detail;
  const schedule = factorySchedule(detail, runs);
  const effective = run.effectiveCartons ?? schedule?.total;
  const coverage = coverageLabel(run);
  const publishedAt = publicationDate(run);
  const v2 = run.algorithmVersion === 2;
  return <Card>
    <dl className="plan-metrics">
      <div><dt>{schedule ? 'Bản năm' : 'Sản lượng cả kỳ'}</dt><dd className="text-primary">{formatCases(run.plannedCartons)}</dd>
        {coverage && <dd className="small muted">{coverage}</dd>}</div>
      {effective !== undefined && <div><dt>Lịch nhà máy</dt><dd className="text-primary">
        {effective === null ? 'Chưa xác định' : formatCases(effective)}</dd></div>}
      <div><dt>Phạm vi</dt><dd>{formatNumber(run.skuCount)} SKU · {formatNumber(run.warehouseCount)} kho</dd></div>
      <div><dt>Đơn hàng tham chiếu</dt><dd>{historyLabel(run)}</dd></div>
      {v2 && <div><dt>Master Plan V2</dt><dd>{run.forecastAsOf ? 'Chốt ' + formatDate(run.forecastAsOf) : 'Dự báo nhu cầu'}</dd></div>}
      <div><dt>{run.reason ? 'Người điều chỉnh' : 'Người lập'}{publishedAt && !run.reviewedAt && ' và công bố'}</dt><dd>{run.createdBy}</dd>
        <dd className="muted small">{formatDateTime(run.createdAt)}</dd></div>
      {publishedAt && run.reviewedAt && <div><dt>Người duyệt</dt>
        <dd>{run.reviewedBy ?? '—'}</dd><dd className="muted small">Công bố {formatDateTime(publishedAt)}</dd></div>}
      {run.status === 'Rejected' && <div><dt>Người từ chối</dt><dd>{run.reviewedBy ?? '—'}</dd>
        <dd className="muted small">{formatDateTime(run.reviewedAt)}</dd></div>}
    </dl>
    {run.blocked && <Callout tone="danger"><strong>Chưa thể công bố.</strong> Cần điều chỉnh sản lượng hoặc cập nhật quy chuẩn và chạy lại kế hoạch.</Callout>}
    {!!run.warnings?.length && <Callout tone="warn">
      <strong>Lưu ý khi xếp lịch</strong>
      <div>{run.warnings[0]}</div>
      {run.warnings.length > 1 && <details className="plan-method">
        <summary>Xem thêm {run.warnings.length - 1} lưu ý</summary>
        <ul>{run.warnings.slice(1).map((warning, i) => <li key={i}>{warning}</li>)}</ul>
      </details>}
    </Callout>}
    {run.reason && <p><strong>Lý do điều chỉnh</strong> · {run.reason}</p>}
    {run.rejectionReason && <p className="text-danger"><strong>Lý do từ chối</strong> · {run.rejectionReason}</p>}
    {!!run.overriddenDates?.length && !schedule && <Callout tone="warn">
      Sản lượng trên trang này là số liệu đã lưu của phiên bản. Nhà máy dùng lịch khác cho {run.overriddenDates.length} ngày đã được thay thế.
      {run.period === 'range' && ' Không thể điều chỉnh một bản theo khoảng ngày đã bị thay thế.'}
      <details className="plan-method"><summary>Xem ngày đã được thay thế</summary>
        {run.overriddenDates.map(day => formatDate(day)).join(', ')}
      </details>
    </Callout>}
    {effective === null && <Callout tone="warn">Chưa đối chiếu đủ các tháng đã công bố. Tải lại trang để cập nhật lịch nhà máy.</Callout>}
    {schedule && schedule.substitutions.length > 0 && <Callout tone="info">
      Nhà máy dùng kế hoạch tháng riêng thay cho phần tương ứng của bản năm.
      {schedule.substitutions.map(({ month, replaced }) => <div key={month.id}>
        <Link to={'/production-plans/' + month.id}>Tháng {monthLabel(month.startDate)} dùng {formatCases(month.plannedCartons)} thay {formatCases(replaced)}</Link>
      </div>)}
    </Callout>}
    {run.status === 'Pending' && <Callout>Nhà máy vẫn xem lịch đã công bố cho đến khi quản trị viên duyệt bản này.</Callout>}
    <details className="plan-method">
      <summary>Cách tính sản lượng và số đơn</summary>
      <ul>
        <li>FSCM xác định tháng tham chiếu theo ngày khách đặt đơn bán hàng gốc (SO), tính theo giờ Việt Nam. Chỉ tính SKU đang phát hành,
          kho đang hoạt động và số thùng đã phân bổ cho kho mà chưa bị hủy hoặc giải phóng.</li>
        <li>Với từng SKU tại mỗi kho, FSCM chỉ đếm mỗi SO một lần dù đơn được tách thành nhiều đơn giao hàng (DO) hợp lệ hoặc lấy hàng từ nhiều lô.
          Một SO có thể liên quan đến nhiều kho hoặc SKU nên không cộng số đơn giữa các dòng.</li>
        {v2 ? <>
          <li>FSCM so sánh các phương pháp dự báo trên tối đa 24 tháng trọn vẹn. Kỳ tham chiếu dùng để hiển thị số đơn, số thùng đã đặt và tra đơn gốc.</li>
          <li>Khi lập riêng một tháng, FSCM tính tồn từ đầu năm sản xuất hoặc từ tháng tới nếu lập cho năm nay.
            Tồn cuối tháng chuyển sang tháng sau. Nếu trùng ngày, FSCM ưu tiên lịch theo khoảng ngày đã công bố,
            sau đó đến lịch tháng và lịch năm.</li>
          <li>Đề xuất sản xuất bằng nhu cầu dự báo cộng tồn an toàn, trừ tồn dùng được kể cả hàng sắp về đủ điều kiện.
            FSCM làm tròn lên đến thùng nguyên và không đề xuất số âm.</li>
          <li>Lịch theo ngày tính đến ngày làm việc, giới hạn dây chuyền và thời gian vận chuyển đã cấu hình.</li>
        </> : <>
          <li>Đề xuất dựa trên số thùng của từng SKU tại từng kho trong tháng tham chiếu, làm tròn lên.
            {run.period === 'year' && ' Kế hoạch năm dùng tháng tương ứng của năm tham chiếu. Tháng không có nhu cầu được tính bằng 0.'}</li>
          <li>FSCM chia đều số thùng theo ngày làm việc. Nếu phép chia có dư, hệ thống rải số thùng dư
            vào các ngày khác nhau để mức chênh lệch tối đa là một thùng trên mỗi dòng. Khi điều chỉnh, FSCM chia lại số thùng của dòng đó.</li>
          <li>Nhà máy dự kiến xuất hàng ngay trong ngày sản xuất. Hàng dự kiến sẵn sàng tại kho từ ngày hôm sau.</li>
        </>}
        {run.period === 'range' && <li>Với tháng chỉ chọn một phần, FSCM tính nhu cầu theo tỷ lệ số ngày đã chọn trên tổng số ngày trong tháng.
          Hàng có thể đến kho sau ngày kết thúc sản xuất.</li>}
      </ul>
    </details>
  </Card>;
}

export function RunDetail({ detail, runs, fiscalYears }: { detail: PlanDetail; runs: PlanRun[]; fiscalYears?: FiscalYearOption[] }) {
  const { user } = useAuth();
  const { run, lines } = detail;
  const [action, setAction] = useState<PlanAction | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const today = vietnamDate();
  const matchedYear = fiscalYearForRun(run, fiscalYears);
  const samePeriod = runs.filter(r => r.period === run.period && r.startDate === run.startDate && r.endDate === run.endDate);
  const pending = samePeriod.find(r => r.status === 'Pending' && r.revision > run.revision);
  const overrides = new Set(runs.filter(r => run.period === 'year' && r.period === 'month' &&
    r.status === 'Published').map(r => r.startDate));
  for (const day of run.overriddenDates ?? []) overrides.add(day.slice(0, 7) + '-01');
  const started = (month: string) => month <= today && run.startDate <= today;
  const reviewable = run.status === 'Pending' && run.endDate > today &&
    (run.startDate > today || (run.reason !== null &&
      samePeriod.some(r => r.status === 'Published' && r.historyStart === run.historyStart))) &&
    !lines.some(l => l.previousCartons !== null && (overrides.has(l.month) ||
      (started(l.month) && l.previousCartons !== l.plannedCartons)));
  const editableMonths = new Set<string>();
  const maskedRange = run.period === 'range' && run.status === 'Published' && !!run.overriddenDates?.length;
  if (!pending && !maskedRange && hasOperation(user, 'api:ProductionPlans.Adjust')) {
    for (const line of lines) {
      if (!started(line.month) && !overrides.has(line.month) &&
        (reviewable || (run.status === 'Published' && run.activeMonths.includes(line.month)))) editableMonths.add(line.month);
    }
  }
  const mayRerun = run.status === 'Rejected' && !!matchedYear?.canPlan && hasOperation(user, 'api:ProductionPlans.Generate');
  const mayDecide = run.status === 'Pending' && user?.role === 'Admin';
  return <div className="plan-stack">
    <PageHeader back="/production-plans" title={<h1>{runLabel(run, fiscalYears)} · Bản {run.revision}</h1>}
      chips={<StatusChip value={statusLabels[run.status]} />} actions={!draft && <div className="plan-actions">
        <Link className="btn" to={'/production-plans/' + run.id + '/trace'}>Xem các bước lập kế hoạch</Link>
        {mayRerun && matchedYear && <Button onClick={() => setAction({ type: 'generate', fiscalYear: matchedYear, rerun: true })}>Lập lại kế hoạch</Button>}
        {mayDecide && <>
          <Button variant="danger" onClick={() => setAction({ type: 'reject', run })}>Từ chối</Button>
          {reviewable && !run.blocked && <Button variant="primary" onClick={() =>
            setAction({ type: 'approve', run, changes: lines.filter(changed) })}>Duyệt kế hoạch</Button>}
        </>}
      </div>} />
    {pending && <Callout tone="warn">Có bản mới hơn đang chờ duyệt. <Link to={'/production-plans/' + pending.id}>
      Xem bản {pending.revision}</Link></Callout>}
    {run.status === 'Pending' && !reviewable && <Callout tone="warn">
      Kỳ cần thay đổi đã bắt đầu hoặc đã có lịch khác thay thế. Không thể duyệt bản này.</Callout>}
    <RunSummary detail={detail} runs={runs} />
    <PlanCalendar key={run.id} detail={detail} />
    <RunBreakdown detail={detail} editableMonths={editableMonths} onSubmit={setAction}
      draft={draft} setDraft={setDraft} />
    {action && <PlanDialog action={action} onClose={() => setAction(null)} />}
  </div>;
}
