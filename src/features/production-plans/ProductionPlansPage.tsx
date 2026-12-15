import { useState } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { formatDateTime, vietnamDate } from '@/shared/lib/dates';
import { formatCases } from '@/shared/lib/format';
import { Link, useParams } from '@/shared/router/compat';
import { useStringParam } from '@/shared/router/listState';
import { Button, Card, EmptyState, FormField, Input, PageHeader, Select, SimpleTable, StatusChip } from '@/shared/ui';
import { productionPlans, type PlanDates, type PlanRun } from './api';
import { PlanDialog } from './PlanDialog';
import { RunDetail } from './RunDetail';
import { defaultDates, periodLabel, statusLabels } from './planning';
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
    <p className="plan-note">Mặc định dùng {isYear ? 'năm' : 'tháng'} gần nhất đã kết thúc.
      FSCM tính số thùng cho từng SKU tại mỗi kho từ lịch sử đơn hàng rồi phân bổ theo ngày.</p>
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
      <div className="plan-wide"><SimpleTable rows={rows} resetPageKey={status} empty="Không có bản nào ở trạng thái này."
        columns={[
          { header: 'Kỳ sản xuất', cell: r => <Link to={'/production-plans/' + r.id} className="bold">
            {periodLabel(r.period, r.startDate)} · <span className="plan-revision">Bản {r.revision}</span></Link> },
          { header: 'Kỳ tham chiếu', cell: r => periodLabel(r.period, r.historyStart) },
          { header: 'Người lập', cell: r => <>{r.createdBy}<div className="small muted">{formatDateTime(r.createdAt)}</div></> },
          { header: 'Quy mô', cell: r => <>{r.skuCount} SKU · {r.warehouseCount} kho</> },
          { header: 'Sản lượng từng bản', align: 'right', cell: r => <strong>{formatCases(r.plannedCartons)}</strong> },
          { header: 'Trạng thái', cell: r => <><StatusChip value={statusLabels[r.status]} />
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

export function ProductionPlanDetailPage() {
  const { planId } = useParams<{ planId: string }>();
  const detail = useQuery({ queryKey: ['production-plans', planId], queryFn: () => productionPlans.get(planId), staleTime: 0 });
  const runs = useRuns();
  if (!detail.isSuccess) return <><PageHeader title="Chi tiết kế hoạch" back="/production-plans" /><QueryNotice query={detail} /></>;
  if (!runs.isSuccess) return <><PageHeader title="Chi tiết kế hoạch" back="/production-plans" /><QueryNotice query={runs} /></>;
  return <RunDetail key={detail.data.run.id} detail={detail.data} runs={runs.data} />;
}
