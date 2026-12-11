import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@/shared/router/compat';
import { http } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { DataTable, Select, type Column } from '@/shared/ui';
import { formatMoney, statusLabel } from '@/shared/lib';

interface BatchOrder {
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
        rows={batch?.orders ?? []}
        columns={columns}
        loading={batches.isLoading}
        error={batches.error}
        rowKey={row => row.orderId}
        onRowClick={row => navigate(`/orders/${row.orderId}`)}
        filterExtra={available.length ? (
          <Select aria-label="Chọn đợt phân bổ" value={batch?.cutoffAt ?? ''}
            onChange={event => { setSelected(event.target.value); setConfirm(false); approve.reset(); }}
            options={available.map(item => ({ value: item.cutoffAt, label: cutoffLabel(item.cutoffAt) }))} />
        ) : undefined}
      />
      {batch?.canApprove && (
        <div className="row-actions">
          {confirm ? <>
            <span>Duyệt đợt {cutoffLabel(batch.cutoffAt)} và gửi báo giá cho các yêu cầu đủ hàng?</span>
            <button type="button" disabled={approve.isPending} onClick={() => approve.mutate(batch.cutoffAt)}>Xác nhận gửi</button>
            <button type="button" disabled={approve.isPending} onClick={() => setConfirm(false)}>Hủy</button>
          </> : <button type="button" onClick={() => setConfirm(true)}>Duyệt và gửi báo giá</button>}
        </div>
      )}
      {approve.error && <p role="alert">{errorMessage(approve.error)}</p>}
      {approve.data && <p role="status">Đã gửi {approve.data.quotesIssued} báo giá.</p>}
    </section>
  );
}
