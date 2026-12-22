import { useState } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { formatDate, formatDateTime, vietnamDate } from '@/shared/lib/dates';
import { formatCases } from '@/shared/lib/format';
import { Link, useParams } from '@/shared/router/compat';
import { useStringParam } from '@/shared/router/listState';
import { Button, Card, EmptyState, FormField, Input, PageHeader, Select, SimpleTable, StatusChip } from '@/shared/ui';
import { productionPlans, type PlanDates, type PlanRun } from './api';
import { PlanDialog } from './PlanDialog';
import { RunDetail } from './RunDetail';
import { PlanTrace } from './PlanTrace';
import { defaultDates, periodLabel, publicationDate, statusLabels } from './planning';
import './production-plans.css';

function QueryNotice({ query }: { query: UseQueryResult<unknown> }) {
  if (query.isError) return <EmptyState title="Không tải được kế hoạch" description={errorMessage(query.error)}
    action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />;
  return <div role="status" aria-busy="true" className="plan-loading">Đang tải kế hoạch…</div>;
}

function GenerateForm() {
  const today = vietnamDate();
  const [dates, setDates] = useState(() => defaultDates('month', today));
  const [confirming, setConfirming] = useState(false);
  const { period } = dates;
  const bounds = defaultDates(period, today);
  const isYear = period === 'year';
  const display = (iso: string) => isYear ? iso.split('-')[0] : iso.slice(0, 7);
  const first = (raw: string) => raw && raw + (isYear ? '-01-01' : '-01');

  return <Card title="Lập kế hoạch tự động">
    <form className="plan-fields" onSubmit={e => { e.preventDefault(); setConfirming(true); }}>
      <FormField label="Kỳ sản xuất">
        <Select value={period} options={[{ value: 'month', label: 'Theo tháng' }, { value: 'year', label: 'Theo năm' }]}
          onChange={e => setDates(defaultDates(e.target.value as PlanDates['period'], today))} />
      </FormField>
      <FormField label={isYear ? 'Năm sản xuất' : 'Tháng sản xuất'}>
        <Input type={isYear ? 'number' : 'month'} required value={display(dates.startDate)}
          min={display(bounds.startDate)} max={isYear ? 9998 : '9998-12'}
          onChange={e => setDates({ ...dates, startDate: first(e.target.value) })} />
      </FormField>
      <FormField label={isYear ? 'Năm tham chiếu' : 'Tháng tham chiếu'}>
        <Input type={isYear ? 'number' : 'month'} required value={display(dates.historyStart)}
          min={isYear ? 1000 : '1000-01'} max={display(bounds.historyStart)}
          onChange={e => setDates({ ...dates, historyStart: first(e.target.value) })} />
      </FormField>
      <Button type="submit" variant="primary">Chạy lập kế hoạch</Button>
    </form>
    <p className="plan-note"><strong>Master Plan V2</strong> dùng tối đa 24 tháng đã kết thúc để dự báo cho từng SKU và kho.
      {' '}{isYear ? 'Năm' : 'Tháng'} tham chiếu chỉ dùng để đối chiếu số lượng và tra đơn. Đổi kỳ tham chiếu không làm thay đổi dự báo.</p>
    {confirming && <PlanDialog action={{ type: 'generate', dates }} onClose={() => setConfirming(false)} />}
  </Card>;
}

function RunHistory({ runs }: { runs: PlanRun[] }) {
  const [status, setStatus] = useStringParam('status');
  const options = Object.entries(statusLabels).map(([value, label]) => ({ value, label }));
  const rows = options.some(o => o.value === status) ? runs.filter(r => r.status === status) : runs;
  return <Card title="Lịch sử lập kế hoạch" actions={<Select className="plan-status" aria-label="Trạng thái"
    value={status} options={options} placeholder="Tất cả trạng thái" onChange={e => setStatus(e.target.value)} />}>
    {runs.length === 0 ? <EmptyState title="Chưa có kế hoạch sản xuất" /> :
      <div className="plan-wide plan-history"><SimpleTable rows={rows} resetPageKey={status} empty="Không có bản nào ở trạng thái này."
        columns={[
          { header: 'Kỳ sản xuất', cell: r => <><Link to={'/production-plans/' + r.id} className="bold"
            aria-label={periodLabel(r.period, r.startDate) + ' · Bản ' + r.revision}>{periodLabel(r.period, r.startDate)}</Link>
            <div className="small"><Link to={'/production-plans/' + r.id + '/trace'}>Xem các bước</Link></div></> },
          { header: 'Phiên bản', cell: r => <strong className="plan-revision">Bản {r.revision}</strong> },
          {
            header: 'Kỳ tham chiếu',
            cell: r => <>{periodLabel(r.period, r.historyStart)}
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
            {r.period === 'year' && r.status === 'Published' &&
              <div className="small">Đang áp dụng {r.activeMonths.length}/12 tháng</div>}</> },
        ]} /></div>}
  </Card>;
}

function useRuns() {
  return useQuery({ queryKey: ['production-plans'], queryFn: productionPlans.list, staleTime: 0 });
}

export function ProductionPlansPage() {
  const { user } = useAuth();
  const runs = useRuns();
  return <div className="plan-stack">
    <PageHeader title={<h1>Kế hoạch sản xuất</h1>} actions={<Button disabled={runs.isFetching}
      onClick={() => void runs.refetch()}>Làm mới</Button>} />
    {hasOperation(user, 'api:ProductionPlans.Generate') && <GenerateForm />}
    {runs.isSuccess ? <RunHistory runs={runs.data} /> : <QueryNotice query={runs} />}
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
