import { useState } from 'react';
import { useNavigate } from '@/shared/router/compat';
import { Chip, DataTable, PageHeader, Select, Stat, type Column, type Tone } from '@/shared/ui';
import { DATE_SORT_OPTIONS, formatDateTime, formatMoney, sortByDate, type DateSortOrder } from '@/shared/lib';
import { useRefunds } from '../hooks';
import { OPEN_REFUND_STATUSES, REFUND_STATUS_LABEL, type Refund, type RefundStatus } from '../types';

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
  const open = rows.filter((refund) => OPEN_REFUND_STATUSES.includes(refund.status));
  const sum = (items: Refund[]) => items.reduce((total, refund) => total + refund.amount, 0);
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
      <div className="grid-3">
        <Stat label="Hồ sơ đang mở" value={String(open.length)} note={formatMoney(sum(open))} />
        <Stat label="Chờ quản trị viên xác minh" value={String(rows.filter((r) => r.status === 'AwaitingVerification').length)} />
        <Stat label="Đã hoàn (đã xác minh)" value={formatMoney(sum(rows.filter((r) => r.status === 'Refunded')))} />
      </div>

      <DataTable
        title="Hồ sơ hoàn tiền"
        rows={sortByDate(rows, r => r.createdAt, dateSort)}
        loading={refunds.isLoading}
        error={refunds.error}
        rowKey={(refund) => refund.id}
        columns={columns}
        searchPlaceholder="Mã hồ sơ, mã đơn, người nhận…"
        filterExtra={<label className="lbl">Ngày tạo<Select value={dateSort} options={DATE_SORT_OPTIONS} onChange={e => setDateSort(e.target.value as DateSortOrder)} /></label>}
        filters={[{ label: 'Trạng thái', options: Object.values(REFUND_STATUS_LABEL), value: (r) => REFUND_STATUS_LABEL[r.status] }]}
        onRowClick={(refund) => navigate(`/refunds/${refund.id}`)}
      />
    </>
  );
}
