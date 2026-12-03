import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { defaultDashboardDates } from '@/features/dashboard/dashboardModel';
import { http } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import { formatMoney, formatNumber } from '@/shared/lib';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { Button, Callout, Card, DateInput, FormField, Input, PageHeader, QueryState, SimpleTable, Stat } from '@/shared/ui';
import { rangeError, REPORT_TITLES } from './reportLayout';
import type { PagedList } from './types';

interface LotDifference {
  offerId: string;
  orderCode: string;
  documentCode: string;
  warehouseCode: string;
  sku: string;
  originalBatchCode: string | null;
  replacementBatchCode: string;
  quantity: number;
  price: { lockedAmount: number; replacementAmount: number; companyDifference: number };
  approverName: string | null;
  approvedBy: string;
  appliedAt: string;
}

export function PickingLotDifferenceReportView() {
  const { user } = useAuth();
  const [filters, setFilters] = useState(() => ({ ...defaultDashboardDates(), search: '' }));
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);
  const invalid = rangeError(filters.fromDate, filters.toDate) ||
    (Date.parse(filters.toDate) - Date.parse(filters.fromDate) > 92 * 86_400_000 ? 'Chọn khoảng ngày tối đa 93 ngày.' : null);
  const query = useQuery({
    queryKey: ['picking-lot-differences', user?.id, applied, page],
    queryFn: async () => (await http.get<PagedList<LotDifference> & { totalDifference: number }>(
      '/reports/picking-lot-differences', { params: { ...applied, page } },
    )).data,
    enabled: !!user,
  });

  return <>
    <PageHeader title={REPORT_TITLES['picking-lot-differences']}
      subtitle="Khoản công ty duyệt bù trên đơn trả trước, ghi nhận khi khách xác nhận đổi lô." />
    <Card>
      <form className="row-wrap" onSubmit={event => {
        event.preventDefault();
        if (!invalid) { setApplied(filters); setPage(1); }
      }}>
        <FormField label="Từ ngày"><DateInput value={filters.fromDate}
          onChange={fromDate => setFilters({ ...filters, fromDate })} /></FormField>
        <FormField label="Đến ngày"><DateInput value={filters.toDate}
          onChange={toDate => setFilters({ ...filters, toDate })} /></FormField>
        <FormField label="Mã đơn, SKU hoặc mã lô"><Input value={filters.search}
          onChange={event => setFilters({ ...filters, search: event.target.value })} /></FormField>
        <Button type="submit" disabled={!!invalid}>Áp dụng</Button>
      </form>
      {invalid && <Callout tone="danger">{invalid}</Callout>}
    </Card>
    <QueryState query={query}>{report => <>
      <div className="row-wrap">
        <Stat label="Tổng chênh lệch các lượt đã xác nhận" value={formatMoney(report.totalDifference)} />
        <Stat label="Số lượt đổi lô" value={formatNumber(report.totalCount)} />
      </div>
      <Card title="Chi tiết chênh lệch">
        <SimpleTable<LotDifference> rows={report.items} paginate={false} columns={[
          { header: 'Thời điểm áp dụng', cell: row => formatInstantDateTime(row.appliedAt) },
          { header: 'Đơn / Phiếu soạn / Kho', cell: row => <>{row.orderCode}<div>{row.documentCode} · {row.warehouseCode}</div></> },
          { header: 'SKU / Lô', cell: row => <>{row.sku}<div>{row.originalBatchCode || '—'} → {row.replacementBatchCode}</div></> },
          { header: 'Số thùng', cell: row => formatNumber(row.quantity) },
          { header: 'Khách đã chốt', cell: row => formatMoney(row.price.lockedAmount) },
          { header: 'Giá tính theo lô mới', cell: row => formatMoney(row.price.replacementAmount) },
          { header: 'Công ty bù', cell: row => formatMoney(row.price.companyDifference) },
          { header: 'Người duyệt', cell: row => row.approverName ?? row.approvedBy },
        ]} />
        {report.totalCount > report.pageSize && <div className="row-wrap">
          <Button disabled={report.page <= 1} onClick={() => setPage(report.page - 1)}>Trước</Button>
          <span>Trang {report.page} / {Math.ceil(report.totalCount / report.pageSize)}</span>
          <Button disabled={report.page * report.pageSize >= report.totalCount} onClick={() => setPage(report.page + 1)}>Sau</Button>
        </div>}
      </Card>
    </>}</QueryState>
  </>;
}
