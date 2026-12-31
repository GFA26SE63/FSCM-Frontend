import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useQueryParams } from '@/shared/router/listState';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { http, post } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { deliveryPlanningApi } from '../deliveryPlanningApi';
import { errorMessage } from '@/shared/api/errors';
import { AdvancedFilterCard, Button, Callout, Card, ConfirmDialog, Input, SearchSelect, SimpleTable } from '@/shared/ui';
import './deliveryPlanning.css';

import { filterPlanningQueue, type PlanningBatch } from './planningQueueFilters';

const endpoint = '/delivery-planning';
const key = ['delivery-planning-batches'];
const labels: Record<string, string> = {
  Queued: 'Chờ giờ chốt', AwaitingPlanning: 'Chờ lập lịch', AwaitingApproval: 'Chờ duyệt lịch',
  Approved: 'Chờ retailer xác nhận', Confirmed: 'Đã xác nhận', Completed: 'Hoàn tất',
};
const cutoffLabel = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date(value));

export function DeliveryPlanningBatches() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [confirmAction, setConfirmAction] = useState<'run' | 'prepare' | null>(null);
  const query = useQuery({ queryKey: key,
    queryFn: async () => (await http.get<PlanningBatch[]>(`${endpoint}/batches`)).data,
    refetchInterval: 30_000,
  });
  const run = useMutation({
    mutationFn: () => post<number | { processed: number }>(`${endpoint}/run`, {}),
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }); void client.invalidateQueries({ queryKey: ['delivery-plan'] }); },
  });
  const allocate = useMutation({
    mutationFn: deliveryPlanningApi.allocateQueued,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['delivery-plan'] });
      void client.invalidateQueries({ queryKey: ['orders'] });
    },
  });
  const hasQueued = query.data?.some(batch => batch.orders.some(order => order.status === 'Queued')) === true;
  const prepare = useMutation({ mutationFn: deliveryPlanningApi.prepareReady, onSuccess: () => {
    void client.invalidateQueries({ queryKey: key }); void client.invalidateQueries({ queryKey: ['delivery-plan'] });
    void client.invalidateQueries({ queryKey: ['orders'] });
  } });
  const { params, setParams } = useQueryParams();
  const search = params.get('planning.q') ?? '';
  const status = params.get('planning.status') ?? '';
  const sort = params.get('planning.sort') === 'oldest' ? 'oldest' : 'newest';
  const rows = filterPlanningQueue(query.data ?? [], { search, status, sort });
  const busy = run.isPending || allocate.isPending || prepare.isPending;
  return <div className="stack">
    <AdvancedFilterCard className="planning-queue-filters">
      <label className="lbl planning-queue-search">Tìm kiếm<Input value={search} placeholder="Tìm mã SO hoặc tên nhà bán lẻ…"
        onChange={event => setParams({ 'planning.q': event.target.value })} /></label>
      <label className="lbl">Trạng thái<SearchSelect searchable={false} ariaLabel="Trạng thái lập lịch" value={status}
        options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))]}
        onChange={value => setParams({ 'planning.status': value })} /></label>
      <label className="lbl">Sắp xếp theo giờ chốt<SearchSelect searchable={false} ariaLabel="Sắp xếp theo giờ chốt" value={sort}
        options={[{ value: 'newest', label: 'Mới nhất' }, { value: 'oldest', label: 'Cũ nhất' }]}
        onChange={value => setParams({ 'planning.sort': value === 'oldest' ? value : null })} /></label>
      <Button type="button" onClick={() => setParams({ 'planning.q': null, 'planning.status': null, 'planning.sort': null })}><RotateCcw size={16} aria-hidden />Xóa lọc</Button>
    </AdvancedFilterCard>
    <Card title="Hàng đợi lập lịch giao SO" actions={
    <Button disabled={query.isFetching} onClick={() => { void query.refetch(); }}>Tải lại</Button>
  }>
    <div className="row-wrap delivery-planning-actions">
      {user?.role === 'Admin' && <Button variant="primary" loading={allocate.isPending} disabled={busy || !hasQueued}
        onClick={() => allocate.mutate()}>Phân bổ tất cả đơn chờ</Button>}
      <Button disabled={busy} onClick={() => setConfirmAction('run')}>Chạy lập lịch đến hạn</Button>
      {['Admin', 'Operator'].includes(user?.role ?? '') && <Button loading={prepare.isPending} disabled={busy}
        onClick={() => setConfirmAction('prepare')}>Chuẩn bị tất cả đợt đủ điều kiện</Button>}
    </div>
    {confirmAction && <ConfirmDialog open
      title={confirmAction === 'run' ? 'Chạy lập lịch đến hạn?' : 'Chuẩn bị tất cả đợt đủ điều kiện?'}
      message={confirmAction === 'run'
        ? 'Bạn có muốn chạy lập lịch cho các đơn đến hạn hoặc có phương án bị ảnh hưởng?'
        : 'Bạn có muốn chuẩn bị tất cả đợt giao đủ điều kiện trên toàn hệ thống?'}
      confirmLabel="Xác nhận" onClose={() => setConfirmAction(null)}
      onConfirm={() => {
        if (busy) return;
        setConfirmAction(null);
        if (confirmAction === 'run') run.mutate();
        else prepare.mutate();
      }} />}
    {query.isLoading && <p role="status">Đang tải hàng đợi…</p>}
    {(query.error || run.error || allocate.error) && <Callout tone="danger">{errorMessage(query.error ?? run.error ?? allocate.error)}</Callout>}
    {prepare.error && <Callout tone="danger">{errorMessage(prepare.error)}</Callout>}
    {prepare.isSuccess && <p role="status">Đã chuẩn bị {prepare.data.prepared} đợt trên toàn hệ thống; {prepare.data.failed} đợt cần kiểm tra tại SO tương ứng.</p>}
    {prepare.data?.results.filter(result => !result.prepared).map(result => <Callout key={result.waveId} tone="warn">
      <Link to={`/orders/${result.salesOrderId}`}>{query.data?.flatMap(b => b.orders).find(o => o.salesOrderId === result.salesOrderId)?.orderCode ?? 'SO cần kiểm tra'}</Link>: {result.error}
    </Callout>)}
    {allocate.isSuccess && <p role="status">Đã phân bổ {allocate.data.processed} SO đang chờ. Kiểm tra và duyệt các phương án bên dưới.</p>}
    {run.isSuccess && <p role="status">Đã xử lý {typeof run.data === 'number' ? run.data : run.data.processed} SO đến hạn hoặc có thay đổi.</p>}
    {query.data?.length === 0 && <p>Không có SO đang chờ lập lịch hoặc duyệt.</p>}

    <SimpleTable paginate rows={rows} resetPageKey={JSON.stringify([search, status, sort])} columns={[
      { header: 'Giờ chốt', cell: order => cutoffLabel(order.cutoffAt) },
      { header: 'SO / Nhà bán lẻ', cell: order => <><Link to={`/orders/${order.salesOrderId}`}><strong>{order.orderCode}</strong></Link><br />{order.retailerName}</> },
      { header: 'Trạng thái', cell: order => labels[order.status] ?? order.status },
      { header: 'Đặt (thùng)', align: 'right', cell: order => order.orderedQuantity },
      { header: 'Tồn kho', align: 'right', cell: order => order.inventoryQuantity },
      { header: 'Sản xuất dự kiến', align: 'right', cell: order => order.productionQuantity },
      { header: 'Chưa có lịch', align: 'right', cell: order => order.unscheduledQuantity },
      { header: 'Rà soát', cell: order => <>{order.impactReason && <p>{order.impactReason}</p>}
        {order.status !== 'Queued' && hasOperation(user, 'api:DeliveryPlanning.Trace') &&
          <Link to={`/allocation/delivery/${order.salesOrderId}/trace`}>Các bước lập lịch</Link>}</> },
    ]} empty="Không có SO phù hợp với bộ lọc." />

  </Card>
  </div>;
}
