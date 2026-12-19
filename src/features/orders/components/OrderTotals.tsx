import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasScreen } from '@/shared/auth/permissions';
import { formatMoney } from '@/shared/lib';
import { complaintApi } from '@/features/complaints/api';
import { requestTypeLabel } from '@/features/complaints/types';
import type { OrderDetail } from '../types';

/** Order money summary: original total stays as-is; each settled claim is listed as its own deduction. */
export function OrderTotals({ order }: { order: OrderDetail }) {
  const { user } = useAuth();
  const payment = order.payment;
  const recoveryReduction = order.allocationRecoveryPriceReduction ?? 0;
  // Approved claims lower payment.adjustedAmount below payment.amount; cancelled payments zero it, so skip those.
  const deducted = payment && payment.status !== 'Cancelled' ? Math.max(0, payment.amount - payment.adjustedAmount) : 0;

  // shortcut: complaintReads has no order filter, so the role-scoped list is filtered here; add a server filter if the list grows large.
  const complaints = useQuery({
    queryKey: ['complaints', 'list'],
    queryFn: complaintApi.list,
    enabled: deducted > 0 && hasScreen(user, 'complaints'),
  });
  const settled = (complaints.data ?? [])
    .filter((c) => c.salesOrderId === order.id && c.financialAdjustmentApplied && c.adjustmentAmount > 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const listed = settled.reduce((sum, c) => sum + c.adjustmentAmount, 0);
  const other = Math.max(0, deducted - listed - recoveryReduction);

  return (
    <div className="order-totals">
      <span>Tổng dự kiến</span>
      <span>{formatMoney(order.indicativeAmount)}</span>

      <span>{order.parentSalesOrderId ? 'Tổng khi phân bổ DO' : 'Tổng chính thức'}</span>
      <b>{order.officialAmount == null ? 'Chưa có kết quả phân bổ' : formatMoney(order.officialAmount)}</b>

      {order.cancelledByAllocationRecovery ? (
        <>
          <span>Phải thu sau khi hủy do thiếu lô thay thế</span>
          <b>{formatMoney(payment?.adjustedAmount ?? 0)}</b>
        </>
      ) : recoveryReduction > 0 && (
        <>
          <span>Giảm giá sau khi thay lô bị khóa</span>
          <span className="order-totals-deduct">−{formatMoney(recoveryReduction)}</span>
        </>
      )}

      {deducted > 0 && (
        <>
          {settled.map((c) => (
            <Fragment key={c.id}>
              <span>
                Giảm trừ <Link to={`/complaints/${c.code}`}>{c.code}</Link> · {requestTypeLabel(c.requestType)}
                <small className="order-totals-note">
                  {[
                    c.debtOffsetAmount ? `Cấn trừ công nợ ${formatMoney(c.debtOffsetAmount)}` : null,
                    c.refundAmount ? `Hoàn tiền ${formatMoney(c.refundAmount)}` : null,
                  ].filter(Boolean).join(' · ')}
                </small>
              </span>
              <span className="order-totals-deduct">−{formatMoney(c.adjustmentAmount)}</span>
            </Fragment>
          ))}

          {other > 0 && (
            <>
              <span>{order.parentSalesOrderId || settled.length || recoveryReduction > 0 ? 'Giảm trừ khác' : 'Giảm trừ khiếu nại'}</span>
              <span className="order-totals-deduct">−{formatMoney(other)}</span>
            </>
          )}

          <span className="order-totals-final">Còn lại sau giảm trừ</span>
          <b className="order-totals-final">{formatMoney(payment!.adjustedAmount)}</b>
        </>
      )}
    </div>
  );
}
