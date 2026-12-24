import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks';
import { post } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import { Link } from '@/shared/router/compat';
import { formatDateTime, formatMoney } from '@/shared/lib';
import type { InventoryLockItem } from '../types';

export interface AllocationRecoveryPart {
  originalAllocationId: string;
  originalBatchCode: string;
  replacementAllocationId: string;
  replacementBatchCode: string;
  sku: string;
  quantity: number;
  previousAmount: number;
  replacementAmount: number;
  chargedAmount: number;
  companyDifference: number;
}

export interface AllocationRecovery {
  id: string;
  lockId: string;
  orderId: string;
  orderCode: string;
  outcome: 'Replaced' | 'Cancelled' | 'NeedsHandling';
  previousAmount: number;
  replacementAmount: number;
  chargedAmount: number;
  companyDifference: number;
  debtReduction: number;
  refundAmount: number;
  refundId: string | null;
  message: string;
  occurredAt: string;
  parts: AllocationRecoveryPart[];
}

const outcomes = { Replaced: 'Đã thay lô', Cancelled: 'Đã hủy đơn', NeedsHandling: 'Kho cần xử lý' };

export function AllocationRecoveryHistory({ entries }: { entries: AllocationRecovery[] }) {
  if (!entries.length) return <p className="muted">Chưa có đơn phải phân bổ lại do khóa lô này.</p>;
  return <div style={{ display: 'grid', gap: 12 }}>
    {entries.map(entry => <article key={entry.id} style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <Link to={`/orders/${entry.orderId}`}>{entry.orderCode}</Link>
        <strong>{outcomes[entry.outcome]}</strong>
        <span className="muted">{formatDateTime(entry.occurredAt)}</span>
      </div>
      <p>{entry.message}</p>
      {entry.outcome !== 'NeedsHandling' && <div style={{ overflowX: 'auto' }}>
        <table className="table" style={{ minWidth: 640, width: '100%' }}>
          <caption style={{ textAlign: 'left', paddingBottom: 8 }}>Đối soát phần hàng thay thế</caption>
          <thead><tr>
            <th scope="col">Giá trước thay lô</th><th scope="col">Giá tính lại</th>
            <th scope="col">Giá áp dụng</th><th scope="col">Kho chịu chênh lệch</th>
            <th scope="col">Giảm công nợ</th><th scope="col">Tiền chờ hoàn</th>
          </tr></thead>
          <tbody><tr>
            <td>{formatMoney(entry.previousAmount)}</td><td>{formatMoney(entry.replacementAmount)}</td>
            <td>{formatMoney(entry.chargedAmount)}</td><td>{formatMoney(entry.companyDifference)}</td>
            <td>{formatMoney(entry.debtReduction)}</td><td>{formatMoney(entry.refundAmount)}</td>
          </tr></tbody>
        </table>
      </div>}
      {entry.parts.length > 0 && <ul>{entry.parts.map(part => <li key={part.replacementAllocationId}>
        {part.sku}: {part.originalBatchCode} → {part.replacementBatchCode} · {part.quantity.toLocaleString('vi-VN')} thùng
      </li>)}</ul>}
      {entry.refundId && <Link to={`/refunds/${entry.refundId}`}>Xem phiếu hoàn tiền tham chiếu đơn {entry.orderCode}</Link>}
    </article>)}
  </div>;
}

export function AllocationRecoveryPanel({ locks }: { locks: InventoryLockItem[] }) {
  const { user } = useAuth();
  const visible = hasOperation(user, 'api:InventoryLocks.AllocationHistory');
  const query = useQuery({
    queryKey: ['inventory-locks', 'allocation-history', locks.map(lock => lock.id).sort()],
    queryFn: async () => (await Promise.all(locks.map(lock => graphql<{ inventoryAllocationHistory: AllocationRecovery[] }>(
      `query InventoryAllocationHistory($lockId: UUID!) { inventoryAllocationHistory(lockId: $lockId) {
        id lockId orderId orderCode outcome previousAmount replacementAmount chargedAmount companyDifference
        debtReduction refundAmount refundId message occurredAt
        parts { originalAllocationId originalBatchCode replacementAllocationId replacementBatchCode sku quantity
          previousAmount replacementAmount chargedAmount companyDifference }
      } }`, { lockId: lock.id }).then(data => data.inventoryAllocationHistory)))).flat()
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    enabled: visible && locks.length > 0,
    retry: false,
  });
  const retry = useApiMutation((lockId: string) => post<AllocationRecovery[]>(
    `/inventory-locks/${encodeURIComponent(lockId)}/allocation/retry`, {}),
  { permission: 'inventory.reallocate', success: 'Đã kiểm tra và xử lý phân bổ lại. Xem kết quả bên dưới.' });
  if (!visible || !locks.length) return null;
  return <section className="card" aria-label="Phân bổ lại do khóa lô" style={{ padding: 16 }}>
    <div className="row-wrap">
      <h2 className="sec spacer">Phân bổ lại do khóa lô</h2>
      <button type="button" className="btn" disabled={query.isFetching} onClick={() => void query.refetch()}>Tải lại</button>
    </div>
    <p className="muted">Giá tăng được kho chịu chênh lệch. Giá giảm được trừ công nợ hoặc lập phiếu hoàn phần đã thu dư.</p>
    {can(user, 'inventory.reallocate') && locks.filter(lock => lock.status === 'Active' && lock.requiresResolution)
      .map(lock => <button key={lock.id} type="button" className="btn" disabled={retry.isPending}
        onClick={() => retry.mutate(lock.id)}>
        {retry.isPending && retry.variables === lock.id ? 'Đang phân bổ lại…' : `Phân bổ lại phần bị khóa${lock.targetCode ? ` · ${lock.targetCode}` : ''}`}
      </button>)}
    {query.isLoading && <p role="status">Đang tải lịch sử phân bổ lại…</p>}
    {query.isError && <p role="alert">Không tải được lịch sử.</p>}
    {query.isSuccess && <AllocationRecoveryHistory entries={query.data} />}
  </section>;
}
