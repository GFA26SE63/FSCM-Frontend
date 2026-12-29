import { useState } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { addDays, daysBetween, formatDate, formatDateTime, vietnamDate } from '@/shared/lib/dates';
import { formatCases } from '@/shared/lib/format';
import { Link, useParams } from '@/shared/router/compat';
import { useDateParam, useQueryParams, useStringParam } from '@/shared/router/listState';
import { AdvancedFilterCard, Button, Card, EmptyState, FormField, Input, PageHeader, Select, SimpleTable, StatusChip } from '@/shared/ui';
import { productionPlans, type PlanDates, type PlanRun } from './api';
import { PlanDialog } from './PlanDialog';
import { RunDetail } from './RunDetail';
import { PlanTrace } from './PlanTrace';
import { coverageLabel, defaultDates, historyLabel, latestHistoryStart, periodLabel, publicationDate, statusLabels } from './planning';
import './production-plans.css';

function QueryNotice({ query }: { query: UseQueryResult<unknown> }) {
  if (query.isError) return <EmptyState title="Không tải được kế hoạch" description={errorMessage(query.error)}
    action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />;
  return <div role="status" aria-busy="true" className="plan-loading">Đang tải kế hoạch…</div>;
}

function GenerateForm() {
  const today = vietnamDate();
  const settings = useQuery({ queryKey: ['production-plans', 'settings'], queryFn: productionPlans.settings, staleTime: 0 });
  const rawFiscal = settings.data?.fiscalYearStartMonth;
  const fiscalMonth = typeof rawFiscal === 'number' && rawFiscal >= 1 && rawFiscal <= 12 ? rawFiscal : 1;
  const padFiscal = String(fiscalMonth).padStart(2, '0');
  const [rawDates, setDates] = useState(() => defaultDates('month', today));
  const [confirming, setConfirming] = useState(false);
  const dates = rawDates.period === 'year' && rawDates.startDate.slice(5, 7) !== padFiscal
    ? defaultDates('year', today, fiscalMonth) : rawDates;
  const { period, startDate, endDate } = dates;
  const bounds = defaultDates(period, today, fiscalMonth);
  const isYear = period === 'year';
  const isRange = period === 'range';
  const historyMax = isRange ? latestHistoryStart(dates, today) : bounds.historyStart;
  const endMax = startDate && startDate < '9998-01-01' ? addDays(startDate, 365) : '9998-12-31';
  const rangeDays = isRange && startDate && endDate ? daysBetween(startDate, endDate) + 1 : 0;
  const rangeError = !isRange || !startDate || !endDate ? null
    : startDate < bounds.startDate ? 'Chọn ngày bắt đầu từ ngày mai.'
    : rangeDays < 1 ? 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.'
    : rangeDays > 366 ? 'Khoảng sản xuất tối đa là 366 ngày.' : null;
  const display = (iso: string) => isYear ? iso.split('-')[0] : iso.slice(0, 7);
  const first = (raw: string) => raw && raw + (isYear ? `-${padFiscal}-01` : '-01');
  function updateRange(change: Partial<PlanDates>) {
    const next = { ...dates, ...change };
    const latest = latestHistoryStart(next, today);
    if (dates.historyStart === historyMax || dates.historyStart > latest) next.historyStart = latest;
    setDates(next);
  }

  return <Card title="Lập kế hoạch tự động">
    <form className="plan-fields" onSubmit={e => { e.preventDefault(); setConfirming(true); }}>
      <FormField label="Kỳ sản xuất">
        <Select value={period} options={[{ value: 'month', label: 'Theo tháng' },
          { value: 'year', label: fiscalMonth === 1 ? 'Theo năm' : `Theo năm tài chính (T${fiscalMonth})` },
          { value: 'range', label: 'Khoảng ngày tùy chọn' }]}
          onChange={e => setDates(defaultDates(e.target.value as PlanDates['period'], today, fiscalMonth))} />
      </FormField>
      {isRange ? <>
        <FormField label="Từ ngày">
          <Input type="date" required value={startDate} min={bounds.startDate} max="9998-12-31"
            onChange={e => updateRange({ startDate: e.target.value })} />
        </FormField>
        <FormField label="Đến ngày">
          <Input type="date" required value={endDate} min={startDate || bounds.startDate} max={endMax}
            onChange={e => updateRange({ endDate: e.target.value })} />
        </FormField>
      </> : <FormField label={isYear ? (fiscalMonth === 1 ? 'Năm sản xuất' : 'Năm bắt đầu kỳ tài chính') : 'Tháng sản xuất'}>
        <Input type={isYear ? 'number' : 'month'} required value={display(dates.startDate)}
          min={display(bounds.startDate)} max={isYear ? (fiscalMonth > 1 ? 9997 : 9998) : '9998-12'}
          onChange={e => setDates({ ...dates, startDate: first(e.target.value) })} />
      </FormField>}
      <FormField label={isRange ? 'Tháng tham chiếu đầu tiên' : isYear ? (fiscalMonth === 1 ? 'Năm tham chiếu' : 'Năm tài chính tham chiếu') : 'Tháng tham chiếu'}>
        <Input type={isYear ? 'number' : 'month'} required value={display(dates.historyStart)}
          min={isYear ? 1000 : '1000-01'} max={display(historyMax)}
          onChange={e => setDates({ ...dates, historyStart: first(e.target.value) })} />
      </FormField>
      <Button type="submit" variant="primary">Chạy lập kế hoạch</Button>
    </form>
    {isYear && fiscalMonth !== 1 && startDate && dates.historyStart && <p className="plan-note" aria-live="polite">
      <strong>{periodLabel(dates)}</strong> · Đối chiếu {historyLabel(dates).toLowerCase()} (năm tài chính bắt đầu từ tháng {padFiscal}).
    </p>}
    {isRange && <p className="plan-note" aria-live="polite">
      {rangeError ? <strong className="text-danger">{rangeError}</strong> : <>
        {rangeDays > 0 && dates.historyStart && <><strong>{periodLabel(dates)} · {rangeDays} ngày</strong> · Đối chiếu {historyLabel(dates).toLowerCase()}. </>}
        Chọn từ ngày mai, tối đa 366 ngày tính cả hai đầu. Hàng có thể đến kho sau ngày kết thúc.
      </>}
    </p>}
    {confirming && <PlanDialog action={{ type: 'generate', dates }} onClose={() => setConfirming(false)} />}
  </Card>;
}

function RunHistory({ query }: { query: UseQueryResult<PlanRun[]> }) {
  const runs = query.data ?? [];
  const [status, setStatus] = useStringParam('status');
  const [period, setPeriod] = useStringParam('period');
  const [from, setFrom] = useDateParam('from');
  const [to, setTo] = useDateParam('to');
  const { setParams } = useQueryParams();
  const options = Object.entries(statusLabels).map(([value, label]) => ({ value, label }));
  const rows = runs.filter(run => (!status || run.status === status) && (!period || period === run.period) &&
    (!from || run.endDate >= from) && (!to || run.startDate <= to));
  return <>
    <AdvancedFilterCard>
      <FormField label="Loại kế hoạch"><Select value={period} placeholder="Tất cả" options={[
        { value: 'month', label: 'Theo tháng' }, { value: 'year', label: 'Theo năm' }, { value: 'range', label: 'Khoảng ngày' },
      ]} onChange={event => setPeriod(event.target.value)} /></FormField>
      <FormField label="Trạng thái"><Select value={status} options={options} placeholder="Tất cả trạng thái"
        onChange={event => setStatus(event.target.value)} /></FormField>
      <FormField label="Từ ngày"><Input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></FormField>
      <FormField label="Đến ngày"><Input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></FormField>
      <Button onClick={() => setParams({ status: null, period: null, from: null, to: null })}>Xóa lọc</Button>
    </AdvancedFilterCard>
    <Card title="Danh sách kế hoạch sản xuất" actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
    {!query.isSuccess ? <QueryNotice query={query} /> : runs.length === 0 ? <EmptyState title="Chưa có kế hoạch sản xuất" /> :
      <div className="plan-wide plan-history"><SimpleTable rows={rows} resetPageKey={[status, period, from, to].join('|')} empty="Không có kế hoạch phù hợp."
        columns={[
          { header: 'Kỳ sản xuất', cell: r => <><Link to={'/production-plans/' + r.id} className="bold"
            aria-label={periodLabel(r) + ' · Bản ' + r.revision}>{periodLabel(r)}</Link>
            <div className="small"><Link to={'/production-plans/' + r.id + '/trace'}>Xem các bước</Link></div></> },
          { header: 'Phiên bản', cell: r => <strong className="plan-revision">Bản {r.revision}</strong> },
          {
            header: 'Kỳ tham chiếu',
            cell: r => <>{historyLabel(r)}
              {r.algorithmVersion === 2 && <div className="small muted">V2{r.forecastAsOf && ' · Chốt ' + formatDate(r.forecastAsOf)}</div>}
            </>,
          },
          { header: 'Người lập', cell: r => <>{r.createdBy}
            {!r.reason && <div className="small muted">{formatDateTime(r.createdAt)}</div>}</> },
          { header: 'Ngày chỉnh sửa', cell: r => r.reason ? formatDateTime(r.createdAt) : '—' },
          { header: 'Ngày công bố', cell: r => {
            const date = publicationDate(r);
            return date ? <>{formatDateTime(date)}
              {!r.reviewedAt && <div className="small muted">{r.createdBy === 'Hệ thống' ? 'Tự động' : 'Công bố trực tiếp'}</div>}</> : '—';
          } },
          { header: 'Người duyệt', cell: r => publicationDate(r) ? r.reviewedBy ?? '—' : '—' },
          { header: 'Quy mô', cell: r => <>{r.skuCount} SKU · {r.warehouseCount} kho</> },
          { header: 'Sản lượng từng bản', align: 'right', cell: r => <strong>{formatCases(r.plannedCartons)}</strong> },
          { header: 'Trạng thái', cell: r => <><StatusChip value={statusLabels[r.status]} />
            {r.status === 'Rejected' && r.reviewedBy && <div className="small muted">{r.reviewedBy} từ chối</div>}
            {r.status === 'Pending' && (r.blocked
              ? <div className="small text-danger">Chưa thể công bố</div>
              : !!r.warnings?.length && <div className="small">{r.warnings.length} lưu ý cần xác nhận</div>)}
            {coverageLabel(r) && <div className="small">{coverageLabel(r)}</div>}</> },
        ]} /></div>}
    </Card>
  </>;
}

function useRuns() {
  return useQuery({ queryKey: ['production-plans'], queryFn: productionPlans.list, staleTime: 0 });
}

export function ProductionPlansPage() {
  const { user } = useAuth();
  const runs = useRuns();
  return <div className="plan-stack">
    <PageHeader title={<h1>Kế hoạch sản xuất</h1>} />
    {hasOperation(user, 'api:ProductionPlans.Generate') && <GenerateForm />}
    <RunHistory query={runs} />
  </div>;
}

function usePlanDetail() {
  const { planId } = useParams<{ planId: string }>();
  return useQuery({ queryKey: ['production-plans', planId], queryFn: () => productionPlans.get(planId), staleTime: 0 });
}

export function ProductionPlanTracePage() {
  const detail = usePlanDetail();
  if (!detail.isSuccess) return <><PageHeader title="Các bước lập kế hoạch" back="/production-plans" /><QueryNotice query={detail} /></>;
  return <PlanTrace key={detail.data.run.id} detail={detail.data} />;
}

export function ProductionPlanDetailPage() {
  const detail = usePlanDetail();
  const runs = useRuns();
  if (!detail.isSuccess) return <><PageHeader title="Chi tiết kế hoạch" back="/production-plans" /><QueryNotice query={detail} /></>;
  if (!runs.isSuccess) return <><PageHeader title="Chi tiết kế hoạch" back="/production-plans" /><QueryNotice query={runs} /></>;
  return <RunDetail key={detail.data.run.id} detail={detail.data} runs={runs.data} />;
}
