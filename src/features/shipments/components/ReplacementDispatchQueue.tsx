import { useQuery } from '@tanstack/react-query';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { graphql } from '@/shared/api/graphql';
import { useStringParam } from '@/shared/router/listState';
import { Card, Chip, Modal, QueryState, SimpleTable } from '@/shared/ui';
import { PART_STATUS } from './ExportOrderCard';
import { ShipmentOperations } from './ShipmentOperations';
import type { Shipment } from '../types';

interface ReplacementDispatchRow {
  id: string;
  salesOrderId: string;
  warehouseId: string;
  shipmentCode: string;
  status: Shipment['status'];
  totalQuantity: number;
  driverNameSnapshot: string | null;
  plateNumberSnapshot: string | null;
}

async function loadReplacementDispatches() {
  const rows: ReplacementDispatchRow[] = [];
  const cursors = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const data: { entities: { shipments: {
      nodes: ReplacementDispatchRow[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    } } } = await graphql(`query ReplacementDispatches($after: String) {
      entities {
        shipments(first: 100, after: $after, where: { replacementCaseId: { neq: null } }, order: [{ createdAt: DESC }, { id: DESC }]) {
          nodes { id salesOrderId warehouseId shipmentCode status totalQuantity driverNameSnapshot plateNumberSnapshot }
          pageInfo { hasNextPage endCursor }
        }
      }
    }`, { after });
    const { nodes, pageInfo } = data.entities.shipments;
    rows.push(...nodes);
    if (!pageInfo.hasNextPage) return rows;
    if (!pageInfo.endCursor || cursors.has(pageInfo.endCursor)) throw new Error('Không tải được đầy đủ phiếu giao hàng thay thế.');
    cursors.add(pageInfo.endCursor);
    after = pageInfo.endCursor;
  }
}

export function ReplacementDispatchQueue({ tab }: { tab: 'requests' | 'history' }) {
  const [shipmentId, setShipmentId] = useStringParam('replacementShipment');
  const shipments = useQuery({ queryKey: ['shipments', 'replacement-dispatches'], queryFn: loadReplacementDispatches,
    refetchInterval: tab === 'requests' ? 15000 : false });
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const warehouseById = new Map(warehouses.map(warehouse => [warehouse.id, warehouse.name]));
  const history = tab === 'history';
  return <Card title={history ? 'Lịch sử giao bù hoặc đổi hàng' : 'Điều phối giao bù hoặc đổi hàng'}>
    <QueryState query={shipments}>{(rows) => {
      const visible = rows.filter(row => (row.status === 'Received' || row.status === 'ClosedUndelivered') === history);
      const selected = rows.find(row => row.id === shipmentId);
      return <>
        <SimpleTable rows={visible} onRowClick={row => setShipmentId(row.id)}
          empty={history ? 'Chưa có phiếu giao hàng thay thế đã kết thúc.' : 'Chưa có phiếu giao hàng thay thế chờ hoặc đang điều phối.'}
          columns={[
            { header: 'Mã phiếu giao', cell: row => <b>{row.shipmentCode}</b> },
            { header: 'Kho xuất', cell: row => warehouseById.get(row.warehouseId) ?? '—' },
            { header: 'Số thùng', align: 'right', cell: row => row.totalQuantity },
            { header: 'Tài xế / xe', cell: row => [row.driverNameSnapshot, row.plateNumberSnapshot].filter(Boolean).join(' · ') || 'Chưa phân công' },
            { header: 'Trạng thái', cell: row => <Chip tone={PART_STATUS[row.status]?.tone ?? 'neutral'}>{PART_STATUS[row.status]?.label ?? row.status}</Chip> },
          ]} />
        {selected && <Modal open width={1100} title="Chi tiết giao bù hoặc đổi hàng" subtitle={selected.shipmentCode}
          onClose={() => setShipmentId('')}>
          <ShipmentOperations orderId={selected.salesOrderId} shipmentId={selected.id} sort="desc" />
        </Modal>}
      </>;
    }}</QueryState>
  </Card>;
}
