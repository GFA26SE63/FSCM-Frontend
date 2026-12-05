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
  PageHeader,
  SearchSelect,
  Stat,
  StatusChip,
  type Column,
} from '@/shared/ui';
import { formatDate, formatMoney, statusLabels } from '@/shared/lib';
import { useCollectReceivable, useReceivables } from '../hooks';
import type { Receivable } from '../types';
import { useOrderSales } from '@/features/orders/orderSales';
import { PayOsReconciliationTable } from '../components/PayOsReconciliationTable';

const RECEIVABLE_STATUSES = ['', 'Unpaid', 'PartiallyPaid', 'Paid', 'Overdue', 'Cancelled'] as const;
type ReceivableStatusFilter = (typeof RECEIVABLE_STATUSES)[number];

/** Staff monitoring and alternate confirmed-collection workflow. Retailer PayOS settlement lives on Mobile. */
export function DebtsPage() {
  const { user } = useAuth();
  const mayCollect = can(user, 'payments.collect');
  const navigate = useNavigate();

  const { page, pageSize, search, pagingProps: basePagingProps } = useRestPagination({
    defaultPageSize: 20,
    pageSizeOptions: [10, 20, 50],
    urlState: true,
  });
  const [statusFilter, setStatusFilter] = useEnumParam<ReceivableStatusFilter>(
    'status', RECEIVABLE_STATUSES, '', { resets: ['page'] },
  );
  const [dateSort, setDateSort] = useEnumParam(
    'sort', ['newest', 'oldest', 'dueFar', 'dueNear'] as const, 'newest', { resets: ['page'] },
  );
  const { setParams } = useQueryParams();
  const clearFilters = () => setParams({ status: null, q: null, sort: null, page: null });
  const sortByDue = dateSort === 'dueFar' || dateSort === 'dueNear';
  const query = useReceivables({
    page, pageSize, status: statusFilter, search,
    sortField: sortByDue ? 'due' : 'delivered', oldestFirst: dateSort === 'oldest' || dateSort === 'dueNear',
  });
  const collect = useCollectReceivable();
  const [target, setTarget] = useState<Receivable | null>(null);
  const expectedAmount = target?.status === 'Paid' ? target.confirmedAmount : target?.outstandingAmount ?? 0;

  const pageRows = query.data?.items ?? [];
  const totals = query.data?.totals;
  const { salesNameOf, salesSearchTextOf } = useOrderSales(pageRows.map((row) => row.salesUserId));
  const totalCount = query.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const pagingProps = { ...basePagingProps, page: query.data?.page ?? page, total: totalCount, totalPages };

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
      <DataTable
        title="Danh sách công nợ"
        filterClassName="debts-filter-card"
        searchPlaceholder="Mã đơn, nhà bán lẻ, nhân viên bán hàng…"
        onClear={clearFilters}
        filterExtra={<>
          <label className="lbl">Trạng thái
            <SearchSelect searchable={false} ariaLabel="Trạng thái công nợ" value={statusFilter}
              onChange={value => setStatusFilter(value as ReceivableStatusFilter)}
              options={[{ value: '', label: 'Tất cả trạng thái' }, ...RECEIVABLE_STATUSES.filter(Boolean).map(value => ({ value, label: statusLabels.receivable[value as Exclude<ReceivableStatusFilter, ''>] }))]} />
          </label>
          <label className="lbl">Ngày giao
            <SearchSelect searchable={false} ariaLabel="Sắp xếp theo ngày giao" value={sortByDue ? '' : dateSort}
              onChange={value => { if (value === 'newest' || value === 'oldest') setDateSort(value); }}
              options={[{ value: '', label: 'Chọn sắp xếp', disabled: true }, { value: 'newest', label: 'Mới nhất' }, { value: 'oldest', label: 'Cũ nhất' }]} />
          </label>
          <label className="lbl">Hạn thanh toán
            <SearchSelect searchable={false} ariaLabel="Sắp xếp theo hạn thanh toán" value={sortByDue ? dateSort : ''}
              onChange={value => { if (value === 'dueFar' || value === 'dueNear') setDateSort(value); }}
              options={[{ value: '', label: 'Chọn sắp xếp', disabled: true }, { value: 'dueFar', label: 'Hạn xa nhất' }, { value: 'dueNear', label: 'Hạn gần nhất' }]} />
          </label>
        </>}
        rows={pageRows}
        loading={query.isLoading}
        error={query.error}
        rowKey={(r) => r.orderId}
        columns={columns}
        server={pagingProps}
        onRowClick={(r) => navigate(`/orders/${r.orderId}`)}
        rowActionsWidth="150px"
        rowActions={(r) => mayCollect && r.orderPaymentMethod === 'Credit' && r.orderStatus === 'Delivered' &&
          r.deliveredDate && r.status !== 'Cancelled' && (r.outstandingAmount > 0 || r.confirmedAmount > 0) ? (
          <Button size="sm" variant="primary" onClick={() => setTarget(r)}>
            {r.status === 'Paid' ? 'Kiểm tra hoàn tất' : 'Ghi nhận đã thu'}
          </Button>
        ) : null}
      />

      <FormDialog
        open={mayCollect && !!target}
        width={540}
        columns={1}
        title={`Ghi nhận thu tiền · ${target?.orderCode ?? ''}`}
        submitLabel="Xác nhận đã thu đủ"
        initial={{ reference: '', receivedAmount: '' }}
        fields={[
          { key: 'info', type: 'info', label: 'Nhà bán lẻ / số tiền cần đối soát', info: () => `${target?.retailerName} · ${formatMoney(expectedAmount)}` },
          { key: 'method', type: 'info', label: 'Hình thức thu', info: () => 'Chuyển khoản đã đối soát' },
          { key: 'reference', label: 'Mã giao dịch ngân hàng', required: true,
            validate: value => String(value ?? '').trim().length > 100 ? 'Mã giao dịch tối đa 100 ký tự.' : undefined },
          { key: 'receivedAmount', type: 'number', label: 'Số tiền trên giao dịch', required: true,
            validate: value => Number(value) !== expectedAmount ? 'Số tiền phải khớp khoản cần đối soát.' : undefined },
        ]}
        note="Chỉ xác nhận sau khi đã đối chiếu mã và số tiền giao dịch với sao kê ngân hàng."
        onClose={() => setTarget(null)}
        onSubmit={async (values) => {
          if (!mayCollect || !target) return;
          await collect.mutateAsync({
            orderId: target.orderId,
            collectionMethod: 'BankTransfer',
            reference: String(values.reference).trim(),
            receivedAmount: Number(values.receivedAmount),
            expectedVersion: target.version,
            operationKey: crypto.randomUUID(),
          });
          setTarget(null);
        }}
      />

      {hasOperation(user, 'api:Payments.ListPayOsReconciliations') && (
        <PayOsReconciliationTable mayResolve={can(user, 'payments.reconcilePayOs')} />
      )}

    </>
  );
}
