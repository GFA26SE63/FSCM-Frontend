import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { exportCursorPages } from '@/shared/lib/exportPages';
import { useQuery } from '@tanstack/react-query';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { useWarehouseListFilters, WarehouseListFilters } from '@/features/warehouses/components/WarehouseListFilters';
import { graphql } from '@/shared/api/graphql';
import { PaginationControls, useCursorPagination, parsePageSize, DEFAULT_PAGE_SIZES, type PageInfo } from '@/shared/pagination';
import { paramName, useQueryParams, useStringParam } from '@/shared/router/listState';
import { Button, Card, Chip, Modal, QueryState, SimpleTable } from '@/shared/ui';
import { formatInstantDateTime } from '@/shared/lib/dates';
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
  issuedAt: string | null;
}

const rowFields = 'id salesOrderId warehouseId shipmentCode status totalQuantity driverNameSnapshot plateNumberSnapshot issuedAt';
const statusKeys = {
  requests: ['Issued', 'Delivering', 'Exception', 'Ready', 'WaitingToPick'],
  history: ['Received', 'ClosedUndelivered'],
  issued: ['Issued', 'Delivering', 'Received', 'Exception', 'ClosedUndelivered'],
} as const;

export function ReplacementDispatchQueue({ tab, issueHistory = false }: { tab: 'requests' | 'history'; issueHistory?: boolean }) {
  const [shipmentId, setShipmentId] = useStringParam(issueHistory ? 'replacementIssue' : 'replacementShipment');
  const { params } = useQueryParams();
  const stateKey = issueHistory ? 'replacement-issue-history' : 'replacement-dispatch-' + tab;
  const after = params.get(paramName(stateKey, 'after'));
  const before = after ? null : params.get(paramName(stateKey, 'before'));
  const size = parsePageSize(params.get(paramName(stateKey, 'size')), DEFAULT_PAGE_SIZES, 10);
  const history = tab === 'history';
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const statusOptions = statusKeys[issueHistory ? 'issued' : tab].map(value => ({ value, label: PART_STATUS[value].label }));
  const filters = useWarehouseListFilters(stateKey, warehouses, statusOptions);
  const input = {
    history, issuedOnly: issueHistory, warehouseId: filters.warehouse || null, regionId: filters.region || null,
    search: filters.search.trim().slice(0, 200) || null, status: filters.status || null,
  };
  const loadPage = async (paging: string, cursor: string | null) => {
      const sort = filters.date === 'oldest' ? 'ASC' : 'DESC';
      const data = await graphql<{ entities: { rows: {
        nodes: ReplacementDispatchRow[]; pageInfo: PageInfo; totalCount: number;
      } } }>(`query ReplacementDispatches($cursor: String, $history: Boolean!, $issuedOnly: Boolean!, $warehouseId: UUID, $regionId: UUID, $search: String, $status: String) {
        entities { rows: replacementDispatches(${paging}, history: $history, issuedOnly: $issuedOnly,
          warehouseId: $warehouseId, regionId: $regionId, search: $search, status: $status,
          order: [{ ${issueHistory ? 'issuedAt' : 'createdAt'}: ${sort} }, { id: ${sort} }]) {
          nodes { ${rowFields} }
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          totalCount
        } }
      }`, { cursor, ...input });
      return data.entities.rows;
  };
  const shipments = useQuery({
    queryKey: ['shipments', 'replacement-dispatches', stateKey, size, after, before, input, filters.date],
    refetchInterval: history ? false : 15000,
    queryFn: () => loadPage(before ? 'last: ' + size + ', before: $cursor' : 'first: ' + size + ', after: $cursor', before ?? after),
  });
  const exportRows = async () => {
    const rows = await exportCursorPages(async cursor => {
      const result = await loadPage('first: 50, after: $cursor', cursor);
      return { rows: result.nodes, pageInfo: result.pageInfo };
    });
    return rows.map(row => [row.shipmentCode, filters.warehousesById.get(row.warehouseId)?.name, row.totalQuantity,
      issueHistory ? formatInstantDateTime(row.issuedAt) : [row.driverNameSnapshot, row.plateNumberSnapshot].filter(Boolean).join(' · '),
      PART_STATUS[row.status]?.label ?? row.status]);
  };
  const { pagingProps } = useCursorPagination({
    stateKey, pageInfo: shipments.data?.pageInfo, totalCount: shipments.data?.totalCount,
    loading: shipments.isPending, error: shipments.error,
  });
  const pageSelection = shipments.data?.nodes.find(row => row.id === shipmentId);
  const detail = useQuery({
    queryKey: ['shipments', 'replacement-dispatch-detail', issueHistory, shipmentId],
    enabled: !!shipmentId && !pageSelection,
    queryFn: async () => {
      const data = await graphql<{ entities: { shipments: { nodes: ReplacementDispatchRow[] } } }>(`
        query ReplacementDispatchDetail($id: UUID!) {
          entities { shipments(first: 1, where: { id: { eq: $id }, replacementCaseId: { neq: null }${issueHistory ? ', issuedAt: { neq: null }' : ''} }) {
            nodes { ${rowFields} }
          } }
        }`, { id: shipmentId });
      return data.entities.shipments.nodes[0] ?? null;
    },
  });
  const selected = pageSelection ?? detail.data;
  return <>
    <WarehouseListFilters filters={filters} warehouses={warehouses} statusOptions={statusOptions}
      searchPlaceholder={issueHistory ? 'Mã phiếu hoặc mã đơn' : 'Mã phiếu, mã đơn, biển số hoặc tài xế'} warehouseLabel="Kho xuất" />
    <Card title={issueHistory ? 'Lịch sử xuất hàng thay thế' : history ? 'Lịch sử điều phối giao bù hoặc đổi hàng' : 'Yêu cầu điều phối giao bù hoặc đổi hàng'} actions={<div className="row-wrap">
      <Button loading={shipments.isFetching} onClick={() => void shipments.refetch()}>Tải lại</Button>
      <ListExcelButton title={issueHistory ? 'Lịch sử xuất hàng thay thế' : 'Điều phối giao bù hoặc đổi hàng'}
        headers={['Mã phiếu giao', 'Kho xuất', 'Số thùng', issueHistory ? 'Thời điểm xuất' : 'Tài xế / xe', 'Trạng thái']}
        disabled={shipments.isFetching || !shipments.data?.totalCount} rows={exportRows} />
    </div>}>
      <QueryState query={shipments}>{page => <>
          <SimpleTable rows={page.nodes} paginate={false} onRowClick={row => setShipmentId(row.id)}
            empty={issueHistory ? 'Chưa có phiếu xuất hàng thay thế.' : history ? 'Chưa có phiếu giao hàng thay thế đã kết thúc.' : 'Chưa có phiếu giao hàng thay thế chờ hoặc đang điều phối.'}
            columns={[
              { header: 'Mã phiếu giao', cell: row => <b>{row.shipmentCode}</b> },
              { header: 'Kho xuất', cell: row => filters.warehousesById.get(row.warehouseId)?.name ?? '—' },
              { header: 'Số thùng', align: 'right', cell: row => row.totalQuantity },
              issueHistory
                ? { header: 'Thời điểm xuất', cell: row => formatInstantDateTime(row.issuedAt) }
                : { header: 'Tài xế / xe', cell: row => [row.driverNameSnapshot, row.plateNumberSnapshot].filter(Boolean).join(' · ') || 'Chưa phân công' },
              { header: 'Trạng thái', cell: row => <Chip tone={PART_STATUS[row.status]?.tone ?? 'neutral'}>{PART_STATUS[row.status]?.label ?? row.status}</Chip> },
            ]} />
          <PaginationControls mode="cursor" cursorPaging={pagingProps} />
        </>}</QueryState>
      {selected && <Modal open width={issueHistory ? 480 : 1100} title={issueHistory ? 'Chi tiết xuất hàng thay thế' : 'Chi tiết giao bù hoặc đổi hàng'} subtitle={selected.shipmentCode}
            onClose={() => setShipmentId('')}>
            {issueHistory ? <dl className="table-detail-fields">
              <div><dt>Kho xuất</dt><dd>{filters.warehousesById.get(selected.warehouseId)?.name ?? '—'}</dd></div>
              <div><dt>Số thùng</dt><dd>{selected.totalQuantity}</dd></div>
              <div><dt>Thời điểm xuất</dt><dd>{formatInstantDateTime(selected.issuedAt)}</dd></div>
            </dl> : <ShipmentOperations orderId={selected.salesOrderId} shipmentId={selected.id} sort="desc" />}
          </Modal>}
    </Card>
  </>;
}
