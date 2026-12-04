import { useQuery } from '@tanstack/react-query';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { graphql } from '@/shared/api/graphql';
import { PaginationControls, useCursorPagination, parsePageSize, DEFAULT_PAGE_SIZES, type PageInfo } from '@/shared/pagination';
import { paramName, useQueryParams, useStringParam } from '@/shared/router/listState';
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

const rowFields = 'id salesOrderId warehouseId shipmentCode status totalQuantity driverNameSnapshot plateNumberSnapshot';

export function ReplacementDispatchQueue({ tab }: { tab: 'requests' | 'history' }) {
  const [shipmentId, setShipmentId] = useStringParam('replacementShipment');
  const { params } = useQueryParams();
  const stateKey = 'replacement-dispatch-' + tab;
  const after = params.get(paramName(stateKey, 'after'));
  const before = after ? null : params.get(paramName(stateKey, 'before'));
  const size = parsePageSize(params.get(paramName(stateKey, 'size')), DEFAULT_PAGE_SIZES, 10);
  const history = tab === 'history';
  const shipments = useQuery({
    queryKey: ['shipments', 'replacement-dispatches', tab, size, after, before],
    refetchInterval: history ? false : 15000,
    queryFn: async () => {
      const paging = before ? `last: ${size}, before: $cursor` : `first: ${size}, after: $cursor`;
      const status = history
        ? 'or: [{ status: { eq: "Received" } }, { status: { eq: "ClosedUndelivered" } }]'
        : 'and: [{ status: { neq: "Received" } }, { status: { neq: "ClosedUndelivered" } }]';
      const data = await graphql<{ entities: { shipments: {
        nodes: ReplacementDispatchRow[]; pageInfo: PageInfo; totalCount: number;
      } } }>(`query ReplacementDispatches($cursor: String) {
        entities { shipments(${paging}, where: { replacementCaseId: { neq: null }, ${status} }, order: [{ createdAt: DESC }, { id: DESC }]) {
          nodes { ${rowFields} }
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          totalCount
        } }
      }`, { cursor: before ?? after });
      return data.entities.shipments;
    },
  });
  const { pagingProps } = useCursorPagination({
    stateKey, pageInfo: shipments.data?.pageInfo, totalCount: shipments.data?.totalCount,
    loading: shipments.isPending, error: shipments.error,
  });
  const pageSelection = shipments.data?.nodes.find(row => row.id === shipmentId);
  const detail = useQuery({
    queryKey: ['shipments', 'replacement-dispatch-detail', shipmentId],
    enabled: !!shipmentId && !pageSelection,
    queryFn: async () => {
      const data = await graphql<{ entities: { shipments: { nodes: ReplacementDispatchRow[] } } }>(`
        query ReplacementDispatchDetail($id: UUID!) {
          entities { shipments(first: 1, where: { id: { eq: $id }, replacementCaseId: { neq: null } }) {
            nodes { ${rowFields} }
          } }
        }`, { id: shipmentId });
      return data.entities.shipments.nodes[0] ?? null;
    },
  });
  const selected = pageSelection ?? detail.data;
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const warehouseById = new Map(warehouses.map(warehouse => [warehouse.id, warehouse.name]));
  return <Card title={history ? 'Lịch sử giao bù hoặc đổi hàng' : 'Điều phối giao bù hoặc đổi hàng'}>
    <QueryState query={shipments}>{page => <>
        <SimpleTable rows={page.nodes} paginate={false} onRowClick={row => setShipmentId(row.id)}
          empty={history ? 'Chưa có phiếu giao hàng thay thế đã kết thúc.' : 'Chưa có phiếu giao hàng thay thế chờ hoặc đang điều phối.'}
          columns={[
            { header: 'Mã phiếu giao', cell: row => <b>{row.shipmentCode}</b> },
            { header: 'Kho xuất', cell: row => warehouseById.get(row.warehouseId) ?? '—' },
            { header: 'Số thùng', align: 'right', cell: row => row.totalQuantity },
            { header: 'Tài xế / xe', cell: row => [row.driverNameSnapshot, row.plateNumberSnapshot].filter(Boolean).join(' · ') || 'Chưa phân công' },
            { header: 'Trạng thái', cell: row => <Chip tone={PART_STATUS[row.status]?.tone ?? 'neutral'}>{PART_STATUS[row.status]?.label ?? row.status}</Chip> },
          ]} />
        <PaginationControls mode="cursor" cursorPaging={pagingProps} />
      </>}</QueryState>
    {selected && <Modal open width={1100} title="Chi tiết giao bù hoặc đổi hàng" subtitle={selected.shipmentCode}
          onClose={() => setShipmentId('')}>
          <ShipmentOperations orderId={selected.salesOrderId} shipmentId={selected.id} sort="desc" />
        </Modal>}
  </Card>;
}
