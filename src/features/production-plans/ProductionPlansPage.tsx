import { RotateCcw } from 'lucide-react';
import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { useState } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { formatDate, formatDateTime } from '@/shared/lib/dates';
import { formatCases } from '@/shared/lib/format';
import { Link, useParams } from '@/shared/router/compat';
import { useDateParam, useQueryParams, useStringParam } from '@/shared/router/listState';
import { AdvancedFilterCard, Button, Callout, Card, EmptyState, FormField, Input, PageHeader, Select, SimpleTable, StatusChip } from '@/shared/ui';
import { productionPlans, type FiscalYearOption, type PlanRun, type PlanSettings } from './api';
import { PlanDialog } from './PlanDialog';
import { RunDetail } from './RunDetail';
import { PlanTrace } from './PlanTrace';
import { coverageLabel, historyLabel, publicationDate, runLabel, statusLabels } from './planning';
import './production-plans.css';

function QueryNotice({ query }: { query: UseQueryResult<unknown> }) {
  if (query.isError) return <EmptyState title="Không tải được kế hoạch" description={errorMessage(query.error)}
    action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />;
  return <div role="status" aria-busy="true" className="plan-loading">Đang tải kế hoạch…</div>;
}

function formatYearOption(year: FiscalYearOption) {
  const status = year.canPlan ? 'Sẵn sàng lập' : year.closed ? 'Đã kết thúc' : 'Chưa thể lập';
  return `${year.code} (${formatDate(year.startDate)} – ${formatDate(year.endDate)}) · ${status}`;
}

function GenerateForm({ settings }: { settings: UseQueryResult<PlanSettings> }) {
  const years = settings.data?.fiscalYears ?? [];
  const preferred = years.find(y => y.canPlan)?.code ?? years[years.length - 1]?.code ?? '';
  const [pickedCode, setPickedCode] = useState('');
  const [confirming, setConfirming] = useState(false);
  const code = years.some(y => y.code === pickedCode) ? pickedCode : preferred;
  const selected = years.find(y => y.code === code);

  return <Card title="Lập kế hoạch theo năm tài chính">
    {settings.isPending ? <div role="status" aria-busy="true" className="plan-loading">Đang tải cấu hình năm tài chính…</div>
      : settings.isError ? <Callout tone="danger">{errorMessage(settings.error)}</Callout>
      : years.length === 0 ? <Callout tone="warn">
          Chưa có năm tài chính nào được cấu hình. Quản trị viên cần thiết lập danh sách năm tài chính tại trang{' '}
          <Link to="/config">Cấu hình hệ thống</Link> trước khi lập kế hoạch.
        </Callout>
      : <>
          <form className="plan-fields" onSubmit={e => { e.preventDefault(); if (selected?.canPlan) setConfirming(true); }}>
            <FormField label="Năm tài chính">
              <Select value={code} options={years.map(y => ({ value: y.code, label: formatYearOption(y) }))}
                onChange={e => setPickedCode(e.target.value)} />
            </FormField>
            <Button type="submit" variant="primary" disabled={!selected?.canPlan}>Lập kế hoạch năm</Button>
          </form>
          {selected && (selected.canPlan ? <p className="plan-note" aria-live="polite">
            <strong>Kỳ sản xuất {formatDate(selected.planStartDate ?? selected.startDate)} – {formatDate(selected.endDate)}</strong>
            {selected.previousCode && selected.previousClosingAt && <> · Khóa dữ liệu theo {selected.previousCode} lúc {formatDateTime(selected.previousClosingAt)}
              {' '}(tính đến hết {formatDate(selected.previousEndDate)})</>}
            . Mỗi năm chỉ có một kế hoạch hiệu lực; nếu bị từ chối mới có thể lập lại.
          </p> : <div style={{ marginTop: 12 }}><Callout tone="warn">{selected.blocker}</Callout></div>)}
          {confirming && selected?.canPlan && <PlanDialog action={{ type: 'generate', fiscalYear: selected }} onClose={() => setConfirming(false)} />}
        </>}
  </Card>;
}

function RunHistory({ query, fiscalYears }: { query: UseQueryResult<PlanRun[]>; fiscalYears?: FiscalYearOption[] }) {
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
        { value: 'year', label: 'Theo năm tài chính' },
        { value: 'month', label: 'Theo tháng (cũ)' },
        { value: 'range', label: 'Khoảng ngày (cũ)' },
      ]} onChange={event => setPeriod(event.target.value)} /></FormField>
      <FormField label="Trạng thái"><Select value={status} options={options} placeholder="Tất cả trạng thái"
        onChange={event => setStatus(event.target.value)} /></FormField>
      <FormField label="Từ ngày"><Input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></FormField>
      <FormField label="Đến ngày"><Input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></FormField>
      <Button onClick={() => setParams({ status: null, period: null, from: null, to: null })}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
    </AdvancedFilterCard>
    <Card title="Danh sách kế hoạch sản xuất" actions={<div className="row-wrap">
      <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
      <ListExcelButton title="Danh sách kế hoạch sản xuất" disabled={query.isFetching || !rows.length}
        headers={['Kỳ sản xuất', 'Phiên bản', 'Kỳ tham chiếu', 'Người lập', 'Ngày lập', 'Ngày công bố', 'Người duyệt', 'SKU', 'Kho', 'Số thùng', 'Trạng thái']}
        rows={() => rows.map(r => [runLabel(r, fiscalYears), r.revision, historyLabel(r), r.createdBy, formatDateTime(r.createdAt),
          publicationDate(r) ? formatDateTime(publicationDate(r)!) : null, r.reviewedBy, r.skuCount, r.warehouseCount, r.plannedCartons, statusLabels[r.status]])} />
    </div>}>
    {!query.isSuccess ? <QueryNotice query={query} /> : runs.length === 0 ? <EmptyState title="Chưa có kế hoạch sản xuất" /> :
      <div className="plan-wide plan-history"><SimpleTable rows={rows} resetPageKey={[status, period, from, to].join('|')} empty="Không có kế hoạch phù hợp."
        columns={[
          { header: 'Kỳ sản xuất', cell: r => <><Link to={'/production-plans/' + r.id} className="bold"
            aria-label={runLabel(r, fiscalYears) + ' · Bản ' + r.revision}>{runLabel(r, fiscalYears)}</Link>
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

function usePlanSettings() {
  return useQuery({ queryKey: ['production-plans', 'settings'], queryFn: productionPlans.settings, staleTime: 0 });
}

export function ProductionPlansPage() {
  const { user } = useAuth();
  const runs = useRuns();
  const settings = usePlanSettings();
  return <div className="plan-stack">
    <PageHeader title={<h1>Kế hoạch sản xuất</h1>} />
    {hasOperation(user, 'api:ProductionPlans.Generate') && <GenerateForm settings={settings} />}
    <RunHistory query={runs} fiscalYears={settings.data?.fiscalYears} />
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
  const settings = usePlanSettings();
  if (!detail.isSuccess) return <><PageHeader title="Chi tiết kế hoạch" back="/production-plans" /><QueryNotice query={detail} /></>;
  if (!runs.isSuccess) return <><PageHeader title="Chi tiết kế hoạch" back="/production-plans" /><QueryNotice query={runs} /></>;
  return <RunDetail key={detail.data.run.id} detail={detail.data} runs={runs.data} fiscalYears={settings.data?.fiscalYears} />;
}
