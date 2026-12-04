import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http, put } from '@/shared/api/http';
import { hasOperation } from '@/shared/auth/permissions';
import { useAuth } from '@/shared/auth/AuthContext';
import { downloadExcel } from '@/shared/lib/excel';
import { errorMessage } from '@/shared/api/errors';
import { Button, Callout, Chip, DataTable, FormField, Input, type Column } from '@/shared/ui';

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
const currentMonth = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
  }).formatToParts();
  return parts.find(part => part.type === 'year')!.value + '-' + parts.find(part => part.type === 'month')!.value;
};

function GoalProgress({ actual, target, attainment, format }: {
  actual: number;
  target: number | null;
  attainment: number | null;
  format: (value: number) => string;
}) {
  return (
    <div className="monthly-kpi-progress">
      <div><strong>{format(actual)}</strong>{target != null && <span className="muted"> / {format(target)}</span>}</div>
      {target == null && <Chip tone="neutral">Chưa giao</Chip>}
      {attainment != null && <span className="muted small">{percent.format(attainment)} chỉ tiêu</span>}
    </div>
  );
}

const columns: Column<Row>[] = [
  {
    key: 'salesName',
    header: 'Sales / Nhóm',
    summaryWidth: '32%',
    render: row => (
      <div className="stack-xs">
        <strong>{row.salesName}</strong>
        <span className="muted small">{row.groupName}</span>
      </div>
    ),
  },
  {
    key: 'revenue',
    header: 'Doanh số thực tế / Chỉ tiêu',
    align: 'right',
    render: row => <GoalProgress actual={row.revenue} target={row.revenueTarget} attainment={row.revenueAttainment} format={money.format} />,
  },
  {
    key: 'submittedRetailers',
    header: 'Retailer đã gửi duyệt',
    summaryWidth: '120px',
    align: 'right',
    text: row => count.format(row.submittedRetailers),
  },
  {
    key: 'approvedRetailers',
    header: 'Retailer được duyệt / Chỉ tiêu',
    align: 'right',
    render: row => <GoalProgress actual={row.approvedRetailers} target={row.approvedRetailerTarget} attainment={row.referralAttainment} format={count.format} />,
  },
];

export function MonthlySalesKpi() {
  const { user } = useAuth();
  const [month, setMonth] = useState(currentMonth);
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

  if (!canRead) return null;
  return (
    <section className="monthly-kpi kpi-table stack-sm" aria-labelledby="monthly-sales-kpi">
      <header className="monthly-kpi-header row-wrap">
        <h2 id="monthly-sales-kpi">Chỉ tiêu tháng của Sales</h2>
        <div className="row-wrap">
          <Button disabled={!query.data || query.isFetching} loading={exporting} onClick={() => {
            setExporting(true);
            setExportError('');
            void downloadExcel(`kpi-sales-${month}.xlsx`, [{
              name: 'KPI tháng', title: 'Chỉ tiêu tháng của Sales', info: [`Tháng: ${month}`],
              blocks: [{ columns: [
                { header: 'Nhân viên', width: 24 }, { header: 'Nhóm', width: 24 },
                { header: 'Doanh số thực tế (đ)', numeric: true }, { header: 'Doanh số mục tiêu (đ)', numeric: true },
                { header: 'Hoàn thành doanh số (%)', numeric: true },
                { header: 'Điểm bán gửi duyệt', numeric: true }, { header: 'Điểm bán được duyệt', numeric: true },
                { header: 'Mục tiêu điểm bán', numeric: true }, { header: 'Hoàn thành điểm bán (%)', numeric: true },
              ], rows: (query.data ?? []).map(row => [row.salesName, row.groupName, row.revenue,
                row.revenueTarget, row.revenueAttainment == null ? null : row.revenueAttainment * 100,
                row.submittedRetailers, row.approvedRetailers, row.approvedRetailerTarget,
                row.referralAttainment == null ? null : row.referralAttainment * 100]) }],
            }]).catch(error => setExportError(errorMessage(error))).finally(() => setExporting(false));
          }}>Xuất Excel</Button>
          <Button disabled={query.isFetching || !month} onClick={() => void query.refetch()}>Tải lại</Button>
        <div className="monthly-kpi-month">
          <FormField label="Tháng KPI">
            <Input type="month" value={month} onChange={event => setMonth(event.target.value)} />
          </FormField>
        </div>
        </div>
      </header>
      {exportError && <Callout tone="danger">{exportError}</Callout>}
      <DataTable
        key={month}
        columns={columns}
        rows={query.data}
        rowKey={row => row.salesGroupId + ':' + row.salesUserId}
        loading={query.isLoading}
        error={query.error}
        emptyText={month ? 'Chưa có dữ liệu cho tháng này.' : 'Chọn tháng để xem chỉ tiêu.'}
        searchable={false}
        urlState={false}
        excelFileName={null}
        rowActionsWidth="138px"
        rowActions={canAssign ? row => row.canEdit && (
          <Button size="sm" variant="primary" aria-haspopup="dialog" onClick={() => {
            mutation.reset();
            setEditing(row);
          }}>
            Giao chỉ tiêu
          </Button>
        ) : undefined}
      />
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
                <h2 className="modal-title" id="monthly-kpi-dialog-title">Giao chỉ tiêu</h2>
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
              <FormField label="Số retailer được duyệt mục tiêu" required>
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
