import { useState } from 'react';
import { useNavigate } from '@/shared/router/compat';
import { Button, Chip, DataTable, PageHeader, SearchSelect, type Column, type Tone } from '@/shared/ui';
import { DATE_SORT_OPTIONS, formatDateTime, formatMoney, sortByDate, type DateSortOrder } from '@/shared/lib';
import { useRefunds } from '../hooks';
import { REFUND_STATUS_LABEL, type Refund, type RefundStatus } from '../types';

export const REFUND_TONE: Record<RefundStatus, Tone> = {
  PendingRefund: 'info',
  AwaitingVerification: 'warn',
  EvidenceRejected: 'danger',
  Refunded: 'success',
};

export function RefundStatusChip({ status }: { status: RefundStatus }) {
  return <Chip tone={REFUND_TONE[status] ?? 'neutral'}>{REFUND_STATUS_LABEL[status] ?? status}</Chip>;
}

export function RefundsPage() {
  const navigate = useNavigate();
  const refunds = useRefunds();
  const [dateSort, setDateSort] = useState<DateSortOrder>('newest');

  const rows = refunds.data ?? [];
  const columns: Column<Refund>[] = [
    { key: 'code', header: 'Mã hồ sơ', text: (r) => r.code ?? '—' },
    { key: 'order', header: 'Đơn', width: '110px', render: (r) => <span className="bold">{r.orderCode}</span>, text: (r) => r.orderCode },
    { key: 'recipient', header: 'Người nhận', text: (r) => r.recipient },
    { key: 'amount', header: 'Số tiền', width: '120px', align: 'right', text: (r) => formatMoney(r.amount) },
    { key: 'due', header: 'Còn phải hoàn (đơn)', width: '150px', align: 'right', text: (r) => formatMoney(r.refundDueAmount) },
    { key: 'source', header: 'Nguồn', width: '150px', text: (r) => (r.receiptDiscrepancyId ? 'Khiếu nại' : 'Điều chỉnh công nợ') },
    { key: 'status', header: 'Trạng thái', width: '180px', render: (r) => <RefundStatusChip status={r.status} />, text: (r) => REFUND_STATUS_LABEL[r.status] },
    { key: 'created', header: 'Tạo lúc', width: '140px', text: (r) => formatDateTime(r.createdAt) },
  ];

  return (
    <>
      <PageHeader
        title="Hoàn tiền"
        subtitle="Theo dõi hồ sơ hoàn tiền, nộp bằng chứng chuyển khoản và xác minh."
      />

      <DataTable
        title="Hồ sơ hoàn tiền"
        reloadAction={<Button loading={refunds.isFetching} onClick={() => void refunds.refetch()}>Tải lại</Button>}
        rows={sortByDate(rows, r => r.createdAt, dateSort)}
        loading={refunds.isLoading}
        error={refunds.error}
        rowKey={(refund) => refund.id}
        columns={columns}
        searchPlaceholder="Mã hồ sơ, mã đơn, người nhận…"
        filterExtra={<label className="lbl">Ngày tạo<SearchSelect searchable={false} ariaLabel="Ngày tạo" value={dateSort} options={DATE_SORT_OPTIONS} onChange={value => setDateSort(value as DateSortOrder)} /></label>}
        onClear={() => setDateSort('newest')}
        filters={[{ label: 'Trạng thái', options: Object.values(REFUND_STATUS_LABEL), value: (r) => REFUND_STATUS_LABEL[r.status] }]}
        onRowClick={(refund) => navigate(`/refunds/${refund.id}`)}
      />
    </>
  );
}
