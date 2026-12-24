import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { allocationTracePath, allocationTracePermission } from '../allocationTraceApi';
import { http } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { Button, ConfirmDialog, DataTable, Select, type Column } from '@/shared/ui';
import { formatMoney, statusLabel } from '@/shared/lib';

interface BatchOrder {
  runId?: string;
  orderId: string;
  requestCode?: string;
  purchaseOrderCode: string;
  retailerName: string;
  status: string;
  failure: string | null;
  proposedTotal: number;
}

interface AllocationBatch {
  cutoffAt: string;
  canApprove: boolean;
  orders: BatchOrder[];
}

const endpoint = '/allocation/purchase-order-batches';
const key = ['purchase-order-allocation-batches'];
const cutoffLabel = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date(value));

const columns: Column<BatchOrder>[] = [
  { key: 'requestCode', header: 'Mã yêu cầu', render: row => row.requestCode ?? row.purchaseOrderCode },
  { key: 'retailerName', header: 'Nhà bán lẻ', render: row => row.retailerName },
  { key: 'status', header: 'Kết quả', render: row => row.failure ?? statusLabel('order', row.status) },
  { key: 'total', header: 'Giá đề xuất', render: row => row.failure ? '—' : formatMoney(row.proposedTotal) },
];

export function PurchaseOrderBatches() {
  const { user } = useAuth();
  const canTrace = hasOperation(user, allocationTracePermission);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState('');
  const [confirm, setConfirm] = useState(false);
  const batches = useQuery({
    queryKey: key,
    queryFn: async () => (await http.get<AllocationBatch[]>(endpoint)).data,
    refetchInterval: 30_000,
  });
  const available = batches.data ?? [];
  const batch = available.find(item => item.cutoffAt === selected) ?? available[0];
  const runNow = useMutation({
    mutationFn: async () => (await http.post<{ planned: number }>(endpoint + '/run-now')).data,
    onSuccess: () => { setSelected(''); void queryClient.invalidateQueries({ queryKey: key }); },
  });
  const approve = useMutation({
    mutationFn: async (cutoffAt: string) => (await http.post<{ quotesIssued: number }>(endpoint + '/approve', { cutoffAt })).data,
    onSuccess: () => {
      setConfirm(false);
      void queryClient.invalidateQueries();
    },
  });

  return (
    <section aria-label="Duyệt phân bổ yêu cầu đặt hàng">
      <DataTable
        title="Các đợt phân bổ yêu cầu đặt hàng"
        reloadAction={<Button loading={batches.isFetching} onClick={() => void batches.refetch()}>Tải lại</Button>}
        rows={batch?.orders ?? []}
        columns={canTrace ? [...columns, {
          key: 'trace', header: 'Chi tiết phân bổ', render: row => row.runId
            ? <Link to={allocationTracePath(row.runId)} onClick={e => e.stopPropagation()}
                aria-label={'Xem các bước phân bổ ' + (row.requestCode ?? row.purchaseOrderCode)}>Xem các bước</Link> : '—',
        }] : columns}
        loading={batches.isLoading}
        error={batches.error}
        rowKey={row => row.runId ?? row.orderId}
        onRowClick={row => navigate(`/orders/${row.orderId}`)}
        filterExtra={available.length ? (
          <Select aria-label="Chọn đợt phân bổ" value={batch?.cutoffAt ?? ''}
            onChange={event => { setSelected(event.target.value); setConfirm(false); approve.reset(); }}
            options={available.map(item => ({ value: item.cutoffAt, label: cutoffLabel(item.cutoffAt) }))} />
        ) : undefined}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginTop: 16 }}>
        <div>
          <Button loading={runNow.isPending} onClick={() => runNow.mutate()}>Chạy phân bổ ngay</Button>
          <div className="muted small" style={{ marginTop: 4 }}>Xử lý các yêu cầu đang chờ, không đợi giờ chốt.</div>
        </div>
        {batch?.canApprove && <div style={{ textAlign: 'right' }}>
          <Button variant="primary" onClick={() => setConfirm(true)}>Duyệt và gửi báo giá</Button>
          <div className="muted small" style={{ marginTop: 4 }}>Gửi báo giá cho đợt đang chọn.</div>
        </div>}
      </div>
      {batch && <ConfirmDialog open={confirm} title="Duyệt và gửi báo giá"
        message={<>Duyệt đợt <b>{cutoffLabel(batch.cutoffAt)}</b> và gửi báo giá cho các yêu cầu đủ hàng?</>}
        confirmLabel="Xác nhận gửi" onClose={() => setConfirm(false)}
        onConfirm={() => approve.mutateAsync(batch.cutoffAt).catch(() => setConfirm(false))} />}
      {runNow.error && <p role="alert" className="error">{errorMessage(runNow.error)}</p>}
      {runNow.data && <p role="status" className="muted">Đã chạy phân bổ cho {runNow.data.planned} yêu cầu đang chờ.</p>}
      {approve.error && <p role="alert" className="error">{errorMessage(approve.error)}</p>}
      {approve.data && <p role="status" className="muted">Đã gửi {approve.data.quotesIssued} báo giá.</p>}
    </section>
  );
}
