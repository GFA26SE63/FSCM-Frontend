import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { http } from '@/shared/api/http';
import { useApiMutation } from '@/shared/hooks';
import { formatDateTime, formatMoney } from '@/shared/lib';
import { Button, DataTable, FormDialog } from '@/shared/ui';

interface PayOsReconciliation {
  reference: string;
  orderCode: string;
  retailerName: string;
  payOsOrderCode: number;
  paymentLinkId: string;
  amount: number;
  currency: string;
  transferredAt: string;
  reason: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  evidenceReference: string | null;
}

const reasonLabels: Record<string, string> = {
  OrderCancelled: 'Đơn đã hủy',
  CheckoutMismatch: 'Không khớp link thanh toán hiện tại',
  AlreadyPaid: 'Đơn đã được thanh toán',
  AmountOrCurrencyMismatch: 'Sai số tiền hoặc đơn vị tiền tệ',
};

const queryKey = ['debts', 'payos-reconciliations'];
const endpoint = '/payments/payos/reconciliations';
const amountText = ({ amount, currency }: PayOsReconciliation) =>
  currency === 'VND' ? formatMoney(amount) : `${amount.toLocaleString('vi-VN')} ${currency}`;
const validateLength = (value: unknown) =>
  String(value).trim().length > 500 ? 'Tối đa 500 ký tự.' : undefined;

export function PayOsReconciliationTable({ mayResolve }: { mayResolve: boolean }) {
  const query = useQuery({
    queryKey,
    queryFn: () => http.get<PayOsReconciliation[]>(endpoint).then(response => response.data),
  });
  const resolve = useApiMutation(
    (body: { reference: string; note: string; evidenceReference: string }) =>
      http.post<void>(`${endpoint}/resolve`, body),
    { permission: 'payments.reconcilePayOs', success: 'Đã lưu kết quả đối soát payOS.' },
  );
  const [target, setTarget] = useState<PayOsReconciliation | null>(null);

  return (
    <>
      <DataTable
        stateKey="payos-reconciliation"
        title="Giao dịch payOS cần đối soát"
        reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
        rows={query.data}
        error={query.error}
        loading={query.isLoading}
        rowKey={row => row.reference}
        columns={[
          { key: 'order', header: 'Đơn / nhà bán lẻ', text: row => `${row.orderCode} · ${row.retailerName}` },
          { key: 'reference', header: 'Mã giao dịch', text: row => row.reference },
          { key: 'time', header: 'Thời điểm chuyển', text: row => formatDateTime(row.transferredAt) },
          { key: 'amount', header: 'Số tiền', align: 'right', text: amountText },
          { key: 'reason', header: 'Lý do', text: row => reasonLabels[row.reason] ?? row.reason },
          {
            key: 'status', header: 'Đối soát',
            text: row => row.resolvedAt
              ? `Đã xử lý ${formatDateTime(row.resolvedAt)} · ${row.resolutionNote} · ${row.evidenceReference}`
              : 'Chờ xử lý',
          },
        ]}
        rowActions={row => mayResolve && !row.resolvedAt && (
          <Button size="sm" onClick={() => setTarget(row)}>Ghi kết quả</Button>
        )}
      />
      <FormDialog
        open={!!target}
        width={560}
        columns={1}
        title={`Đối soát payOS · ${target?.reference ?? ''}`}
        submitLabel="Lưu kết quả đối soát"
        initial={{ note: '', evidenceReference: '' }}
        fields={[
          {
            key: 'transfer', type: 'info', label: 'Giao dịch',
            info: () => target ? `${target.orderCode} · ${amountText(target)} · ${formatDateTime(target.transferredAt)}` : '',
          },
          {
            key: 'checkout', type: 'info', label: 'Mã đơn payOS / mã link',
            info: () => target ? `${target.payOsOrderCode} / ${target.paymentLinkId}` : '',
          },
          { key: 'note', type: 'textarea', required: true, label: 'Kết quả xử lý', validate: validateLength },
          { key: 'evidenceReference', required: true, label: 'Mã hoặc liên kết chứng từ', validate: validateLength },
        ]}
        note="Thực hiện hoàn tiền hoặc xử lý theo chứng từ ngân hàng trước khi lưu kết quả."
        onClose={() => setTarget(null)}
        onSubmit={async values => {
          if (!target || !mayResolve) return;
          await resolve.mutateAsync({ reference: target.reference, note: values.note, evidenceReference: values.evidenceReference });
          setTarget(null);
        }}
      />
    </>
  );
}
