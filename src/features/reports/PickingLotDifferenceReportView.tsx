import { RotateCcw } from 'lucide-react';
import { useRememberedFilters } from '@/shared/hooks/useRememberedFilters';
import { addDays } from '@/shared/lib/dates';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { defaultDashboardDates } from '@/features/dashboard/dashboardModel';
import { http } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import { formatMoney, formatNumber } from '@/shared/lib';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { AdvancedFilterCard, Button, Callout, Card, DateInput, FormField, Input, PageHeader, Pagination, QueryState, SimpleTable, Stat } from '@/shared/ui';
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

  const defaults = () => {
    const { fromDate, toDate } = defaultDashboardDates();
    const earliest = addDays(toDate, -92);
    return { fromDate: fromDate > earliest ? fromDate : earliest, toDate, search: '' };
  };
  const [applied, setApplied, clearFilters] = useRememberedFilters(user?.id, 'picking-lot-differences', defaults);
  const [filters, setFilters] = useState(applied);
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
    <AdvancedFilterCard as="form" onSubmit={event => {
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
        <Button onClick={() => { clearFilters(); setFilters(defaults()); setPage(1); }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
    </AdvancedFilterCard>
    {invalid && <Callout tone="danger">{invalid}</Callout>}
    <QueryState query={query}>{report => <>
      <div className="row-wrap">
        <Stat label="Tổng chênh lệch các lượt đã xác nhận" value={formatMoney(report.totalDifference)} />
        <Stat label="Số lượt đổi lô" value={formatNumber(report.totalCount)} />
      </div>
      <Card title="Chi tiết chênh lệch" actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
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
        <Pagination currentPage={report.page} totalCount={report.totalCount} pageSize={report.pageSize}
          totalPages={Math.max(1, Math.ceil(report.totalCount / report.pageSize))} itemCount={report.items.length}
          loading={query.isFetching} hasPrev={report.page > 1} hasNext={report.page * report.pageSize < report.totalCount}
          onPage={setPage} onPrev={() => setPage(report.page - 1)} onNext={() => setPage(report.page + 1)} />
      </Card>
    </>}</QueryState>
  </>;
}
