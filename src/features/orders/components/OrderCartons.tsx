import { useQuery } from '@tanstack/react-query';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { Callout, SimpleTable } from '@/shared/ui';
import { ExpandableRecord } from '@/shared/ui/ExpandableRecord';
import { fetchOrderCartons, fetchOrderCartonGroups, type CartonTableRow } from '../orderCartons';
import './OrderCartons.css';

export function useOrderCartons(orderId: string, enabled = true) {
  return useQuery({
    queryKey: ['orders', 'cartons', orderId],
    queryFn: () => fetchOrderCartons(orderId),
    enabled: enabled && !!orderId,
  });
}

export function OrderCartonTable({ cartons, productContext = false, emptyText = 'Chưa có mã thùng đã ghi nhận cho chuyến này.' }: { cartons: CartonTableRow[]; productContext?: boolean; emptyText?: string }) {
  return <div className="order-carton-table"><SimpleTable rows={cartons} empty={emptyText} paginate={cartons.length > 10} columns={[
    { header: 'Mã thùng / QR', cell: carton => carton.cartonId },
    ...(!productContext ? [
      { header: 'SKU', cell: (carton: CartonTableRow) => carton.sku },
      { header: 'Tên hàng', cell: (carton: CartonTableRow) => carton.productName },
    ] : []),
    ...(cartons.some(carton => carton.quantity !== 1) ? [{ header: 'Số thùng', cell: (carton: CartonTableRow) => carton.quantity.toLocaleString('vi-VN') }] : []),
    { header: 'Chứng từ kho', cell: carton => carton.documentCode },
    { header: 'Quét lúc', cell: carton => carton.scannedAt ? formatInstantDateTime(carton.scannedAt) : '—' },
  ]} /></div>;
}

export function OrderCartons({ orderId }: { orderId: string }) {
  const query = useQuery({
    queryKey: ['orders', 'carton-groups', orderId],
    queryFn: () => fetchOrderCartonGroups(orderId),
    enabled: !!orderId,
  });
  if (query.isPending) return <p role="status">Đang tải danh sách thùng…</p>;
  if (query.isError) return <Callout tone="danger">Không tải được danh sách thùng. <button type="button" onClick={() => void query.refetch()}>Thử lại</button></Callout>;
  if (!query.data.length) return <p className="muted">Đơn này chưa có phiếu giao hàng.</p>;
  return <div className="order-carton-groups">{query.data.map(group => <ExpandableRecord
    key={group.id}
    title={`Phiếu giao hàng · ${group.shipmentCode}`}
    subtitle={group.documentCodes.length ? `Chứng từ kho: ${group.documentCodes.join(', ')}` : 'Chưa có mã thùng đã ghi nhận'}
    meta={`${group.cartons.reduce((sum, carton) => sum + carton.quantity, 0).toLocaleString('vi-VN')} thùng`}
    actionLabel="Danh sách thùng"
  ><OrderCartonTable cartons={group.cartons} /></ExpandableRecord>)}</div>;
}
