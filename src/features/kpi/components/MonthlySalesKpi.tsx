import { useEffect, useRef, useState } from 'react';
import { Download, PencilLine, Plus, RefreshCw, Search, Store, Wallet } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http, put } from '@/shared/api/http';
import { hasOperation } from '@/shared/auth/permissions';
import { useAuth } from '@/shared/auth/AuthContext';
import { downloadExcel } from '@/shared/lib/excel';
import { errorMessage } from '@/shared/api/errors';
import { Button, Callout, DataTable, FormField, Input, Select, type Column } from '@/shared/ui';

interface Row {
  salesUserId: string;
  salesName: string;
  salesGroupId: string;
  groupName: string;
  revenue: number;
  revenueTarget: number | null;
  revenueAttainment: number | null;
  approvedRetailers: number;
  submittedRetailers: number;
  approvedRetailerTarget: number | null;
  referralAttainment: number | null;
  canEdit: boolean;
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
const count = new Intl.NumberFormat('vi-VN');
const monthLabel = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function assigned(row: Row) {
  return row.revenueTarget != null && row.approvedRetailerTarget != null;
}

function searchKey(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

function MonthlySummary({ rows }: { rows: Row[] }) {
  const total = rows.length;
  const assignedCount = rows.filter(assigned).length;
  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const approved = rows.reduce((sum, row) => sum + row.approvedRetailers, 0);
  return (
    <dl className="card kpi-summary" aria-label="Tổng quan tháng">
      <div>
        <dt>Đã giao chỉ tiêu</dt>
        <dd>
          <svg className="kpi-ring" viewBox="0 0 40 40" aria-hidden>
            <circle cx="20" cy="20" r="16" />
            <circle cx="20" cy="20" r="16" pathLength="100" strokeDasharray={`${100 * assignedCount / total} 100`} />
          </svg>
          {assignedCount} <small>/ {total}</small>
        </dd>
      </div>
      <div>
        <dt>Tổng doanh số</dt>
        <dd><span className="kpi-symbol"><Wallet size={21} aria-hidden /></span>{money.format(revenue)}</dd>
      </div>
      <div>
        <dt>Điểm bán được duyệt</dt>
        <dd><span className="kpi-symbol kpi-store"><Store size={21} aria-hidden /></span>{count.format(approved)}</dd>
      </div>
    </dl>
  );
}

function GoalProgress({ actual, target, attainment, format }: {
  actual: number;
  target: number | null;
  attainment: number | null;
  format: (value: number) => string;
}) {
  return (
    <div className="monthly-kpi-progress">
      <div>
        <strong>{format(actual)}</strong>
        <span className="muted"> / {target == null ? '—' : format(target)}</span>
      </div>
      {attainment != null && (
        <div className={`kpi-ratio${attainment >= 1 ? ' complete' : ''}`}>
          <progress aria-hidden value={Math.min(1, Math.max(0, attainment))} max={1} />
          {percent.format(attainment)}
        </div>
      )}
    </div>
  );
}

const columns: Column<Row>[] = [
  {
    key: 'salesName',
    header: 'Nhân viên / Nhóm',
    summaryWidth: '32%',
    render: row => (
      <div className="kpi-person">
        <span className="kpi-initials" aria-hidden>
          {row.salesName.trim().split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase()}
        </span>
        <div>
          <strong>{row.salesName}</strong>
          {!assigned(row) && <span className="kpi-unassigned">Chưa giao</span>}
          <div className="muted small">{row.groupName}</div>
        </div>
      </div>
    ),
  },
  {
    key: 'revenue',
    header: 'Doanh số / Chỉ tiêu',
    align: 'right',
    render: row => <GoalProgress actual={row.revenue} target={row.revenueTarget} attainment={row.revenueAttainment} format={money.format} />,
  },
  {
    key: 'submittedRetailers',
    header: 'Điểm bán gửi duyệt',
    summaryWidth: '15%',
    align: 'right',
    text: row => count.format(row.submittedRetailers),
  },
  {
    key: 'approvedRetailers',
    header: 'Được duyệt / Chỉ tiêu',
    summaryWidth: '18%',
    align: 'right',
    render: row => <GoalProgress actual={row.approvedRetailers} target={row.approvedRetailerTarget} attainment={row.referralAttainment} format={count.format} />,
  },
];

export function MonthlySalesKpi({ month }: { month: string }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const period = month + '-01';
  const queryKey = ['monthly-sales-kpi', user?.id, period];
  const canRead = hasOperation(user, 'api:Reports.MonthlySalesKpis');
  const canAssign = hasOperation(user, 'api:Reports.SetMonthlySalesGoal');
  const query = useQuery({
    queryKey,
    enabled: canRead && Boolean(month),
    queryFn: () => http.get<Row[]>('/reports/monthly-sales-kpis', { params: { month: period } }).then(result => result.data),
  });
  const mutation = useMutation({
    mutationFn: (goal: {
      salesGroupId: string;
      salesUserId: string;
      revenueTarget: number;
      approvedRetailerTarget: number;
    }) => put('/reports/monthly-sales-kpis/' + period, goal),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setEditing(null);
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!editing || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [editing]);

  if (!canRead) return <Callout tone="warn">Bạn không có quyền xem chỉ tiêu theo tháng.</Callout>;

  const keyword = searchKey(search.trim());
  const filtered = query.data?.filter(row =>
    (!status || assigned(row) === (status === 'assigned')) &&
    (!keyword || searchKey(`${row.salesName} ${row.groupName}`).includes(keyword))
  );

  async function exportRows() {
    if (!filtered?.length) return;
    setExporting(true);
    setExportError('');
    try {
      await downloadExcel(`kpi-sales-${month}.xlsx`, [{
        name: 'KPI tháng', title: 'Chỉ tiêu tháng của Sales', info: [`Tháng: ${month}`],
        blocks: [{ columns: [
          { header: 'Nhân viên', width: 24 }, { header: 'Nhóm', width: 24 },
          { header: 'Doanh số thực tế (đ)', numeric: true }, { header: 'Doanh số mục tiêu (đ)', numeric: true },
          { header: 'Hoàn thành doanh số (%)', numeric: true },
          { header: 'Điểm bán gửi duyệt', numeric: true }, { header: 'Điểm bán được duyệt', numeric: true },
          { header: 'Mục tiêu điểm bán', numeric: true }, { header: 'Hoàn thành điểm bán (%)', numeric: true },
        ], rows: filtered.map(row => [row.salesName, row.groupName, row.revenue,
          row.revenueTarget, row.revenueAttainment == null ? null : row.revenueAttainment * 100,
          row.submittedRetailers, row.approvedRetailers, row.approvedRetailerTarget,
          row.referralAttainment == null ? null : row.referralAttainment * 100]) }],
      }]);
    } catch (error) {
      setExportError(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="monthly-kpi kpi-table" aria-label="Chỉ tiêu bán hàng theo tháng">
      {!!query.data?.length && <MonthlySummary rows={query.data} />}
      {exportError && <Callout tone="danger">{exportError}</Callout>}
      <div className="card kpi-list">
        <header className="monthly-kpi-header row-wrap">
          <label className="search-input">
            <Search size={17} aria-hidden />
            <Input type="search" aria-label="Tìm nhân viên hoặc nhóm" placeholder="Tìm nhân viên, nhóm…"
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <Select aria-label="Trạng thái giao chỉ tiêu" value={status} onChange={event => setStatus(event.target.value)}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'unassigned', label: 'Chưa giao' },
              { value: 'assigned', label: 'Đã giao' },
            ]} />
          <div className="kpi-list-actions">
            <Button disabled={query.isFetching} onClick={() => void query.refetch()} aria-label="Tải lại">
              <RefreshCw size={16} aria-hidden /> <span>Tải lại</span>
            </Button>
            <Button variant="primary" disabled={!filtered?.length || query.isFetching} loading={exporting} onClick={exportRows}>
              {!exporting && <Download size={16} aria-hidden />} Xuất Excel
            </Button>
          </div>
        </header>
        <DataTable
          key={JSON.stringify([search, status])}
          columns={columns}
          rows={filtered}
          rowKey={row => row.salesGroupId + ':' + row.salesUserId}
          loading={query.isLoading}
          error={query.error}
          emptyText={query.data?.length ? 'Không tìm thấy kết quả. Hãy thử đổi tên hoặc trạng thái.' : 'Chưa có dữ liệu cho tháng này.'}
          searchable={false}
          urlState={false}
          excelFileName={null}
          rowActionsWidth="var(--kpi-actions, 148px)"
          rowActions={canAssign ? row => row.canEdit && (
            <Button size="sm" className={assigned(row) ? 'kpi-edit' : 'kpi-assign'} aria-haspopup="dialog"
              aria-label={`${assigned(row) ? 'Chỉnh sửa' : 'Giao chỉ tiêu'} cho ${row.salesName}`}
              onClick={() => {
                mutation.reset();
                setEditing(row);
              }}>
              {assigned(row) ? <><PencilLine size={14} aria-hidden /> Chỉnh sửa</> : <><Plus size={15} aria-hidden /> Giao chỉ tiêu</>}
            </Button>
          ) : undefined}
        />
      </div>
      <dialog
        ref={dialogRef}
        className="modal monthly-kpi-dialog"
        aria-labelledby="monthly-kpi-dialog-title"
        aria-describedby="monthly-kpi-dialog-context"
        onCancel={event => {
          event.preventDefault();
          if (!mutation.isPending) setEditing(null);
        }}
      >
        {editing && (
          <>
            <header className="modal-hd">
              <div className="stack-xs">
                <h2 className="modal-title" id="monthly-kpi-dialog-title">{assigned(editing) ? 'Chỉnh sửa chỉ tiêu' : 'Giao chỉ tiêu'}</h2>
                <div id="monthly-kpi-dialog-context" className="stack-xs">
                  <strong>{editing.salesName}</strong>
                  <span className="muted small">{editing.groupName} · {monthLabel.format(new Date(period))}</span>
                </div>
              </div>
            </header>
            <form className="modal-bd" id="monthly-kpi-goal-form" onSubmit={event => {
              event.preventDefault();
              if (mutation.isPending) return;
              const values = new FormData(event.currentTarget);
              mutation.mutate({
                salesGroupId: editing.salesGroupId,
                salesUserId: editing.salesUserId,
                revenueTarget: Number(values.get('revenueTarget')),
                approvedRetailerTarget: Number(values.get('approvedRetailerTarget')),
              });
            }}>
              <FormField label="Doanh số mục tiêu (VNĐ)" required>
                <Input name="revenueTarget" type="number" inputMode="decimal" required min="0.01" step="0.01"
                  defaultValue={editing.revenueTarget ?? ''} readOnly={mutation.isPending} />
              </FormField>
              <FormField label="Số điểm bán được duyệt mục tiêu" required>
                <Input name="approvedRetailerTarget" type="number" inputMode="numeric" required min="1" step="1"
                  max="2147483647" defaultValue={editing.approvedRetailerTarget ?? ''} readOnly={mutation.isPending} />
              </FormField>
              {mutation.isError && <Callout tone="danger"><span role="alert">{mutation.error.message}</span></Callout>}
            </form>
            <footer className="modal-ft">
              <Button disabled={mutation.isPending} onClick={() => setEditing(null)}>Hủy</Button>
              <Button type="submit" form="monthly-kpi-goal-form" variant="primary" loading={mutation.isPending}>
                {mutation.isPending ? 'Đang lưu…' : 'Lưu chỉ tiêu'}
              </Button>
            </footer>
          </>
        )}
      </dialog>
    </section>
  );
}
