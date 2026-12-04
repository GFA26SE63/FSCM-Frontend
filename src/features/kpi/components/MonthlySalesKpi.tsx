import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http, put } from '@/shared/api/http';
import { hasOperation } from '@/shared/auth/permissions';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button } from '@/shared/ui';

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
const goal = (value: number | null, format: (n: number) => string) =>
  value == null ? 'Chưa giao' : format(value);
const currentMonth = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
  }).formatToParts();
  return parts.find(part => part.type === 'year')!.value + '-' + parts.find(part => part.type === 'month')!.value;
};

export function MonthlySalesKpi() {
  const { user } = useAuth();
  const [month, setMonth] = useState(currentMonth);
  const [editing, setEditing] = useState<Row | null>(null);
  const [revenueTarget, setRevenueTarget] = useState('');
  const [approvedRetailerTarget, setApprovedRetailerTarget] = useState('');
  const queryClient = useQueryClient();
  const period = month + '-01';
  const queryKey = ['monthly-sales-kpi', user?.id, period];
  const canRead = hasOperation(user, 'api:Reports.MonthlySalesKpis');
  const query = useQuery({
    queryKey,
    enabled: canRead && Boolean(month),
    queryFn: () => http.get<Row[]>('/reports/monthly-sales-kpis', { params: { month: period } }).then(result => result.data),
  });
  const mutation = useMutation({
    mutationFn: (row: Row) => put('/reports/monthly-sales-kpis/' + period, {
      salesGroupId: row.salesGroupId, salesUserId: row.salesUserId,
      revenueTarget: Number(revenueTarget), approvedRetailerTarget: Number(approvedRetailerTarget),
    }),
    onSuccess: async () => {
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  if (!canRead) return null;
  return (
    <section aria-labelledby="monthly-sales-kpi" style={{ marginBlock: '1rem' }}>
      <h2 id="monthly-sales-kpi">Chỉ tiêu tháng của Sales</h2>
      <label>
        Tháng KPI{' '}
        <input type="month" value={month} disabled={mutation.isPending} onChange={event => {
          setMonth(event.target.value);
          setEditing(null);
          mutation.reset();
        }} />
      </label>
      {query.isLoading && <p role="status">Đang tải chỉ tiêu tháng…</p>}
      {query.isError && <p role="alert">{query.error.message}</p>}
      {query.data?.length === 0 && <p>Chưa có dữ liệu cho tháng này.</p>}
      {!!query.data?.length && (
        <div style={{ overflowX: 'auto', marginTop: '0.75rem' }}>
          <table className="data-table" style={{ width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                <th scope="col">Sales / Nhóm</th>
                <th scope="col">Doanh số thực tế / Chỉ tiêu</th>
                <th scope="col">Retailer đã gửi duyệt</th>
                <th scope="col">Retailer được duyệt / Chỉ tiêu</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {query.data.map(row => (
                <tr key={row.salesGroupId + ':' + row.salesUserId}>
                  <th scope="row">{row.salesName}<br /><small>{row.groupName}</small></th>
                  <td>{money.format(row.revenue)} / {goal(row.revenueTarget, value => money.format(value))}
                    {row.revenueAttainment != null && <><br />{percent.format(row.revenueAttainment)}</>}
                  </td>
                  <td>{row.submittedRetailers}</td>
                  <td>{row.approvedRetailers} / {goal(row.approvedRetailerTarget, String)}
                    {row.referralAttainment != null && <><br />{percent.format(row.referralAttainment)}</>}
                  </td>
                  <td>{row.canEdit && hasOperation(user, 'api:Reports.SetMonthlySalesGoal') && (
                    <Button disabled={mutation.isPending} onClick={() => {
                      mutation.reset();
                      setEditing(row);
                      setRevenueTarget(row.revenueTarget?.toString() ?? '');
                      setApprovedRetailerTarget(row.approvedRetailerTarget?.toString() ?? '');
                    }}>Giao chỉ tiêu</Button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <form onSubmit={event => { event.preventDefault(); mutation.mutate(editing); }}>
          <fieldset disabled={mutation.isPending}>
            <legend>Chỉ tiêu tháng {month} · {editing.salesName} · {editing.groupName}</legend>
            <label> Doanh số mục tiêu (VNĐ){' '}
              <input required type="number" min="0.01" step="0.01" value={revenueTarget}
                onChange={event => setRevenueTarget(event.target.value)} />
            </label>{' '}
            <label> Retailer được duyệt mục tiêu{' '}
              <input required type="number" min="1" step="1" max="2147483647" value={approvedRetailerTarget}
                onChange={event => setApprovedRetailerTarget(event.target.value)} />
            </label>{' '}
            <Button type="submit" variant="primary">Lưu chỉ tiêu</Button>{' '}
            <Button onClick={() => setEditing(null)}>Hủy</Button>
          </fieldset>
          {mutation.isError && <p role="alert">{mutation.error.message}</p>}
        </form>
      )}
    </section>
  );
}
