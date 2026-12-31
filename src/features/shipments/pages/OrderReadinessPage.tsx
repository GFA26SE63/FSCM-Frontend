import { exportPages } from '@/shared/lib/exportPages';
import { getRegionOptions } from '@/features/warehouses/components/WarehouseRegionFilters';
import { hasOperation } from '@/shared/auth/permissions';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Callout, Chip, ConfirmDialog, DataTable, Modal, PageHeader, SearchSelect, SimpleTable, Tabs, TextArea } from '@/shared/ui';
import { useRestPagination } from '@/shared/pagination';
import { graphql } from '@/shared/api/graphql';
import { errorMessage } from '@/shared/api/errors';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { paramName, useEnumParam, useQueryParams } from '@/shared/router/listState';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { shipmentsApi } from '../api';
import { useOrdersReadiness } from '../hooks';
import { ExportOrderDetailModal, PART_STATUS } from '../components/ExportOrderCard';
import { TransferDispatchGoods } from '../components/TransferDispatchGoods';
import { PickingShortageQueue } from '../components/PickingShortageQueue';
import { ReplacementDispatchQueue } from '../components/ReplacementDispatchQueue';
import { type ExportOrder, type ShipmentPartStatus } from '../types';
import { useAuth } from '@/shared/auth/AuthContext';

export function OrderReadinessPage() {
  const { user } = useAuth();
  const keeper = user?.role === 'WarehouseKeeper' || !hasOperation(user, 'api:InternalTransfers.List');
  const { params } = useQueryParams();
  const [requestedTransport, setTransport] = useEnumParam('transport', ['delivery', 'transfer', 'replacement'] as const,
    'delivery', { resets: ['transportTab', 'replacementShipment'] });
  const transport = !params.has('transport') && params.has('replacementShipment') ? 'replacement'
    : keeper && requestedTransport === 'transfer' ? 'delivery' : requestedTransport;
  const [tab, setTab] = useEnumParam('transportTab', ['requests', 'history'] as const, 'requests');
  const operation = transport === 'replacement' ? 'giao bù hoặc đổi hàng' : transport === 'delivery' ? 'giao hàng' : 'luân chuyển';
  const transportTabs: { key: typeof transport; label: string }[] = [
    { key: 'delivery', label: 'Điều phối giao hàng' },
    ...(!keeper ? [{ key: 'transfer' as const, label: 'Điều phối luân chuyển' }] : []),
    { key: 'replacement', label: 'Điều phối giao bù hoặc đổi hàng' },
  ];
  return <>
    <PageHeader title="Điều phối vận tải"
      subtitle={keeper ? 'Bắt đầu giao các chuyến đã được gán xe và tài xế tại kho được phân công.' : 'Điều phối xe và tài xế cho đơn giao hàng và các lệnh luân chuyển giữa kho.'} />
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
      <Tabs items={transportTabs} value={transport} onChange={setTransport} />
      <Tabs variant="pills" items={[
        { key: 'requests', label: `Yêu cầu điều phối ${operation}` },
        { key: 'history', label: `Lịch sử điều phối ${operation}` },
      ]} value={tab} onChange={setTab} />
    </div>
    {tab === 'requests' && transport === 'delivery' && hasOperation(user, 'api:WarehouseDocuments.ListPickingShortages') &&
      <PickingShortageQueue canAcknowledge={hasOperation(user, 'api:WarehouseDocuments.AcknowledgePickingShortage')}
        canProposeLot={hasOperation(user, 'api:WarehouseDocuments.ProposePickingLot')}
        canApproveCompanyDifference={user?.role === 'Admin'}
        canSplit={hasOperation(user, 'api:WarehouseDocuments.SplitPickingBackorder')}
        canProposeStop={hasOperation(user, 'api:WarehouseDocuments.ProposeBackorderStop')} />}
    {transport === 'delivery' && <DeliveryDispatchPanel key={tab} tab={tab} />}
    {transport === 'transfer' && <TransferDispatchPanel key={tab} tab={tab} />}
    {transport === 'replacement' && <ReplacementDispatchQueue key={tab} tab={tab} />}
  </>;
}

interface DispatchPickingRead {
  id: string;
  warehouseId: string;
  items: { sku: string; productName: string; requestedQuantity: number }[];
}

interface DeliveryDispatchRow {
  shipmentId: string;
  shipmentCode: string;
  orderId: string;
  orderCode: string;
  orderCreatedAt: string;
  warehouseName: string;
  status: ShipmentPartStatus;
  assignedAt: string | null;
}

interface DispatchPage<T> {
  rows: T[];
  totalCount: number;
  page: number;
}

function DeliveryDispatchDetail({ row, onClose }: { row: DeliveryDispatchRow; onClose: () => void }) {
  const order: ExportOrder = { id: row.orderId, orderCode: row.orderCode, createdAt: row.orderCreatedAt };
  const readiness = useOrdersReadiness([order.id]);
  const picking = useQuery({
    queryKey: ['shipments', 'delivery-picking-orders', order.id],
    queryFn: async () => {
      const data = await graphql<{ entities: { deliveryDispatchPickingReads: DispatchPickingRead[] } }>(`
        query DeliveryPickingOrderDetails($orderId: UUID!) {
          entities { deliveryDispatchPickingReads(orderId: $orderId) { id warehouseId items { sku productName requestedQuantity } } }
        }`, { orderId: order.id });
      return data.entities.deliveryDispatchPickingReads;
    },
  });
  return <ExportOrderDetailModal order={order} shipmentId={row.shipmentId} pickingReads={picking.data}
    readiness={readiness.data[0]} loading={readiness.loading} failed={!!readiness.error} sort="asc"
    retry={() => { void readiness.refetch(); }} open onClose={onClose} />;
}

const deliveryStatusOptions = [
  { value: 'READY', label: 'Sẵn sàng xuất' },
  { value: 'DELIVERING', label: 'Đang giao hàng' },
];
const deliveryHistoryStatusOptions = [
  { value: 'RECEIVED', label: 'Đã nhận' },
  { value: 'EXCEPTION', label: 'Ngoại lệ' },
  { value: 'CLOSED_UNDELIVERED', label: 'Đã chốt ngừng giao' },
];

function useDispatchTable(tableKey: string) {
  const { params } = useQueryParams();
  const pagination = useRestPagination({ stateKey: tableKey });
  const [sort, setSort] = useEnumParam(paramName(tableKey, 'sort'), ['newest', 'oldest'] as const, 'newest', {
    resets: [paramName(tableKey, 'page')],
  });
  const filter = (key: string, values: readonly string[]) => {
    const value = params.get(paramName(tableKey, key));
    return value && values.includes(value) ? value : undefined;
  };
  const sortSlot = <label className="lbl">Sắp xếp
    <SearchSelect searchable={false} ariaLabel="Sắp xếp điều phối" value={sort}
      onChange={value => setSort(value === 'oldest' ? 'oldest' : 'newest')}
      options={[{ value: 'newest', label: 'Mới nhất' }, { value: 'oldest', label: 'Cũ nhất' }]} />
  </label>;
  return { pagination, oldest: sort === 'oldest', filter, sortSlot, clearSort: () => setSort('newest') };
}

function DeliveryDispatchPanel({ tab }: { tab: 'requests' | 'history' }) {
  const tableKey = 'delivery-dispatch-' + tab;
  const { pagination, oldest, filter, sortSlot, clearSort } = useDispatchTable(tableKey);
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const warehouseOptions = warehouses.map(warehouse => ({ value: warehouse.id, label: warehouse.name }));
  const regionOptions = getRegionOptions(warehouses);
  const [selected, setSelected] = useState<DeliveryDispatchRow | null>(null);
  const statusOptions = tab === 'history' ? deliveryHistoryStatusOptions : deliveryStatusOptions;
  const deliveryFilters = {
    history: tab === 'history', page: pagination.page, size: pagination.pageSize, oldest,
    search: pagination.search.trim().slice(0, 200) || undefined,
    status: filter('status', statusOptions.map(option => option.value)),
    warehouseId: filter('wh', warehouseOptions.map(option => option.value)),
    regionId: filter('region', regionOptions.map(option => option.value)),
  };
  const loadPage = async (input: typeof deliveryFilters) => {
    const data = await graphql<{ entities: { deliveryDispatchPage: DispatchPage<DeliveryDispatchRow> } }>(`
      query DeliveryDispatchPage($input: DeliveryDispatchPageInput!) {
        entities { deliveryDispatchPage(input: $input) {
          totalCount page rows { shipmentId shipmentCode orderId orderCode orderCreatedAt warehouseName status assignedAt }
        } }
      }`, { input });
    return data.entities.deliveryDispatchPage;
  };
  const dispatch = useQuery({
    queryKey: ['shipments', 'delivery-dispatch-page', deliveryFilters],
    refetchInterval: tab === 'requests' ? 15000 : false,
    queryFn: () => loadPage(deliveryFilters),
  });
  return <>
    <DataTable title={tab === 'history' ? 'Lịch sử điều phối giao hàng' : 'Yêu cầu điều phối giao hàng'}
      rows={dispatch.data?.rows} rowKey={row => row.shipmentId} stateKey={tableKey}
      loading={dispatch.isPending} error={dispatch.error} loadExportRows={() => exportPages(async (page, size) => {
        const result = await loadPage({ ...deliveryFilters, page, size });
        return { ...result, items: result.rows };
      })} serverFilters
      server={{ ...pagination.pagingProps, total: dispatch.data?.totalCount ?? 0, page: dispatch.data?.page ?? pagination.page }}
      searchPlaceholder="Mã đơn, kho hoặc phiếu giao hàng" sortSlot={sortSlot} onClear={clearSort}
      filterClassName="delivery-filter-card"
      reloadAction={<Button loading={dispatch.isFetching} onClick={() => void dispatch.refetch()}>Tải lại</Button>}
      onRowClick={setSelected}
      filters={[
        { label: 'Trạng thái điều phối', param: 'status', value: () => '', options: statusOptions },
        { label: 'Vùng', param: 'region', searchable: true, value: () => '', options: regionOptions },
        { label: 'Kho', param: 'wh', searchable: true, value: () => '', options: warehouseOptions },
      ]}
      emptyText={tab === 'history' ? 'Chưa có shipment điều phối giao hàng trong lịch sử.' : 'Không có shipment phù hợp với bộ lọc.'}
      columns={[
        { key: 'shipment', header: 'Mã shipment', text: row => row.shipmentCode, render: row => <b>{row.shipmentCode}</b> },
        { key: 'order', header: 'Mã đơn hàng', text: row => row.orderCode },
        { key: 'warehouse', header: 'Tên kho', text: row => row.warehouseName },
        { key: 'status', header: 'Trạng thái điều phối', text: row => PART_STATUS[row.status]?.label ?? row.status, render: row => <Chip tone={PART_STATUS[row.status]?.tone ?? 'neutral'}>{PART_STATUS[row.status]?.label ?? row.status}</Chip> },
        { key: 'time', header: 'Thời gian', text: row => row.assignedAt ? formatInstantDateTime(row.assignedAt) : 'Chưa điều phối', render: row => row.assignedAt ? formatInstantDateTime(row.assignedAt) : <span className="muted">Chưa điều phối</span> },
      ]} />
    {selected && <DeliveryDispatchDetail key={selected.shipmentId} row={selected} onClose={() => setSelected(null)} />}
  </>;
}

interface TransferDispatchRow {
  id: string;
  sourceIssueDocumentId: string | null;
  transferCode: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  status: string;
  version: number;
  requestedAt: string;
  assignedAt: string | null;
  receivedAt: string | null;
  driverNameSnapshot: string | null;
  plateNumberSnapshot: string | null;
}

const transferStatusLabels: Record<string, string> = {
  Requested: 'Chờ duyệt',
  Approved: 'Chờ điều phối',
  Assigned: 'Đã phân công',
  InTransit: 'Đang luân chuyển',
  DeliveryFailed: 'Giao thất bại',
  Received: 'Đã nhận',
  Rejected: 'Từ chối',
};
const transferRequestStatusOptions = ['Requested', 'Approved', 'Assigned', 'InTransit', 'DeliveryFailed']
  .map(value => ({ value, label: transferStatusLabels[value] }));
const transferHistoryStatusOptions = ['Received', 'Rejected']
  .map(value => ({ value, label: transferStatusLabels[value] }));
const transferFilters: Record<string, string> = {
  Requested: 'REQUESTED', Approved: 'APPROVED', Assigned: 'ASSIGNED', InTransit: 'IN_TRANSIT', DeliveryFailed: 'DELIVERY_FAILED',
  Received: 'RECEIVED', Rejected: 'REJECTED',
};

function transferDispatchStatus(row: TransferDispatchRow) {
  return row.status === 'Approved' && row.assignedAt ? 'Assigned' : row.status;
}

function transferStatusLabel(row: TransferDispatchRow) {
  const status = transferDispatchStatus(row);
  return transferStatusLabels[status] ?? status;
}

interface TransferEvent {
  action: 'Assigned' | 'Reassigned' | 'DeliveryFailed';
  note: string | null;
  occurredAt: string;
}

async function readTransferAttempts(transferId: string) {
  const events: TransferEvent[] = [];
  let after: string | null = null;
  do {
    const result: { entities: { warehouseTransferEvents: {
      nodes: TransferEvent[]; pageInfo: { hasNextPage: boolean; endCursor: string | null };
    } } } = await graphql(`
      query TransferAttempts($transferId: UUID!, $after: String) {
        entities {
          warehouseTransferEvents(first: 50, after: $after,
            where: { warehouseTransferId: { eq: $transferId }, action: { in: ["Assigned", "Reassigned", "DeliveryFailed"] } },
            order: [{ occurredAt: DESC }, { id: DESC }]) {
            nodes { action note occurredAt }
            pageInfo { hasNextPage endCursor }
          }
        }
      }`, { transferId, after });
    const page = result.entities.warehouseTransferEvents;
    events.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return events;
}

function TransferDispatchPanel({ tab }: { tab: 'requests' | 'history' }) {
  const { user } = useAuth();
  const mayAssign = hasOperation(user, 'api:TransportDispatches.AssignTransfer');
  const mayFail = hasOperation(user, 'api:TransportDispatches.FailTransfer');
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [failureOpen, setFailureOpen] = useState(false);
  const [failureReason, setFailureReason] = useState('');
  const [pendingAssignment, setPendingAssignment] = useState<{
    input: Parameters<typeof shipmentsApi.assignTransfer>[0];
    transferCode: string; driverName: string; plateNumber: string;
  } | null>(null);
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const tableKey = 'transfer-dispatch-' + tab;
  const { pagination, oldest, filter, sortSlot, clearSort } = useDispatchTable(tableKey);
  const warehouseById = new Map(warehouses.map(warehouse => [warehouse.id, warehouse]));
  const warehouseOptions = warehouses.map(warehouse => ({ value: warehouse.id, label: warehouse.name }));
  const regionOptions = getRegionOptions(warehouses);
  const assign = useMutation({ mutationFn: shipmentsApi.assignTransfer, onSuccess: async () => {
    await client.invalidateQueries({ queryKey: ['transport-dispatch'] });
    await client.invalidateQueries({ queryKey: ['warehouse-documents'] });
    setSelectedId(null);
    setPendingAssignment(null);
  } });
  const fail = useMutation({ mutationFn: shipmentsApi.failTransfer, onSuccess: async () => {
    setFailureOpen(false);
    await client.invalidateQueries({ queryKey: ['transport-dispatch'] });
    await client.invalidateQueries({ queryKey: ['warehouse-documents'] });
  } });
  const warehouseIds = warehouseOptions.map(option => option.value);
  const regionIds = regionOptions.map(option => option.value);
  const statusOptions = tab === 'history' ? transferHistoryStatusOptions : transferRequestStatusOptions;
  const input = {
    history: tab === 'history', page: pagination.page, size: pagination.pageSize, oldest,
    search: pagination.search.trim().slice(0, 200) || undefined,
    status: transferFilters[filter('status', statusOptions.map(option => option.value)) ?? ''],
    sourceWarehouseId: filter('sourceWh', warehouseIds), destinationWarehouseId: filter('destinationWh', warehouseIds),
    sourceRegionId: filter('sourceRegion', regionIds), destinationRegionId: filter('destinationRegion', regionIds),
  };
  const loadPage = async (pageInput: typeof input) => {
    const data = await graphql<{ entities: { transferDispatchPage: DispatchPage<TransferDispatchRow> } }>(`
      query TransferDispatchPage($input: TransferDispatchPageInput!) {
        entities { transferDispatchPage(input: $input) {
          totalCount page rows { id sourceIssueDocumentId transferCode sourceWarehouseId destinationWarehouseId status version requestedAt
            assignedAt receivedAt driverNameSnapshot plateNumberSnapshot }
        } }
      }`, { input: pageInput });
    return data.entities.transferDispatchPage;
  };
  const transfers = useQuery({
    queryKey: ['transport-dispatch', 'transfers', input],
    queryFn: () => loadPage(input),
  });
  const loadExportRows = () => exportPages(async (page, size) => {
    const result = await loadPage({ ...input, page, size });
    return { ...result, items: result.rows };
  });
  const selected = transfers.data?.rows.find(row => row.id === selectedId);
  const retrying = selected?.status === 'DeliveryFailed';
  const loadTransport = mayAssign && (selected?.status === 'Approved' || retrying);
  const canRecordFailure = mayFail && selected?.status === 'InTransit' && !!selected.sourceIssueDocumentId;
  const attempts = useQuery({
    queryKey: ['transport-dispatch', 'attempts', selected?.id],
    queryFn: () => readTransferAttempts(selected!.id),
    enabled: !!selected?.sourceIssueDocumentId,
  });
  const drivers = useQuery({ queryKey: ['transport-dispatch', 'drivers'], queryFn: shipmentsApi.drivers, enabled: loadTransport, staleTime: 60000 });
  const vehicles = useQuery({ queryKey: ['transport-dispatch', 'vehicles'], queryFn: shipmentsApi.vehicles, enabled: loadTransport, staleTime: 60000 });
  const warehouseName = (id: string) => warehouseById.get(id)?.name ?? 'Chưa rõ kho';
  const close = () => { if (!assign.isPending) setSelectedId(null); };
  return <>
    <DataTable title={tab === 'history' ? 'Lịch sử điều phối luân chuyển' : 'Yêu cầu điều phối luân chuyển'}
      reloadAction={<Button loading={transfers.isFetching} onClick={() => void transfers.refetch()}>Tải lại</Button>}
      rows={transfers.data?.rows} rowKey={row => row.id} stateKey={tableKey}
      loading={transfers.isPending} error={transfers.error} loadExportRows={loadExportRows} serverFilters
      server={{ ...pagination.pagingProps, total: transfers.data?.totalCount ?? 0, page: transfers.data?.page ?? pagination.page }}
      searchPlaceholder="Tìm mã điều phối, kho hoặc tài xế"
      filters={[
        { label: 'Trạng thái', param: 'status', value: transferDispatchStatus, options: statusOptions },
        { label: 'Vùng gửi', param: 'sourceRegion', searchable: true, value: row => warehouseById.get(row.sourceWarehouseId)?.regionId ?? '', options: regionOptions },
        { label: 'Vùng nhận', param: 'destinationRegion', searchable: true, value: row => warehouseById.get(row.destinationWarehouseId)?.regionId ?? '', options: regionOptions },
        { label: 'Kho gửi', param: 'sourceWh', searchable: true, value: row => row.sourceWarehouseId, options: warehouseOptions },
        { label: 'Kho nhận', param: 'destinationWh', searchable: true, value: row => row.destinationWarehouseId, options: warehouseOptions },
      ]}
      sortSlot={sortSlot} onClear={clearSort}
      onRowClick={row => { setSelectedId(row.id); setDriverId(''); setVehicleId(''); assign.reset(); }}
      emptyText={tab === 'history' ? 'Chưa có điều phối luân chuyển trong lịch sử.' : 'Không có yêu cầu điều phối luân chuyển.'}
      columns={[
        { key: 'code', header: 'Mã lệnh', text: row => row.transferCode, render: row => <b>{row.transferCode}</b> },
        { key: 'route', header: 'Kho gửi → kho nhận', text: row => `${warehouseName(row.sourceWarehouseId)} → ${warehouseName(row.destinationWarehouseId)}` },
        { key: 'requested', header: 'Thời điểm yêu cầu', text: row => formatInstantDateTime(row.requestedAt) },
        { key: 'assignment', header: 'Tài xế / phương tiện', text: row => [row.driverNameSnapshot, row.plateNumberSnapshot].filter(Boolean).join(' · ') || 'Chưa phân công' },
        { key: 'status', header: 'Trạng thái điều phối', text: transferStatusLabel, render: row => <Chip tone={row.status === 'Rejected' || row.status === 'DeliveryFailed' ? 'danger' : row.status === 'Received' ? 'success' : row.status === 'InTransit' ? 'info' : 'warn'}>{transferStatusLabel(row)}</Chip> },
        { key: 'time', header: tab === 'history' ? 'Hoàn tất lúc' : 'Điều phối lúc', text: row => formatInstantDateTime(tab === 'history' ? row.receivedAt : row.assignedAt) },
      ]} />
    {selected && <Modal open width={1100} title="Chi tiết điều phối luân chuyển" subtitle={selected.transferCode} onClose={close}
      footer={<><Button onClick={close} disabled={assign.isPending} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>
      {canRecordFailure && <Button variant="danger" onClick={() => { fail.reset(); setFailureReason(''); setFailureOpen(true); }}>Ghi nhận giao thất bại</Button>}
      {loadTransport && <Button variant="primary" loading={assign.isPending} disabled={!driverId || !vehicleId || drivers.isLoading || vehicles.isLoading || drivers.isError || vehicles.isError} onClick={() => setPendingAssignment({
        input: { transferId: selected.id, expectedVersion: selected.version, driverId, vehicleId },
        transferCode: selected.transferCode,
        driverName: drivers.data?.find(driver => driver.id === driverId)?.fullName ?? '',
        plateNumber: vehicles.data?.find(vehicle => vehicle.id === vehicleId)?.plateNumber ?? '',
      })}>{retrying ? 'Gán xe và tài xế để giao lại' : 'Gán xe và tài xế'}</Button>}</>}>
      <div className="stack">
        <p><b>Tuyến:</b> {warehouseName(selected.sourceWarehouseId)} → {warehouseName(selected.destinationWarehouseId)}</p>
        <p><b>Trạng thái:</b> {transferStatusLabel(selected)}</p>
        <p><b>Thời điểm yêu cầu:</b> {formatInstantDateTime(selected.requestedAt)}</p>
        <TransferDispatchGoods key={selected.id} transferId={selected.id} issueDocumentId={selected.sourceIssueDocumentId} />
        {loadTransport ? <>
          {(drivers.isError || vehicles.isError) && <Callout tone="danger">Không tải được danh sách xe hoặc tài xế. Vui lòng thử lại.</Callout>}
          {assign.isError && <Callout tone="danger">{errorMessage(assign.error)}</Callout>}
          <label className="lbl">Tài xế
            <SearchSelect ariaLabel="Tài xế" retainSelection placeholder={drivers.isLoading ? 'Đang tải tài xế…' : 'Tìm tên hoặc mã tài xế…'}
              value={driverId} onChange={setDriverId} disabled={drivers.isLoading || assign.isPending}
              options={[{ value: '', label: 'Chọn tài xế' }, ...(drivers.data ?? []).filter(item => item.isActive && item.warehouseId === selected.sourceWarehouseId)
                .map(item => ({ value: item.id, label: item.fullName + ' · ' + item.code }))]} />
          </label>
          <label className="lbl">Xe
            <SearchSelect ariaLabel="Xe" retainSelection placeholder={vehicles.isLoading ? 'Đang tải xe…' : 'Tìm biển số hoặc loại xe…'}
              value={vehicleId} onChange={setVehicleId} disabled={vehicles.isLoading || assign.isPending}
              options={[{ value: '', label: 'Chọn xe' }, ...(vehicles.data ?? []).filter(item => item.isActive && item.warehouseId === selected.sourceWarehouseId)
                .map(item => ({ value: item.id, label: item.plateNumber + ' · ' + item.vehicleType }))]} />
          </label>
        </> : <p><b>Tài xế / xe:</b> {[selected.driverNameSnapshot, selected.plateNumberSnapshot].filter(Boolean).join(' · ') || 'Chưa phân công'}</p>}
        {selected.sourceIssueDocumentId && <section>
          <h3>Lịch sử giao hàng</h3>
          {attempts.isPending ? <p role="status">Đang tải lịch sử…</p> : attempts.isError ?
            <Callout tone="danger">{errorMessage(attempts.error)}</Callout> :
            <SimpleTable rows={attempts.data ?? []} empty="Chưa có lượt giao." compact columns={[
              { header: 'Thời điểm', cell: event => formatInstantDateTime(event.occurredAt) },
              { header: 'Thao tác', cell: event => ({ Assigned: 'Bắt đầu luân chuyển', Reassigned: 'Giao lại', DeliveryFailed: 'Giao thất bại' })[event.action] ?? event.action },
              { header: 'Chi tiết', cell: event => event.note || '—' },
            ]} />}
        </section>}
      </div>
    </Modal>}
    {failureOpen && selected && <Modal open width={480} title="Ghi nhận giao thất bại" subtitle={selected.transferCode}
      onClose={() => { if (!fail.isPending) setFailureOpen(false); }}
      footer={<>
        <Button disabled={fail.isPending} onClick={() => setFailureOpen(false)}>Hủy</Button>
        <Button variant="danger" disabled={!failureReason.trim()} loading={fail.isPending} onClick={() => fail.mutate({
          transferId: selected.id, expectedVersion: selected.version, reason: failureReason.trim(),
        })}>Xác nhận giao thất bại</Button>
      </>}>
      <label className="lbl">Lý do giao thất bại
        <TextArea value={failureReason} onChange={event => setFailureReason(event.target.value)} maxLength={250} rows={3} />
      </label>
      {fail.isError && <Callout tone="danger">{errorMessage(fail.error)}</Callout>}
    </Modal>}
    {pendingAssignment && <ConfirmDialog open title={retrying ? 'Xác nhận giao lại' : 'Xác nhận gán xe và tài xế'} confirmLabel="Xác nhận gán"
      onClose={() => { if (!assign.isPending) setPendingAssignment(null); }}
      onConfirm={async () => { try { await assign.mutateAsync(pendingAssignment.input); } catch { /* Displayed in the confirmation dialog. */ } }}
      message={<div className="stack">
        <p>Vui lòng kiểm tra thông tin điều phối trước khi xác nhận.</p>
        <dl className="table-detail-fields">
          <div><dt>Lệnh luân chuyển</dt><dd>{pendingAssignment.transferCode}</dd></div>
          <div><dt>Tài xế</dt><dd>{pendingAssignment.driverName}</dd></div>
          <div><dt>Xe</dt><dd>{pendingAssignment.plateNumber}</dd></div>
        </dl>
        {assign.isError && <Callout tone="danger">{errorMessage(assign.error)}</Callout>}
      </div>} />}
  </>;
}
