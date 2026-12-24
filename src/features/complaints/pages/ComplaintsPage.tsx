import { useState } from 'react';
import { useNavigate } from '@/shared/router/compat';
import { Button, DataTable, PageHeader, SearchSelect, StatusChip, type Column } from '@/shared/ui';
import { DATE_SORT_OPTIONS, formatDateTime, sortByDate, statusLabel, statusLabels, type DateSortOrder } from '@/shared/lib';
import { useComplaints } from '../hooks';
import { ResolveDialog } from '../components/ResolveDialog';
import type { Complaint } from '../types';
import { requestTypeLabel } from '../types';

export function ComplaintsPage() {
  const navigate = useNavigate();
  const query = useComplaints();
  const [resolving, setResolving] = useState<string | null>(null);
  const [dateSort, setDateSort] = useState<DateSortOrder>('newest');
  const columns: Column<Complaint>[] = [
    { key: 'code', header: 'Mã', width: '130px', render: (c) => <span className="bold">{c.code}</span> },
    { key: 'order', header: 'Đơn hàng', width: '110px', text: (c) => c.orderCode },
    { key: 'type', header: 'Loại yêu cầu', width: '160px', text: c => requestTypeLabel(c.requestType) },
    { key: 'retailer', header: 'Nhà bán lẻ', width: '180px', text: (c) => c.retailerName },
    { key: 'content', header: 'Nội dung', text: c => [
      c.reasonName ?? (c.issueType === 'Return' ? 'Trả hàng' : c.issueType === 'Damaged' ? 'Hàng hỏng' : 'Thiếu hàng'),
      `${c.requestedQuantity ?? c.expectedQuantity - c.actualQuantity} thùng`, c.sku, c.requestedHandlingName, c.note,
    ].filter(Boolean).join(' · ') },
    { key: 'at', header: 'Thời gian', width: '140px', text: (c) => formatDateTime(c.createdAt) },
    { key: 'status', header: 'Trạng thái', width: '110px', render: (c) => <StatusChip domain="complaint" value={c.reviewStatus === 'UnderReview' ? 'UnderReview' : c.status} /> },
    { key: 'handling', header: 'Tiến độ xử lý', width: '170px', text: c => c.documents?.some(d => d.status === 'Pending') ? 'Chờ xử lý hàng thực tế' : c.financialAdjustmentApplied ? 'Đã chốt tài chính' : c.status === 'Resolved' ? 'Đã hoàn tất' : c.status === 'Approved' && c.physicalHandlingCompleted ? 'Chờ chốt tài chính' : '—' },
  ];
  return (
    <>
      <PageHeader title="Yêu cầu" subtitle="Khiếu nại, trả hàng và thu hồi hàng hỏng. quản trị viên duyệt; nhân viên vận hành xác nhận xử lý thực tế trước khi chốt tài chính." />
      <DataTable
        title="Danh sách yêu cầu"
        reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
        rows={sortByDate(query.data ?? [], c => c.createdAt, dateSort)}
        loading={query.isLoading}
        error={query.error}
        rowKey={(c) => c.code}
        columns={columns}
        summaryColumns={['code', 'type', 'retailer', 'at', 'status', 'handling']}
        searchPlaceholder="Mã, đơn hàng, nhà bán lẻ, nội dung…"
        filterExtra={<label className="lbl">Thời gian<SearchSelect searchable={false} value={dateSort} options={DATE_SORT_OPTIONS} onChange={value => setDateSort(value as DateSortOrder)} /></label>}
        filters={[{ label: 'Trạng thái', options: [...new Set(Object.values(statusLabels.complaint))], value: (c) => statusLabel('complaint', c.reviewStatus === 'UnderReview' ? 'UnderReview' : c.status) },
          {label:'Loại yêu cầu',options:['Khiếu nại đơn hàng','Trả hàng','Thu hồi hàng hỏng'],value:c=>requestTypeLabel(c.requestType)}]}
        onRowClick={(c) => navigate(`/complaints/${c.code}`)}
        rowActionsWidth="110px"
        rowActions={(c) => (
          c.status === 'Open' ? <Button size="sm" variant="primary" onClick={() => setResolving(c.code)}>Xử lý</Button> : null
        )}
      />
      <ResolveDialog code={resolving} onClose={() => setResolving(null)} />
    </>
  );
}
