import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { http, post } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { Button, Callout, Card } from '@/shared/ui';
import './deliveryPlanning.css';

interface PlanningOrder {
  salesOrderId: string;
  orderCode: string;
  retailerName: string;
  status: string;
  version: number;
  orderedQuantity: number;
  inventoryQuantity: number;
  productionQuantity: number;
  unscheduledQuantity: number;
  impactReason: string | null;
}
interface PlanningBatch { cutoffAt: string; orders: PlanningOrder[] }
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
  const client = useQueryClient();
  const query = useQuery({ queryKey: key,
    queryFn: async () => (await http.get<PlanningBatch[]>(`${endpoint}/batches`)).data,
    refetchInterval: 30_000,
  });
  const run = useMutation({
    mutationFn: () => post<number | { processed: number }>(`${endpoint}/run`, {}),
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }); void client.invalidateQueries({ queryKey: ['delivery-plan'] }); },
  });
  return <Card title="Hàng đợi lập lịch giao SO">
    <p className="muted">SO được xử lý theo thứ tự tiếp nhận tại giờ chốt (giờ Việt Nam). Chạy lập lịch chỉ xử lý giờ chốt đã đến và các phương án bị ảnh hưởng; duyệt từng SO để gửi retailer.</p>
    <div className="row-wrap">
      <Button disabled={run.isPending} onClick={() => run.mutate()}>Chạy lập lịch đến hạn</Button>
      <Button disabled={query.isFetching} onClick={() => { void query.refetch(); }}>Tải lại hàng đợi</Button>
    </div>
    {query.isLoading && <p role="status">Đang tải hàng đợi…</p>}
    {(query.error || run.error) && <Callout tone="danger">{errorMessage(query.error ?? run.error)}</Callout>}
    {run.isSuccess && <p role="status">Đã xử lý {typeof run.data === 'number' ? run.data : run.data.processed} SO đến hạn hoặc có thay đổi.</p>}
    {query.data?.length === 0 && <p>Không có SO đang chờ lập lịch hoặc duyệt.</p>}
    {query.data?.map(batch => <section className="delivery-planning-batch" key={batch.cutoffAt} aria-label={`Giờ chốt ${cutoffLabel(batch.cutoffAt)}`}>
      <h3>Giờ chốt {cutoffLabel(batch.cutoffAt)}</h3>
      <div className="tbl-wrap table-fit" tabIndex={0} role="region" aria-label={`SO tại giờ chốt ${cutoffLabel(batch.cutoffAt)}`}><table className="tbl delivery-planning-table">
        <thead><tr><th scope="col">SO / Nhà bán lẻ</th><th scope="col">Trạng thái</th><th scope="col">Đặt (thùng)</th><th scope="col">Tồn kho</th><th scope="col">Sản xuất dự kiến</th><th scope="col">Chưa có lịch</th><th scope="col">Rà soát</th></tr></thead>
        <tbody>{batch.orders.map(order => <tr key={order.salesOrderId}>
          <td><strong>{order.orderCode}</strong><br />{order.retailerName}</td>
          <td>{labels[order.status] ?? order.status}</td><td>{order.orderedQuantity}</td>
          <td>{order.inventoryQuantity}</td><td>{order.productionQuantity}</td><td>{order.unscheduledQuantity}</td>
          <td>{order.impactReason && <p>{order.impactReason} · Cần kiểm tra lịch thay đổi</p>}<Link to={`/orders/${order.salesOrderId}`}>Xem và duyệt {order.orderCode}</Link></td>
        </tr>)}</tbody>
      </table></div>
    </section>)}
  </Card>;
}
