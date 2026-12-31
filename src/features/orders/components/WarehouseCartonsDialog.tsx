import { Modal, QueryState } from '@/shared/ui';
import { OrderCartonTable, useOrderCartons } from './OrderCartons';
import type { OrderDetail } from '../types';

export function WarehouseCartonsDialog({ orderId, progress, onClose }: {
  orderId: string; progress: OrderDetail['warehouseProgress'][number]; onClose: () => void;
}) {
  const query = useOrderCartons(orderId);
  return <Modal open title={`Danh sách thùng · ${progress.warehouseCode}`} width={1100} onClose={onClose}>
    <QueryState query={query}>{cartons => <OrderCartonTable cartons={cartons.filter(carton =>
      carton.warehouseId === progress.warehouseId && (!progress.shipmentId || carton.shipmentId === progress.shipmentId))} />}</QueryState>
  </Modal>;
}
