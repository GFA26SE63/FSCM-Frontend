import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation } from '@/shared/auth/permissions';
import { Button, FormDialog } from '@/shared/ui';
import { formatMoney } from '@/shared/lib';
import { debtApi } from '../api';
import { useCollectReceivable } from '../hooks';
import type { Receivable } from '../types';
function canRecordTransfer(row: Receivable) {
  if (row.orderStatus !== 'Delivered' || !row.deliveredDate || row.status === 'Cancelled') return false;
  if (row.orderPaymentMethod === 'Credit') return row.outstandingAmount > 0 || row.confirmedAmount > 0;
  return row.orderPaymentMethod === 'Prepaid' && row.hasDeliveryInvoice && row.outstandingAmount > 0 &&
    (row.status === 'PartiallyPaid' || row.status === 'Overdue');
}


export function CollectReceivableAction({ orderId }: { orderId: string }) {
 const { user } = useAuth();
 const mayCollect = can(user, 'payments.collect');
 const query = useQuery({ queryKey: ['receivable', orderId], queryFn: () => debtApi.byOrder(orderId),
  enabled: mayCollect && hasOperation(user, 'api:Payments.GetByOrder'), retry: false });
 const collect = useCollectReceivable();
 const [target, setTarget] = useState<Receivable | null>(null);
 const expectedAmount = target?.status === 'Paid' ? target.confirmedAmount : target?.outstandingAmount ?? 0;
 const allowPartial = target?.hasDeliveryInvoice && target.status !== 'Paid' && target.outstandingAmount > 0;
 const row = query.data;
 return <>{mayCollect && row && canRecordTransfer(row) && <Button variant="primary" onClick={() => setTarget(row)}>
  {row.status === 'Paid' ? 'Kiểm tra hoàn tất' : 'Ghi nhận đã thu'}</Button>}
       <FormDialog
        open={mayCollect && !!target}
        width={540}
        columns={1}
        title={`Ghi nhận thu tiền · ${target?.invoiceCode ?? target?.orderCode ?? ''}`}
        submitLabel={allowPartial ? 'Xác nhận số tiền đã thu' : 'Xác nhận đã thu đủ'}
        initial={{ reference: '', receivedAmount: '' }}
        fields={[
          { key: 'info', type: 'info', label: 'Nhà bán lẻ / số tiền cần đối soát', info: () => `${target?.retailerName} · ${formatMoney(expectedAmount)}` },
          { key: 'method', type: 'info', label: 'Hình thức thu', info: () => 'Chuyển khoản đã đối soát' },
          { key: 'reference', label: 'Mã giao dịch ngân hàng', required: true,
            validate: value => String(value ?? '').trim().length > 100 ? 'Mã giao dịch tối đa 100 ký tự.' : undefined },
          { key: 'receivedAmount', type: 'number', label: 'Số tiền trên giao dịch', required: true,
            hint: target?.orderPaymentMethod === 'Prepaid'
              ? 'Thu phần chênh lệch còn thiếu sau khi đối chiếu tiền trả trước với hóa đơn thực nhận.'
              : allowPartial ? 'Có thể thu một phần bằng chuyển khoản. PayOS thanh toán toàn bộ dư nợ hiện tại.' : undefined,
            validate: value => {
              const amount = Number(value);
              if (allowPartial) return !Number.isFinite(amount) || amount <= 0 || amount > expectedAmount
                ? 'Số tiền phải lớn hơn 0 và không vượt dư nợ của hóa đơn.' : undefined;
              return amount !== expectedAmount ? 'Số tiền phải khớp khoản cần đối soát.' : undefined;
            } },
          { key: 'balance', type: 'info', label: 'Còn phải thu sau giao dịch',
            visible: values => Boolean(allowPartial && Number(values.receivedAmount) > 0 && Number(values.receivedAmount) <= expectedAmount),
            info: values => formatMoney(expectedAmount - Number(values.receivedAmount)) },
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
          void query.refetch();
        }}
      />
 </>;
}
