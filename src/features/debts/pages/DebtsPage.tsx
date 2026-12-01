import { useState } from 'react';
import { useNavigate } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation } from '@/shared/auth/permissions';
import { useEnumParam, useQueryParams } from '@/shared/router/listState';
import { useRestPagination } from '@/shared/pagination';
import {
  Button,
  Callout,
  DataTable,
  FormDialog,
  Input,
  PageHeader,
  Select,
  Stat,
  StatusChip,
  type Column,
} from '@/shared/ui';
import { DATE_SORT_OPTIONS, formatDate, formatMoney, statusLabels, toIsoDateTime, vietnamDateTimeToIso, type DateSortOrder } from '@/shared/lib';
import { useCollectReceivable, useReceivables } from '../hooks';
import type { Receivable } from '../types';
import { useOrderSales } from '@/features/orders/orderSales';
import { PayOsReconciliationTable } from '../components/PayOsReconciliationTable';
import {
  useCreateRefund,
  useRefunds,
  useSubmitRefundEvidence,
  useVerifyRefund,
  type Refund,
} from '../refunds';

const RECEIVABLE_STATUSES = ['', 'Unpaid', 'PartiallyPaid', 'Paid', 'Overdue', 'Cancelled'] as const;
type ReceivableStatusFilter = (typeof RECEIVABLE_STATUSES)[number];

/** Staff monitoring and alternate confirmed-collection workflow. Retailer PayOS settlement lives on Mobile. */
export function DebtsPage() {
  const { user } = useAuth();
  const mayCollect = can(user, 'payments.collect');
  const navigate = useNavigate();

  const { page, pageSize, search, setSearch, pagingProps: basePagingProps } = useRestPagination({
    defaultPageSize: 20,
    pageSizeOptions: [10, 20, 50],
    urlState: true,
  });
  const [statusFilter, setStatusFilter] = useEnumParam<ReceivableStatusFilter>(
    'status', RECEIVABLE_STATUSES, '', { resets: ['page'] },
  );
  const [dateSort, setDateSort] = useEnumParam<DateSortOrder>(
    'sort', ['newest', 'oldest'] as const, 'newest', { resets: ['page'] },
  );
  const { setParams } = useQueryParams();
  const hasActiveFilters = !!(search || statusFilter || dateSort !== 'newest');
  const clearFilters = () => setParams({ status: null, q: null, sort: null, page: null });

  // ── Refunds: separate URL-persisted pagination (stateKey namespaces the URL params)
  const {
    page: refundPage,
    pageSize: refundPageSize,
    search: refundSearch,
    pagingProps: refundBasePagingProps,
  } = useRestPagination({
    defaultPageSize: 20,
    pageSizeOptions: [10, 20, 50],
    urlState: true,
    stateKey: 'ref',
  });

  const query = useReceivables({ page, pageSize, status: statusFilter, search, oldestFirst: dateSort === 'oldest' });
  const collect = useCollectReceivable();
  const refunds = useRefunds({ page: refundPage, pageSize: refundPageSize, search: refundSearch });
  const createRefund = useCreateRefund();
  const submitEvidence = useSubmitRefundEvidence();
  const verifyRefund = useVerifyRefund();

  const [target, setTarget] = useState<Receivable | null>(null);
  const [refundTarget, setRefundTarget] = useState<Receivable | null>(null);
  const [evidenceTarget, setEvidenceTarget] = useState<Refund | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<Refund | null>(null);

  const pageRows = query.data?.items ?? [];
  const totals = query.data?.totals;
  const { salesNameOf, salesSearchTextOf } = useOrderSales(pageRows.map((row) => row.salesUserId));
  const totalCount = query.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const pagingProps = { ...basePagingProps, page: query.data?.page ?? page, total: totalCount, totalPages };

  const refundTotalCount = refunds.data?.totalCount ?? 0;
  const refundPagingProps = {
    ...refundBasePagingProps,
    page: refunds.data?.page ?? refundPage,
    total: refundTotalCount,
    totalPages: Math.max(1, Math.ceil(refundTotalCount / refundPageSize)),
  };

  const columns: Column<Receivable>[] = [
    { key: 'orderCode', header: 'Mã đơn', width: '104px', render: (r) => <span className="bold">{r.orderCode}</span> },
    { key: 'retailer', header: 'Nhà bán lẻ', text: (r) => `${r.retailerName} ${r.retailerCode}`, render: (r) => (<><div className="strong">{r.retailerName}</div><div className="muted small">{r.retailerCode}</div></>) },
    { key: 'sales', header: 'Nhân viên bán hàng', width: '160px', text: (r) => salesSearchTextOf(r.salesUserId), render: (r) => <span className="strong">{salesNameOf(r.salesUserId)}</span> },
    { key: 'term', header: 'Kỳ hạn', width: '80px', text: (r) => `${r.creditTermDays} ngày` },
    { key: 'delivered', header: 'Ngày giao', width: '110px', text: (r) => r.deliveredDate ? formatDate(r.deliveredDate) : 'Chưa giao' },
    { key: 'due', header: 'Hạn thanh toán', width: '130px', text: (r) => r.dueDate ? formatDate(r.dueDate) : 'Chưa phát sinh' },
    { key: 'total', header: 'Giá trị điều chỉnh', width: '120px', align: 'right', text: (r) => formatMoney(r.adjustedAmount) },
    { key: 'out', header: 'Còn phải thu', width: '120px', align: 'right', text: (r) => formatMoney(r.outstandingAmount) },
    { key: 'refund', header: 'Cần hoàn', width: '110px', align: 'right', text: (r) => formatMoney(r.refundDueAmount) },
    { key: 'status', header: 'Trạng thái', width: '110px', render: (r) => <StatusChip domain="receivable" value={r.status} /> },
  ];

  return (
    <>
      <PageHeader title="Công nợ" subtitle="Theo dõi số dư từng đơn sau các lần cấn tự động. nhà bán lẻ thanh toán một hoặc nhiều khoản qua PayOS trên Mobile." />
      <div className="grid-3">
        <Stat label="Chưa thu (trong hạn)" value={formatMoney(totals?.unpaidAmount ?? 0)} />
        <Stat label="Quá hạn" value={formatMoney(totals?.overdueAmount ?? 0)} color="var(--c-danger)" note={`${totals?.overdueCount ?? 0} đơn`} />
        <Stat label="Đã thu" value={(totals?.paidCount ?? 0) + ' đơn'} />
      </div>
      {(totals?.overdueCount ?? 0) > 0 && <Callout tone="danger">Có đơn quá hạn thanh toán – lọc "Quá hạn" để xem và liên hệ nhân viên bán hàng phụ trách.</Callout>}
      <div className="row-wrap" style={{ gap: 12, marginBottom: 12 }}>
        <label className="lbl">Tìm kiếm<Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Mã đơn, nhà bán lẻ, nhân viên bán hàng…" /></label>
        <label className="lbl">Trạng thái<Select value={statusFilter} onChange={e => setStatusFilter(e.target.value as ReceivableStatusFilter)}
          options={[{ value: '', label: 'Tất cả trạng thái' }, ...RECEIVABLE_STATUSES.filter(Boolean).map(value => ({ value, label: statusLabels.receivable[value as Exclude<ReceivableStatusFilter, ''>] }))]} /></label>
        <label className="lbl">Sắp xếp<Select value={dateSort} onChange={e => setDateSort(e.target.value as DateSortOrder)} options={DATE_SORT_OPTIONS} /></label>
        {hasActiveFilters && <Button onClick={clearFilters}>Xóa bộ lọc</Button>}
      </div>
      <DataTable
        title="Danh sách công nợ"
        searchable={false}
        rows={pageRows}
        loading={query.isLoading}
        error={query.error}
        rowKey={(r) => r.orderId}
        columns={columns}
        server={pagingProps}
        onRowClick={(r) => navigate(`/orders/${r.orderId}`)}
        rowActionsWidth="150px"
        rowActions={(r) => {
          const showCollect = mayCollect && (r.status === 'Unpaid' || r.status === 'Overdue');
          const showRefund = can(user, 'refunds.manage') && r.refundDueAmount > 0;
          if (!showCollect && !showRefund) return null;
          return (
            <>
              {showCollect && (
                <Button size="sm" variant="primary" onClick={() => setTarget(r)}>
                  Ghi nhận đã thu
                </Button>
              )}
              {showRefund && (
                <Button size="sm" variant="primary" onClick={() => setRefundTarget(r)}>
                  Tạo phiếu hoàn
                </Button>
              )}
            </>
          );
        }}
      />

      <FormDialog
        open={mayCollect && !!target}
        width={540}
        columns={1}
        title={`Ghi nhận thu tiền · ${target?.orderCode ?? ''}`}
        submitLabel="Xác nhận đã thu đủ"
        initial={{ method: 'BankTransfer' }}
        fields={[
          { key: 'info', type: 'info', label: 'Nhà bán lẻ / số tiền', info: () => `${target?.retailerName} · ${formatMoney(target?.outstandingAmount)}` },
          { key: 'method', type: 'info', label: 'Hình thức thu', info: () => 'Chuyển khoản đã đối soát' },
        ]}
        note="Thu đủ khoản được phép thu của đơn. Điểm tích lũy chỉ được xét khi đơn hoàn tất đủ điều kiện nhận hàng, đối soát tiền và xử lý khiếu nại."
        onClose={() => setTarget(null)}
        onSubmit={async (values) => {
          if (!mayCollect || !target) return;
          await collect.mutateAsync({
            orderId: target.orderId,
            collectionMethod: values.method,
            expectedVersion: target.version,
            operationKey: crypto.randomUUID(),
          });
          setTarget(null);
        }}
      />

      {hasOperation(user, 'api:Payments.ListPayOsReconciliations') && (
        <PayOsReconciliationTable mayResolve={can(user, 'payments.reconcilePayOs')} />
      )}

      <DataTable
        stateKey="refunds"
        title="Phiếu hoàn tiền"
        rows={refunds.data?.items}
        loading={refunds.isLoading}
        error={refunds.error}
        rowKey={(refund) => refund.id}
        columns={[
          { key: 'order', header: 'Đơn', text: (refund) => refund.orderCode },
          { key: 'recipient', header: 'Người nhận', text: (refund) => refund.recipient },
          { key: 'amount', header: 'Số tiền', align: 'right', text: (refund) => formatMoney(refund.amount) },
          { key: 'reason', header: 'Lý do', text: (refund) => refund.reason },
          { key: 'status', header: 'Trạng thái', text: (refund) => refund.status === 'PendingRefund' ? 'Chờ hoàn' : refund.status === 'AwaitingVerification' ? 'Chờ quản trị viên xác minh' : 'Đã hoàn' },
        ]}
        server={refundPagingProps}
        rowActions={(refund) => (
          <>
            {can(user, 'refunds.manage') && refund.status === 'PendingRefund' && (
              <Button size="sm" onClick={() => setEvidenceTarget(refund)}>Nộp bằng chứng</Button>
            )}
            {can(user, 'refunds.verify') && refund.status === 'AwaitingVerification' && (
              <Button size="sm" variant="primary" onClick={() => setVerifyTarget(refund)}>Xác minh</Button>
            )}
          </>
        )}
      />

      <FormDialog
        open={can(user, 'refunds.manage') && !!refundTarget}
        width={560}
        columns={1}
        title={`Tạo phiếu hoàn · ${refundTarget?.orderCode ?? ''}`}
        submitLabel="Tạo phiếu"
        initial={{
          amount: refundTarget?.refundDueAmount ?? 0,
          recipient: refundTarget?.retailerName ?? '',
          reason: 'Hoàn chênh lệch sau điều chỉnh được duyệt',
        }}
        fields={[
          { key: 'amount', type: 'number', required: true, label: 'Số tiền hoàn' },
          { key: 'recipient', required: true, label: 'Người nhận' },
          { key: 'reason', type: 'textarea', required: true, label: 'Lý do' },
        ]}
        onClose={() => setRefundTarget(null)}
        onSubmit={async (values) => {
          if (!refundTarget) return;
          await createRefund.mutateAsync({
            salesOrderId: refundTarget.orderId,
            amount: values.amount,
            recipient: values.recipient,
            reason: values.reason,
            operationKey: crypto.randomUUID(),
          });
          setRefundTarget(null);
        }}
      />

      <FormDialog
        open={can(user, 'refunds.manage') && !!evidenceTarget}
        width={560}
        columns={1}
        title={`Bằng chứng hoàn tiền · ${evidenceTarget?.orderCode ?? ''}`}
        submitLabel="Gửi quản trị viên xác minh"
        initial={{ transferredAt: toIsoDateTime(new Date()), transactionReference: '', evidenceReference: '' }}
        fields={[
          {
            key: 'transferredAt', type: 'datetime-local', required: true, label: 'Thời điểm chuyển (giờ Việt Nam)',
            validate: value => {
              try {
                return Date.parse(vietnamDateTimeToIso(String(value))) > Date.now() ? 'Thời điểm chuyển không được ở tương lai.' : undefined;
              } catch { return 'Nhập ngày và giờ hợp lệ.'; }
            },
          },
          { key: 'transactionReference', required: true, label: 'Mã giao dịch' },
          { key: 'evidenceReference', required: true, label: 'Link / mã bằng chứng' },
        ]}
        onClose={() => setEvidenceTarget(null)}
        onSubmit={async (values) => {
          if (!evidenceTarget) return;
          await submitEvidence.mutateAsync({
            id: evidenceTarget.id,
            expectedVersion: evidenceTarget.version,
            transferredAt: vietnamDateTimeToIso(values.transferredAt),
            transactionReference: values.transactionReference,
            evidenceReference: values.evidenceReference,
            operationKey: crypto.randomUUID(),
          });
          setEvidenceTarget(null);
        }}
      />

      <FormDialog
        open={can(user, 'refunds.verify') && !!verifyTarget}
        width={560}
        columns={1}
        title={`Xác minh hoàn tiền · ${verifyTarget?.orderCode ?? ''}`}
        submitLabel="Xác nhận quyết định"
        initial={{ decision: 'approve', note: '' }}
        fields={[
          {
            key: 'decision', type: 'select', required: true, label: 'Quyết định',
            options: [
              { value: 'approve', label: 'Duyệt bằng chứng' },
              { value: 'reject', label: 'Sai bằng chứng – yêu cầu nộp lại' },
            ],
          },
          { key: 'note', type: 'textarea', label: 'Ghi chú', required: true },
        ]}
        onClose={() => setVerifyTarget(null)}
        onSubmit={async (values) => {
          if (!verifyTarget) return;
          await verifyRefund.mutateAsync({
            id: verifyTarget.id,
            expectedVersion: verifyTarget.version,
            approved: values.decision === 'approve',
            note: values.note,
            operationKey: crypto.randomUUID(),
          });
          setVerifyTarget(null);
        }}
      />
    </>
  );
}
