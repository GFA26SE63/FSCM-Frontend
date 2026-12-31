import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { exportPages } from '@/shared/lib/exportPages';
import { Download, RotateCcw } from 'lucide-react';
import { WarehouseRegionFilters, type WarehouseFilterOption } from '@/features/warehouses/components/WarehouseRegionFilters';
import { loadBatchInventory, loadQrInventory, type QrStock } from '@/features/inventory/inventoryGraphql';
import { useRegions, useWarehouses } from '@/features/warehouses/hooks';
import { hasOperation, hasScreen } from '@/shared/auth/permissions';
import { FactoryCartonReceiving } from "./FactoryCartonReceiving";
import { CartonCamera } from './CartonCamera';
import { TransferReceipt, type TransferReceiptCarton, type TransferSupplement } from './TransferReceipt';
import { FactoryPending, type FactoryInboundDispatch } from './FactoryPending';
import { FactoryReceiptHistory } from './FactoryReceiptHistory';
import { FactorySupplementAction } from './FactorySupplementPanel';
import { DocumentQuarantinePanel } from './DocumentQuarantinePanel';
import { groupHistoryRows, type FactoryReceiptGroup } from './receiptHistoryModel';
import { factoryReceiptCounts, plannedCartons, receiptCartonColumns, transferReceiptCounts } from './receiptCartons';
import './warehouse-work.css';
import { useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { http } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { graphql } from '@/shared/api/graphql';
import { AdvancedFilterCard, Button, Card, ConfirmDialog, Fields, FormField, TextArea, Input, Modal, PageHeader, Pagination, QueryState, SearchSelect, SimpleTable } from '@/shared/ui';
import { downloadExcel } from '@/shared/lib/excel';
import { receiptApi } from '@/features/receipts/api';
import { fetchPickingListPage, PAGE_SIZES, type PageSize } from '@/features/runpicking/pickingGraphql';
import type { BatchInventoryItem } from '@/features/batches/types';
import { Link, Redirect, useHistory, useLocation, useParams } from 'react-router-dom';
import { CartonDetailsDialog, isExcludedTraceCode, TraceLookup } from '@/features/factory-traceability';
import { ProductionRecallsPanel } from './ProductionRecallsPanel';
import { formatDate, formatInstantDateTime } from '@/shared/lib/dates';
import { belongsToWorkflow, warehouseDocumentPath, warehouseScreens, type WarehouseWorkflow } from './workflow';
import { rememberLocation, useStringParam } from '@/shared/router/listState';
import { WarehouseOutboundTabs } from './WarehouseOutboundTabs';
import { TransferRequestBatches, TransferRequestRoute } from './TransferRequestFields';
import { WarehouseInboundTabs } from './WarehouseInboundTabs';
import { WarehouseTraceTabs } from './WarehouseTraceTabs';
import { RedeliveryIssuesPanel, ReplacementIssuesPanel, WarehouseReturnsPanel } from './WarehouseReturnsPanel';
import { PickingShortagesPanel, type PickingShortage } from './PickingShortagesPanel';
import { ReplacementDispatchQueue } from '@/features/shipments/components/ReplacementDispatchQueue';

interface Document { id: string; code: string; kind: 'Request' | 'Picking' | 'Issue' | 'Receipt'; reason: 'Transfer' | 'Order' | 'Factory'; warehouseId: string; destinationWarehouseId: string | null; sourceDocumentId: string | null; status: string; version: number; note: string | null; createdAt: string }
interface Line { id: string; pickingListId?: string | null; sku: string; productName: string; batchCode: string | null; sourceLotCode: string | null; orderCode: string | null; quantity: number; expirationDate: string }
type Carton = TransferReceiptCarton;
interface Work { document: Document; originalFactoryReceiptId?: string | null; lines: Line[]; cartons: Carton[]; transportStatus?: string | null; pallets?: { palletCode: string; cartonCode: string; unitsPerCarton: number }[]; pickingShortages?: PickingShortage[] | null; transferSupplements?: TransferSupplement[] | null }
interface TransferTransport { sourceIssueDocumentId: string; driverNameSnapshot: string | null; plateNumberSnapshot: string | null; dispatchedAt: string | null }
const kinds = { Request: 'Yêu cầu kho', Picking: 'Phiếu soạn hàng', Issue: 'Phiếu xuất kho', Receipt: 'Phiếu nhập kho' };
const reasons = { Transfer: 'Luân chuyển kho', Order: 'Xuất cho đơn hàng', Factory: 'Nhận từ nhà máy' };
const statuses: Record<string, string> = { Open: 'Chờ thực hiện', Prepared: 'Đã soạn đủ · chờ xuất', Posted: 'Đã ghi sổ', Fulfilled: 'Đã thực hiện', Cancelled: 'Đã hủy' };
const inboundStatuses: Record<string, string> = { Open: 'Chờ thực hiện', Posted: 'Đã ghi sổ', Cancelled: 'Đã hủy' };
const receiptsStatuses: Record<string, string> = { Posted: 'Đã ghi sổ', Cancelled: 'Đã hủy' };
const issuesStatuses: Record<string, string> = { Posted: 'Đã ghi sổ', Cancelled: 'Đã hủy' };
const issueHistoryStatuses = Object.keys(issuesStatuses);
const outboundStatuses: Record<string, string> = { Open: 'Chờ thực hiện', Prepared: 'Đã soạn đủ · chờ xuất', Posted: 'Đã ghi sổ', Fulfilled: 'Đã thực hiện', Cancelled: 'Đã hủy' };

/** Outbound work-queue step shown in the "Trạng thái" column, keyed by document kind. */
export const outboundSteps: Record<string, string> = { Request: 'Chờ soạn hàng', Picking: 'Đang soạn hàng', Issue: 'Đã soạn xong - Chờ xuất' };

function getWorkflowStatuses(workflow: WarehouseWorkflow): Record<string, string> {
  if (workflow === 'receipts') return receiptsStatuses;
  if (workflow === 'issues') return issuesStatuses;
  if (workflow === 'inbound') return inboundStatuses;
  if (workflow === 'outbound') return outboundStatuses;
  return statuses;
}
export function documentTypeLabel(kind: string, reason: string): string {
  if (kind === 'Request' && reason === 'Transfer') return 'Lệnh điều chuyển kho';
  if (kind === 'Issue' && reason === 'Transfer') return 'Phiếu xuất luân chuyển (Kho gửi)';
  if (kind === 'Receipt' && reason === 'Transfer') return 'Phiếu nhập luân chuyển (Kho nhận)';
  if (kind === 'Request' && reason === 'Order') return 'Lệnh xuất bán hàng';
  if (kind === 'Issue' && reason === 'Order') return 'Phiếu xuất bán hàng (Kho)';
  if (kind === 'Receipt' && reason === 'Factory') return 'Phiếu nhập từ nhà máy';
  if (kind === 'Request') return 'Lệnh xuất / điều chuyển';
  if (kind === 'Issue') return 'Phiếu xuất kho';
  if (kind === 'Receipt') return 'Phiếu nhập kho';
  if (kind === 'Picking') return 'Phiếu soạn hàng';
  return kinds[kind as keyof typeof kinds] ?? kind;
}
const base = '/warehouse-documents';

export function WarehouseWorkPage() {
  const location = useLocation();
  return <Redirect to={{ pathname: warehouseScreens.inbound.path, search: location.search }} />;
}

export function WarehouseInboundPage() { const location = useLocation(); return location.pathname.endsWith('/new') ? <Redirect to="/warehouse-inbound" /> : <WarehouseOperationsPage key="inbound" workflow="inbound" />; }
export function WarehouseFactoryRequestsPage() { return <WarehouseOperationsPage key="factory-requests" workflow="inbound" factoryRequests />; }
export function WarehouseReceiptsPage() { const location = useLocation(); return location.pathname.endsWith('/new') ? <Redirect to="/warehouse-receipts" /> : <WarehouseOperationsPage key="receipts" workflow="receipts" />; }
export function WarehouseInboundCreatePage() { return <Redirect to="/warehouse-inbound" />; }
export function WarehouseOutboundPage() { return <WarehouseOperationsPage key="outbound" workflow="outbound" />; }
export function WarehouseIssuesPage() { const location = useLocation(); return location.pathname.endsWith('/new') ? <Redirect to="/warehouse-issues" /> : <WarehouseOperationsPage key="issues" workflow="issues" />; }
export function WarehouseTransferPage() { return <WarehouseOperationsPage key="transfer" workflow="transfer" />; }
export function WarehouseTracePage() { return <WarehouseOperationsPage key="trace" workflow="trace" />; }


const qrStatusLabels: Record<string, string> = {
  Available: 'Sẵn sàng',
  Picked: 'Đã soạn',
  InTransit: 'Đang vận chuyển',
  Quarantined: 'Cách ly',
  Delivered: 'Đã giao',
  Invalidated: 'Đã hủy',
  Split: 'Đã tách',
};

function WarehouseTraceCenter({ warehouses }: { warehouses: WarehouseFilterOption[] }) {
  const [filters, setFilters] = useState({ warehouseId: '', regionId: '', status: '', syncStatus: '', search: '', page: 1, pageSize: 10 });
  const [search, setSearch] = useState('');
  const [invalidSearch, setInvalidSearch] = useState(false);
  const [selectedRow, setSelectedRow] = useState<QrStock | null>(null);
  const { user } = useAuth();
  const traceWarehouses = warehouses
    .filter(w => user?.role !== 'WarehouseKeeper' || user.scope?.warehouseIds.includes(w.id));
  const inventory = useQuery({
    queryKey: ['qr-inventory', filters],
    queryFn: () => loadQrInventory(filters),
    refetchInterval: 15000,
  });
  const changeFilter = (name: 'warehouseId' | 'regionId' | 'status' | 'syncStatus', value: string) =>
    setFilters(current => ({ ...current, [name]: value, page: 1 }));

  return <div className="warehouse-trace-center stack">
    <AdvancedFilterCard as="form" onSubmit={e => {
      e.preventDefault();
      const excluded = isExcludedTraceCode(search);
      setInvalidSearch(excluded);
      if (!excluded) setFilters(current => ({ ...current, search: search.trim(), page: 1 }));
    }}>
      <label className="lbl warehouse-trace-search">Tìm CID / BID / SKU <Input value={search}
        onChange={e => { setSearch(e.target.value); setInvalidSearch(false); }} placeholder="Quét hoặc nhập mã để tra cứu" /></label>
      <WarehouseRegionFilters warehouses={traceWarehouses}
        warehouseId={filters.warehouseId} regionId={filters.regionId}
        onWarehouseChange={id => changeFilter('warehouseId', id)} onRegionChange={id => changeFilter('regionId', id)} />
      <label className="lbl">Trạng thái QR <SearchSelect searchable={false} value={filters.status} onChange={value => changeFilter('status', value)} options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(qrStatusLabels).map(([value, label]) => ({ value, label }))]} /></label>
      <label className="lbl">Xác nhận về nhà máy <SearchSelect searchable={false} value={filters.syncStatus} onChange={value => changeFilter('syncStatus', value)} options={[{ value: '', label: 'Tất cả' }, { value: 'Pending', label: 'Chờ gửi / đang thử lại' }, { value: 'Attention', label: 'Cần kiểm tra sau nhiều lần lỗi' }, { value: 'Synced', label: 'Đã xác nhận' }, { value: 'Legacy', label: 'Dữ liệu cũ chưa có xác nhận' }]} /></label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <button className="btn btn-primary" type="submit">Tìm kiếm</button>
        <Button type="button" onClick={() => { setSearch(''); setInvalidSearch(false); setFilters(current => ({ ...current, search: '', warehouseId: '', regionId: '', status: '', syncStatus: '', page: 1 })); }}><RotateCcw size={16} aria-hidden />Xóa lọc</Button>
      </div>
    </AdvancedFilterCard>
    {invalidSearch && <p role="alert" className="danger">Vui lòng nhập mã lô (BID), mã thùng (CID) hoặc SKU.</p>}
    <Card title="Danh sách thùng carton trong kho" actions={<div className="row-wrap">
      <Button loading={inventory.isFetching} onClick={() => void inventory.refetch()}>Tải lại</Button>
      <ListExcelButton title="Danh sách thùng carton trong kho" disabled={inventory.isFetching || !inventory.data?.totalCount}
        headers={['Mã thùng', 'Ngày nhận', 'SKU', 'Sản phẩm', 'Hạn sử dụng', 'Kho', 'Trạng thái QR']}
        rows={async () => (await exportPages((page, pageSize) => loadQrInventory({ ...filters, page, pageSize })))
          .map(r => [r.cartonCode, formatInstantDateTime(r.receivedAt), r.sku, r.productName, formatDate(r.expirationDate), r.warehouseName, qrStatusLabels[r.status] ?? r.status])} />
    </div>}>

      <QueryState query={inventory}>{data => <>
        <SimpleTable paginate={false} rows={data.items} onRowClick={row => setSelectedRow(row)} columns={[
          { header: 'Thùng carton (CID)', width: '220px', cell: r => <div><b className="warehouse-pallet-code">{r.cartonCode}</b><div className="muted">{r.receivedAt ? `Nhận ${formatInstantDateTime(r.receivedAt)}` : 'Chưa có thời điểm nhận'}</div></div> },
          { header: 'SKU & Sản phẩm', width: '220px', cell: r => <>{r.sku} · {r.productName}<div className="muted">{r.unitsPerCarton} sản phẩm/thùng</div></> },
          { header: 'Hạn sử dụng', cell: r => formatDate(r.expirationDate) },
          { header: 'Kho hiện tại', cell: r => <>{r.warehouseCode} · {r.warehouseName}</> },
          { header: 'Trạng thái QR', width: '130px', cell: r => <span className="chip">{qrStatusLabels[r.status] ?? r.status}</span> },
        ]} empty="Chưa có thùng carton nào khớp với bộ lọc." />

        <Pagination currentPage={data.page} totalPages={Math.max(1, Math.ceil(data.totalCount / data.pageSize))}
          totalCount={data.totalCount} pageSize={data.pageSize} itemCount={data.items.length} loading={inventory.isFetching}
          hasPrev={data.page > 1} hasNext={data.page * data.pageSize < data.totalCount}
          onPage={page => setFilters(current => ({ ...current, page }))}
          onPrev={() => setFilters(current => ({ ...current, page: data.page - 1 }))}
          onNext={() => setFilters(current => ({ ...current, page: data.page + 1 }))}
          onPageSizeChange={pageSize => setFilters(current => ({ ...current, pageSize, page: 1 }))} />
      </>}</QueryState>
    </Card>

    {selectedRow && <CartonDetailsDialog row={selectedRow} warehouses={traceWarehouses} onClose={() => setSelectedRow(null)} />}
  </div>;
}

export function WarehouseOperationsPage({ workflow, factoryRequests = false }: { workflow: WarehouseWorkflow; factoryRequests?: boolean }) {
  const history = useHistory();
  const location = useLocation();
  const screen = factoryRequests ? warehouseScreens.factoryRequests : warehouseScreens[workflow];
  const { user } = useAuth();
  const admin = !hasOperation(user, 'api:WarehouseDocuments.Post');
  const client = useQueryClient();
  const { documentId: selected = '' } = useParams<{ documentId?: string }>();
  const creating = location.pathname.endsWith('/new');
  const [wh, setWh] = useState('');
  const requestWarehouseMetadata = useWarehouses();
  const requestRegions = useRegions(true, hasOperation(user, 'api:Regions.List'));
  const [destination, setDestination] = useState('');
  const reason = workflow === 'transfer' ? 'Transfer' : 'Order';
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [transferLinesValid, setTransferLinesValid] = useState(true);
  const [transferLines, setTransferLines] = useState<{ batchId: string; quantity: number }[]>([]);
  const [note, setNote] = useState('');
  const [scan, setScan] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useStringParam('q');
  const [rawStatusFilter, setStatusFilter] = useStringParam('status');
  const [warehouseFilter, setWarehouseFilter] = useStringParam('warehouse');
  const [regionFilter, setRegionFilter] = useStringParam('region');
  const [destinationFilter, setDestinationFilter] = useStringParam('destinationWarehouse');
  const [destinationRegionFilter, setDestinationRegionFilter] = useStringParam('destinationRegion');
  const [operationSource, setOperationSource] = useStringParam('source');
  const [tab, setTab] = useStringParam('tab');
  const [documentSort, setDocumentSort] = useStringParam('sort');
  const [stepFilter, setStepFilter] = useStringParam('step');
  const isInbound = workflow === 'inbound' || workflow === 'receipts';
  const showInboundTabs = isInbound && !factoryRequests && !selected && !creating;
  const canListReturns = hasOperation(user, 'api:WarehouseDocuments.ListReturns');
  const showReturns = isInbound && !factoryRequests && !creating && operationSource === 'Return' && (canListReturns || !!selected);
  const isOutbound = workflow === 'outbound' || workflow === 'issues';
  const canListReplacement = hasOperation(user, 'api:WarehouseDocuments.ListReplacementIssues');
  const canListRedelivery = hasOperation(user, 'api:WarehouseDocuments.ListRedeliveryIssues');
  const outboundSource = operationSource === 'Replacement' && canListReplacement ? 'Replacement'
    : operationSource === 'Transfer' ? 'Transfer' : 'Order';
  const hasOutboundTabs = isOutbound && !selected && !creating;
  const showReplacement = hasOutboundTabs && outboundSource === 'Replacement';
  const showRedelivery = hasOutboundTabs && outboundSource === 'Order' && canListRedelivery && tab === 'redelivery';
  const isHistoryWorkflow = workflow === 'receipts' || workflow === 'issues';
  const activeTab = factoryRequests ? 'factory' : showRedelivery ? 'redelivery'
    : tab === 'history' || !tab && isHistoryWorkflow ? 'history' : 'todo';
  // Keep the source independent of the request/history tab so both sources have a complete workspace.
  const operationReason = factoryRequests ? 'Factory' : isInbound
    ? (operationSource === 'Transfer' ? 'Transfer' : 'Factory')
    : operationSource === 'Transfer' ? 'Transfer' : 'Order';
  const transferIssueHistory = isOutbound && operationReason === 'Transfer' && activeTab === 'history';
  const statusFilter = isInbound
    || (transferIssueHistory && !issueHistoryStatuses.includes(rawStatusFilter)) ? '' : rawStatusFilter;
  const [cartonEdit, setCartonEdit] = useState<{ documentId: string; cartonCode: string; replace: boolean; replacementCode: string; reason: string; quarantineLocation?: string } | null>(null);
  const scanInput = useRef<HTMLInputElement>(null);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const docs = useQuery({ queryKey: ['warehouse-documents'], enabled: !showReturns && !showReplacement && !showRedelivery, queryFn: () => graphql<{ warehouseWorkReads: Work[] }>(`query WarehouseWorkReads { warehouseWorkReads { originalFactoryReceiptId document { id code kind reason warehouseId destinationWarehouseId sourceDocumentId status version note createdAt } lines { id pickingListId sku productName batchCode sourceLotCode orderCode quantity expirationDate } cartons { id cartonId lineId scannedAt receiptDisposition receiptReason quarantineLocation } pallets { palletCode cartonCode unitsPerCarton } transportStatus demoCartonIds pickingShortages { id lineId missingQuantity reason reportedAt acknowledgedAt recoveryNote recoveryDecision isRecovered movedToBackorder } } }`).then(data => data.warehouseWorkReads) });
  const transportDetails = useQuery({
    queryKey: ['warehouse-work', 'transfer-transport'],
    enabled: isInbound && operationReason === 'Transfer' && activeTab === 'todo',
    queryFn: async () => {
      const data = await graphql<{ entities: { warehouseTransfers: { nodes: TransferTransport[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } }>(`
        query TransferArrivalsTransport($after: String) {
          entities { warehouseTransfers(first: 100, after: $after, where: { status: { eq: "InTransit" } }) {
            nodes { sourceIssueDocumentId driverNameSnapshot plateNumberSnapshot dispatchedAt }
            pageInfo { hasNextPage endCursor }
          } }
        }`, {});
      const all = [...data.entities.warehouseTransfers.nodes];
      let page = data.entities.warehouseTransfers.pageInfo;
      while (page.hasNextPage && page.endCursor) {
        const next = await graphql<typeof data>(`
          query TransferArrivalsTransport($after: String) {
            entities { warehouseTransfers(first: 100, after: $after, where: { status: { eq: "InTransit" } }) {
              nodes { sourceIssueDocumentId driverNameSnapshot plateNumberSnapshot dispatchedAt }
              pageInfo { hasNextPage endCursor }
            } }
          }`, { after: page.endCursor });
        all.push(...next.entities.warehouseTransfers.nodes);
        if (next.entities.warehouseTransfers.pageInfo.endCursor === page.endCursor) throw new Error('Không thể tải đầy đủ thông tin vận tải.');
        page = next.entities.warehouseTransfers.pageInfo;
      }
      return all;
    },
  });
  // One row per factory dispatch note (PXN) with all its pallets; the PNK opened from it receives them all.
  const incoming = useQuery({ queryKey: ['factory-pending'], queryFn: () => graphql<{ factoryPendingDispatches: FactoryInboundDispatch[] }>(`query FactoryPendingDispatches { factoryPendingDispatches { key dispatchNoteId dispatchCode destinationWarehouseId dispatchedAt vehicleNumber driverName receiptDocumentId pallets { palletId palletCode destinationWarehouseId dispatchedAt batchCode sku productName cartonCount expirationDate receiptDocumentId dispatchNoteId dispatchCode vehicleNumber driverName } } }`).then(data => data.factoryPendingDispatches), enabled: factoryRequests && !selected && !creating });
  // PNK history: factory receipts grouped by dispatch note (read-only display grouping).
  const hasOpenFactoryReceipt = docs.data?.some(({ document }) =>
    document.kind === 'Receipt' && document.reason === 'Factory' && document.status === 'Open');
  const receiptGroups = useQuery({
    queryKey: ['warehouse-documents', 'factory-receipt-groups'],
    queryFn: () => graphql<{ factoryReceiptGroups: FactoryReceiptGroup[] }>(`query FactoryReceiptGroups { factoryReceiptGroups { key dispatchCode dispatchedAt documentIds expectedCartons pallets { palletCode documentId accepted damaged missing } } }`).then(data => data.factoryReceiptGroups),
    enabled: isInbound && !factoryRequests && !showReturns && operationReason === 'Factory' && !selected && !creating
      && (activeTab === 'history' || hasOpenFactoryReceipt === true) && hasOperation(user, 'api:WarehouseDocuments.FactoryReceiptGroups'),
  });
  /** Pallet code for receipts opened from a single pallet (before dispatch notes existed); '' for dispatch-note PNKs. */
  const legacyPalletOf = (documentId: string) => {
    const group = incoming.data?.find(g => g.receiptDocumentId === documentId);
    if (group) return group.dispatchNoteId ? '' : group.pallets[0]?.palletCode ?? '';
    return new URLSearchParams(location.search).get('pallet') ?? '';
  };
  const [requestRegion, setRequestRegion] = useState('');
  const [transferToCancel, setTransferToCancel] = useState<Document | null>(null);
  const warehouses = useQuery({ queryKey: ['warehouse-work', 'warehouses'], queryFn: () => receiptApi.warehouses(true) });
  const requiredPerm = workflow === 'transfer' ? 'warehouse-transfers' : 'warehouse-outbound';
  const hasWorkflowPerm = hasScreen(user, requiredPerm);
  const canCreate = hasWorkflowPerm && (workflow === 'outbound' && operationReason === 'Order' || workflow === 'transfer');
  // Pending picking lists are paged on the server (GraphQL cursor); the cursor stack resets when the warehouse or page size changes.
  const [pickPaging, setPickPaging] = useState<{ wh: string; size: PageSize; cursors: (string | null)[] }>({ wh: '', size: 10, cursors: [null] });
  const [previewIssueId, setPreviewIssueId] = useState('');
  const pickCursors = pickPaging.wh === wh ? pickPaging.cursors : [null];
  const pickAfter = pickCursors[pickCursors.length - 1];
  const setPickCursors = (cursors: (string | null)[], size = pickPaging.size) => setPickPaging({ wh, size, cursors });
  const pickings = useQuery({
    queryKey: ['warehouse-work', 'picking', wh, pickPaging.size, pickAfter],
    queryFn: () => fetchPickingListPage({ size: pickPaging.size, after: pickAfter ?? undefined, warehouseId: wh, status: 'Pending' }),
    enabled: canCreate && workflow === 'outbound' && creating && !!wh,
    placeholderData: keepPreviousData,
  });
  const batches = useQuery({ queryKey: ['warehouse-work', 'batches', wh], queryFn: () => loadBatchInventory({ warehouseId: wh }).then(rows => rows as unknown as BatchInventoryItem[]), enabled: canCreate && creating && !!wh && reason === 'Transfer' });
  const inboundTabs = showInboundTabs && <WarehouseInboundTabs
    reason={showReturns ? 'Return' : operationReason === 'Transfer' ? 'Transfer' : 'Factory'}
    canListReturns={canListReturns}
    tab={activeTab}
    onReasonChange={next => { setOperationSource(next === 'Factory' ? '' : next); setStatusFilter(''); }}
    onTabChange={next => { setTab(next); setStatusFilter(''); }}
  />;
  const whName = (id: string | null) => warehouses.data?.find(w => w.id === id)?.name ?? id ?? '—';
  const outboundTabs = hasOutboundTabs && <WarehouseOutboundTabs
    reason={outboundSource}
    tab={activeTab}
    canListRedelivery={canListRedelivery}
    canListReplacement={canListReplacement}
    onReasonChange={next => {
      setOperationSource(next === 'Order' ? '' : next);
      if (tab === 'redelivery') setTab('todo');
      setStatusFilter('');
    }}
    onTabChange={next => { setTab(next); setStatusFilter(''); }}
  />;
  if (showReturns) return <>
    {!selected && <PageHeader title={screen.title} />}
    {inboundTabs}
    <WarehouseReturnsPanel key={activeTab} basePath={screen.path} receiptId={selected} warehouseName={whName} showHistory={activeTab === 'history'} />
  </>;
  if (showReplacement || showRedelivery) return <>
    <PageHeader title={screen.title} subtitle={screen.description} />
    {outboundTabs}
    {showRedelivery ? <RedeliveryIssuesPanel /> : activeTab === 'history'
      ? <ReplacementDispatchQueue tab="history" issueHistory />
      : <ReplacementIssuesPanel />}
  </>;

  const active = docs.data?.find(x => (x.document.id === selected || x.document.code === selected) && belongsToWorkflow(x.document, workflow));
  const executionWarehouses = warehouses.data?.filter(w => w.isActive &&
    (admin || user?.scope?.warehouseIds?.includes(w.id) || !user?.scope?.warehouseIds?.length));
  const setSelected = (id: string) => {
    const work = docs.data?.find(w => w.document.id === id);
    if (work) {
      if (workflow === 'receipts') history.push(`/warehouse-receipts/${encodeURIComponent(work.document.id)}`);
      else if (workflow === 'issues') history.push(`/warehouse-issues/${encodeURIComponent(work.document.id)}`);
      else history.push(warehouseDocumentPath(work.document));
    }
  };

  const workflowRows = (docs.data ?? []).filter(w => {
    if (!belongsToWorkflow(w.document, workflow)) return false;
    if (['inbound', 'receipts', 'outbound', 'issues'].includes(workflow) && w.document.reason !== operationReason) return false;
    if (activeTab === 'history') {
      if (isInbound) return w.document.kind === 'Receipt' && w.document.status !== 'Open';
      if (isOutbound) return (w.document.kind === 'Issue' && (transferIssueHistory ? issueHistoryStatuses.includes(w.document.status) : w.document.status !== 'Open'))
        || (workflow === 'outbound' && w.document.kind === 'Request' && w.document.reason === 'Transfer'
          && w.document.status === 'Cancelled' && !docs.data?.some(child => child.document.sourceDocumentId === w.document.id));
      return true;
    }
    if (activeTab === 'todo') {
      if (isOutbound && w.document.kind === 'Issue' && w.document.status === 'Posted') return false;
      return true;
    }
    return true;
  });
  const transferArrivals = (docs.data ?? []).filter(w => w.document.reason === 'Transfer' && w.document.kind === 'Issue' && w.document.status === 'Posted' && w.transportStatus === 'InTransit'
    && (admin || user?.scope?.warehouseIds.includes(w.document.destinationWarehouseId ?? ''))
    && !docs.data?.some(r => r.document.kind === 'Receipt' && r.document.sourceDocumentId === w.document.id));
  const preview = transferArrivals.find(issue => issue.document.id === previewIssueId);
  const documentWarehouseIds = new Set(workflowRows.flatMap(({ document }) =>
    workflow === 'transfer' ? [document.warehouseId, document.destinationWarehouseId] : [document.warehouseId]));
  if (isInbound) for (const { document } of transferArrivals) documentWarehouseIds.add(document.destinationWarehouseId);
  const listWarehouses = (warehouses.data ?? []).filter(w => user?.role !== 'WarehouseKeeper'
    || user.scope?.warehouseIds.includes(w.id) || documentWarehouseIds.has(w.id));
  const warehouseRegions = new Map(listWarehouses.map(warehouse => [warehouse.id, warehouse.regionId]));
  const matchesWarehouse = (id: string | null, warehouseId: string, regionId: string) =>
    (!warehouseId || id === warehouseId) && (!regionId || (!!id && warehouseRegions.get(id) === regionId));
  const compareCreated = (a: string, b: string) =>
    documentSort === 'oldest' ? Date.parse(a) - Date.parse(b) : Date.parse(b) - Date.parse(a);
  const filterPageKey = [search, warehouseFilter, regionFilter, destinationFilter, destinationRegionFilter, statusFilter, documentSort, activeTab, operationReason].join('|');
  const warehouseFilters = <WarehouseRegionFilters warehouses={listWarehouses}
    warehouseLabel={workflow === 'transfer' ? 'Kho gửi' : isInbound ? 'Kho nhận' : 'Kho xuất'}
    regionLabel={workflow === 'transfer' ? 'Vùng gửi' : 'Vùng'}
    warehouseId={warehouseFilter} regionId={regionFilter} onWarehouseChange={setWarehouseFilter} onRegionChange={setRegionFilter} />;
  const visibleRows = workflowRows.filter(w => {
    const text = [w.document.code, w.document.note, ...w.lines.flatMap(l => [l.sku, l.batchCode, l.orderCode])].join(' ').toLocaleLowerCase('vi');
    return (!search.trim() || text.includes(search.trim().toLocaleLowerCase('vi')))
      && (!statusFilter || w.document.status === statusFilter)
      && matchesWarehouse(w.document.warehouseId, warehouseFilter, regionFilter)
      && (workflow !== 'transfer' || matchesWarehouse(w.document.destinationWarehouseId, destinationFilter, destinationRegionFilter));
  }).sort((a, b) => compareCreated(a.document.createdAt, b.document.createdAt));
  const pendingOutboundRows = visibleRows.filter(w => {
    if (w.document.status === 'Cancelled') return false;
    if (w.document.kind === 'Issue' && w.document.status === 'Posted') return false;
    if (stepFilter && w.document.kind !== stepFilter) return false;
    if (w.document.kind === 'Request' && docs.data?.some(child => child.document.sourceDocumentId === w.document.id)) {
      return false;
    }
    return true;
  });
  const inProgressReceipts = workflowRows.filter(w => w.document.kind === 'Receipt' && w.document.status === 'Open');
  const pendingInboundRows = visibleRows.filter(w => w.document.kind === 'Receipt' && w.document.status === 'Open');
  const transferIncomingRows = [
    ...transferArrivals.map(issue => ({ issue, receipt: null as Work | null })),
    ...inProgressReceipts.map(receipt => ({ issue: docs.data?.find(w => w.document.id === receipt.document.sourceDocumentId) ?? receipt, receipt })),
  ].filter(({ issue, receipt }) => {
    const term = search.trim().toLocaleLowerCase('vi');
    const info = transportDetails.data?.find(t => t.sourceIssueDocumentId === issue.document.id);
    return matchesWarehouse(receipt?.document.warehouseId ?? issue.document.destinationWarehouseId, warehouseFilter, regionFilter)
      && [issue.document.code, receipt?.document.code, info?.driverNameSnapshot, info?.plateNumberSnapshot, ...issue.lines.flatMap(line => [line.sku, line.batchCode, line.productName])].join(' ').toLocaleLowerCase('vi').includes(term);
  }).sort((a, b) => compareCreated(a.receipt?.document.createdAt ?? a.issue.document.createdAt, b.receipt?.document.createdAt ?? b.issue.document.createdAt));
  const clearDocumentFilters = () => { setSearch(''); setWarehouseFilter(''); setRegionFilter(''); setDestinationFilter(''); setDestinationRegionFilter(''); setStatusFilter(''); setStepFilter(''); setDocumentSort(''); };
  const clearDocumentAction = <Button type="button" onClick={clearDocumentFilters}><RotateCcw size={16} aria-hidden />Xóa lọc</Button>;
  const filterStatuses = transferIssueHistory ? issuesStatuses : getWorkflowStatuses(workflow);
  const changeSourceWarehouse = (id: string) => {
    if (id === wh) return;
    setWh(id);
    if (id === destination) setDestination('');
    setOrderIds([]);
    setTransferLines([]);
    setTransferLinesValid(true);
  };
  const exportDocuments = async (rows: Work[], title: string) => {
    if (!rows.length) return;
    setError('');
    setExporting(true);
    try {
      await downloadExcel(`chung-tu-kho-${workflow}-${activeTab}-${operationReason.toLowerCase()}.xlsx`, [{
        name: 'Chứng từ kho',
        title,
        blocks: [{
          columns: ['Mã chứng từ', 'Loại chứng từ', 'Kho / tuyến', 'Đơn hàng', 'Số thùng', 'Trạng thái', 'Tạo lúc'].map((header) => ({ header })),
          rows: rows.map((work) => [work.document.code, documentTypeLabel(work.document.kind, work.document.reason), `${whName(work.document.warehouseId)}${work.document.destinationWarehouseId && work.document.destinationWarehouseId !== work.document.warehouseId ? ` → ${whName(work.document.destinationWarehouseId)}` : ''}`, [...new Set(work.lines.map((line) => line.orderCode).filter(Boolean))].join(', ') || '—', work.lines.reduce((total, line) => total + line.quantity, 0), filterStatuses[work.document.status] ?? statuses[work.document.status] ?? work.document.status, formatInstantDateTime(work.document.createdAt)]),
        }],
      }]);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };
  const documentActions = (rows: Work[], title: string) => <div className="row-wrap">
    <Button loading={docs.isFetching} onClick={() => void docs.refetch()}>Tải lại</Button>
    <Button loading={exporting} disabled={docs.isLoading || rows.length === 0}
      onClick={() => void exportDocuments(rows, title)}><Download size={16} aria-hidden /> Xuất Excel</Button>
    {canCreate && <Link className="btn btn-primary" to={`${screen.path}/new`}>{screen.create}</Link>}
  </div>;
  // Mirror the server rule: a picking list is blocked only by a non-cancelled Request holding that same list (not just the same order code).
  // Rows stay on their server page; ones the server would refuse are shown disabled instead of hidden so paging stays exact.
  const pickingBlock = (p: { id: string; status: string; items: { pickedQuantity: number }[] }) =>
    p.status !== 'Pending' || p.items.some(i => i.pickedQuantity !== 0) ? 'Đã bắt đầu soạn'
      : docs.data?.some(d => d.document.kind === 'Request' && d.document.status !== 'Cancelled' && d.lines.some(l => l.pickingListId === p.id)) ? 'Đã thuộc yêu cầu xuất khác'
        : '';
  async function act(path: string, payload?: unknown, idempotent = false, factoryDispatch?: FactoryInboundDispatch) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      const fingerprint = JSON.stringify([path, payload]);
      if (idempotent && operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, key: crypto.randomUUID() };
      const { data } = await http.post<Work>(path, payload, idempotent ? { headers: { 'Idempotency-Key': operation.current!.key } } : undefined);
      operation.current = null;
      if (factoryDispatch) {
        client.setQueryData<Work[]>(['warehouse-documents'], current =>
          [data, ...(current ?? []).filter(work => work.document.id !== data.document.id)]);
        client.setQueryData<FactoryInboundDispatch[]>(['factory-pending'], current =>
          current?.map(dispatch => dispatch.key === factoryDispatch.key ? { ...dispatch, receiptDocumentId: data.document.id } : dispatch));
        rememberLocation(warehouseScreens.inbound.path, '?tab=todo');
      }
      await client.invalidateQueries({ queryKey: ['warehouse-documents'] });
      await client.invalidateQueries({ queryKey: ['factory-pending'] });
      await client.invalidateQueries({ queryKey: ['warehouse-work'] });
      await client.invalidateQueries({ queryKey: ['factory-supplement'] });
      await client.invalidateQueries({ queryKey: ['qr-inventory'] });
      await client.invalidateQueries({ queryKey: ['inventory'] });
      await client.invalidateQueries({ queryKey: ['batches'] });
      await client.invalidateQueries({ queryKey: ['qr-labels'] });
      const legacyPallet = factoryDispatch?.dispatchNoteId ? undefined : factoryDispatch?.pallets[0]?.palletCode;
      history.push(warehouseDocumentPath(data.document) + (legacyPallet ? `?pallet=${encodeURIComponent(legacyPallet)}` : '')); setScan(''); setNotice('Đã lưu chứng từ.');
      setCartonEdit(null);
    } catch (e) {
      setError(errorMessage(e));
      // Refresh versions after concurrent changes or a lost response; keep scanner input
      // and the idempotency key so the operator can safely retry the same operation.
      await client.invalidateQueries({ queryKey: ['warehouse-documents'] });
      await client.invalidateQueries({ queryKey: ['factory-pending'] });
      await client.invalidateQueries({ queryKey: ['warehouse-work'] });
      await client.invalidateQueries({ queryKey: ['factory-supplement'] });
      await client.invalidateQueries({ queryKey: ['qr-inventory'] });
      await client.invalidateQueries({ queryKey: ['batches'] });
    }
    finally { inFlight.current = false; setBusy(false); scanInput.current?.focus(); }
  }
  async function printLabels(stock = false, receipt = false, issue = false) {
    if (!active) return;
    const win = window.open('', '_blank');
    if (!win) { setError('Cho phép mở cửa sổ để in nhãn.'); return; }
    try {
      const field = receipt ? 'warehouseReceiptPrintHtml' : issue ? 'warehouseIssuePrintHtml' : stock ? 'warehouseStockLabelsHtml' : 'warehouseLabelsHtml';
      const result = await graphql<Record<typeof field, string>>(
        `query WarehouseDocumentHtml($id: UUID!) { ${field}(id: $id) }`, { id: active.document.id },
      );
      const data = result[field];
      win.document.open(); win.document.write(data); win.document.close();
    } catch (e) { win.close(); setError(errorMessage(e)); }
  }
  const d = active?.document;
  const factoryReceipt = d?.reason === 'Factory' && d.kind === 'Receipt';
  const originalReceipt = active?.originalFactoryReceiptId
    ? docs.data?.find(work => work.document.id === active.originalFactoryReceiptId)?.document
    : undefined;
  const supplementReceipts = factoryReceipt && !active?.originalFactoryReceiptId
    ? (docs.data ?? []).filter(work => work.originalFactoryReceiptId === d.id).map(work => work.document)
    : [];
  const transferReceipt = d?.reason === 'Transfer' && d.kind === 'Receipt';
  const transferFailed = active?.transportStatus === 'DeliveryFailed';
  const canCancelTransfer = user?.role === 'Admin' && d?.reason === 'Transfer' && d.status === 'Open'
    && (d.kind === 'Request' || (d.kind === 'Issue' && !!d.sourceDocumentId));
  const canCreateChild = d && ((d.kind === 'Request' && d.status === 'Open') || (d.kind === 'Issue' && d.reason === 'Transfer' && d.status === 'Posted')) && !docs.data?.some(x => x.document.sourceDocumentId === d.id);
  const startTransferScan = canCreateChild && d.kind === 'Request' && d.reason === 'Transfer';
  const createChildAction = canCreateChild && (
    <Button variant="primary" disabled={busy} onClick={() => void act(`${base}/${d.id}/create-document`, undefined, true)}>
      {startTransferScan ? 'Bắt đầu xuất luân chuyển & quét' : d.kind === 'Request' ? 'Bắt đầu xuất kho & quét' : 'Bắt đầu nhập luân chuyển & quét'}
    </Button>
  );
  const canCancelRequest = !canCancelTransfer && canCreate && d?.kind === 'Request' && d.status === 'Open';
  if (workflow === 'inbound' && location.pathname.endsWith('/kiem-dem')) {
    const params = new URLSearchParams(location.search);
    const back = `/warehouse-inbound/${encodeURIComponent(d?.id ?? selected)}`;
    const originalLineCode = params.get('original');
    const replacementLineCode = params.get('replacement');
    return <>
      <PageHeader title={originalLineCode ? 'Kiểm đếm hàng nhận bổ sung' : 'Kiểm đếm thùng nhập kho'} subtitle={d?.code} back={back} />
      <QueryState query={docs}>{() => factoryReceipt && d ? <Card>
        {originalLineCode && replacementLineCode
          ? <FactorySupplementAction key={location.search} id={d.id} version={d.version}
            countTarget={{ original: originalLineCode, replacement: replacementLineCode }} />
          : <FactoryCartonReceiving key={location.search} documentId={d.id} version={d.version}
            receivedCount={active?.cartons.length ?? 0} editable={d.status === 'Open'} initialCode=""
            countLineId={params.get('line') ?? ''} />}
      </Card> : <Card>Phiếu nhập nhà máy không tồn tại hoặc ngoài phạm vi của bạn.</Card>}</QueryState>
    </>;
  }
  return <>
    <PageHeader title={selected ? `Chi tiết ${screen.title.toLocaleLowerCase('vi')}` : creating ? screen.create : screen.title} subtitle={screen.description}
      back={selected || creating ? screen.path + (d?.reason === 'Transfer' && workflow !== 'transfer' ? '?source=Transfer' : '') : undefined}
      actions={selected && d && (canCancelTransfer || canCancelRequest || createChildAction) ? (
        <div className="row-wrap" style={{ gap: 8, marginLeft: 'auto', justifyContent: 'flex-end', alignSelf: 'flex-start' }}>
          {canCancelTransfer && <Button variant="danger" disabled={busy} onClick={() => setTransferToCancel(d)}>Hủy phiếu luân chuyển</Button>}
          {canCancelRequest && <Button variant="danger" disabled={busy} onClick={() => void act(`${base}/${d.id}/cancel`, { expectedVersion: d.version })}>Hủy lệnh chưa lấy hàng</Button>}
          {createChildAction}
        </div>
      ) : undefined} />
    {inboundTabs}

    {outboundTabs}
    {workflow === 'trace' && <WarehouseTraceTabs
      cartons={<WarehouseTraceCenter warehouses={warehouses.data ?? []} />}
      origin={<TraceLookup warehouses={(warehouses.data ?? []).filter(w => user?.role !== 'WarehouseKeeper' || user.scope?.warehouseIds.includes(w.id))} title="Tra cứu nguồn gốc (BID / CID)" />}
      recalls={hasOperation(user, 'api:ProductionRecalls.List') ? <ProductionRecallsPanel /> : undefined}
    />}
    {error && <p role="alert" className="danger">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!selected && !creating && isInbound && !factoryRequests && <AdvancedFilterCard>
      <label className="lbl">Tìm kiếm<input className="inp" value={search} onChange={e => setSearch(e.target.value)} placeholder="Mã phiếu, SKU, lô hàng hoặc đơn hàng" /></label>
      {warehouseFilters}
      <label className="lbl">Sắp xếp<SearchSelect searchable={false} ariaLabel="Sắp xếp" value={documentSort === 'oldest' ? 'oldest' : ''} onChange={setDocumentSort}
        options={[{ value: '', label: 'Mới nhất' }, { value: 'oldest', label: 'Cũ nhất' }]} /></label>
      {clearDocumentAction}
    </AdvancedFilterCard>}
    {!selected && !creating && isInbound && !factoryRequests && operationReason !== 'Transfer' && activeTab === 'todo' && <Card title="Danh sách phiếu nhập kho chờ kiểm đếm"
      actions={documentActions(pendingInboundRows, 'Danh sách phiếu nhập kho chờ kiểm đếm')}>
      <QueryState query={docs}>{() => <SimpleTable paginate resetPageKey={filterPageKey} rows={pendingInboundRows} onRowClick={w => { setSelected(w.document.id); setError(''); }} columns={[
        { header: 'Mã phiếu', width: '320px', cell: w => <b className="warehouse-document-code">{w.document.code}</b> },
        { header: 'Kho nhận', width: '220px', cell: w => whName(w.document.warehouseId) },
        ...receiptCartonColumns<Work>(w => factoryReceiptCounts([w], receiptGroups.data?.find(group => group.documentIds.includes(w.document.id)))),
        { header: 'Trạng thái', width: '150px', cell: () => <span className="chip chip-warn">Đang kiểm đếm</span> },
        { header: 'Thao tác', width: '180px', cell: w => <button className="btn btn-sm btn-primary" onClick={() => { setSelected(w.document.id); setError(''); }}>Tiếp tục kiểm đếm</button> },
      ]} empty="Chưa có phiếu nhập kho chờ kiểm đếm phù hợp." />}</QueryState>
    </Card>}
    {!selected && !creating && isInbound && (activeTab === 'todo' || activeTab === 'factory') && <div>
      {factoryRequests && operationReason === 'Factory' && <QueryState query={warehouses}>{() => <FactoryPending query={incoming} warehouses={executionWarehouses ?? []} admin={admin} busy={busy}
        refresh={() => { void incoming.refetch(); }} onOpen={dispatch => {
          if (admin || dispatch.receiptDocumentId) return;
          if (dispatch.dispatchNoteId) {
            void act(`${base}/factory-receipts/from-dispatch`, { dispatchNoteId: dispatch.dispatchNoteId }, false, dispatch);
          } else if (dispatch.pallets[0]?.palletCode) {
            void act(`${base}/factory-receipts/from-line`, { lineCode: dispatch.pallets[0].palletCode }, false, dispatch);
          }
        }} />}</QueryState>}
      {operationReason === 'Transfer' && <Card title="Danh sách hàng luân chuyển chờ nhận"
        actions={documentActions(transferIncomingRows.map(row => row.receipt ?? row.issue), 'Danh sách hàng luân chuyển chờ nhận')}>
        {preview && <Modal open width={840} title={`Phiếu xuất luân chuyển · ${preview.document.code}`} onClose={() => setPreviewIssueId('')}>
          <Fields cols={2} items={[
            { label: 'Kho xuất', value: whName(preview.document.warehouseId) },
            { label: 'Kho nhận', value: whName(preview.document.destinationWarehouseId) },
            { label: 'Số thùng cần nhận', value: preview.lines.reduce((sum, line) => sum + line.quantity, 0) },
            { label: 'Phiếu nhập', value: 'Chưa tạo' },
          ]} />
          <SimpleTable rows={preview.lines} columns={[
            { header: 'SKU / Sản phẩm', cell: line => `${line.sku} · ${line.productName}` },
            { header: 'Lô hàng', cell: line => line.batchCode ?? line.sourceLotCode ?? '—' },
            { header: 'Hạn sử dụng', cell: line => formatDate(line.expirationDate) },
            { header: 'Số thùng', cell: line => line.quantity },
          ]} />
        </Modal>}
        {transportDetails.isError && <p role="alert">Không tải được thông tin tài xế và xe: {errorMessage(transportDetails.error)}</p>}
        <QueryState query={docs}>{() => <SimpleTable paginate resetPageKey={filterPageKey} rows={transferIncomingRows}
          onRowClick={row => { if (row.receipt) setSelected(row.receipt.document.id); else setPreviewIssueId(row.issue.document.id); }} columns={[
            { header: 'Phiếu xuất / ngày xuất', width: '260px', cell: row => <><b className="warehouse-pallet-code">{row.issue.document.code}</b><div className="muted">{formatInstantDateTime(transportDetails.data?.find(t => t.sourceIssueDocumentId === row.issue.document.id)?.dispatchedAt ?? null)}</div></> },
            { header: 'Xe / tài xế', width: '180px', cell: row => { const t = transportDetails.data?.find(x => x.sourceIssueDocumentId === row.issue.document.id); return [t?.plateNumberSnapshot, t?.driverNameSnapshot].filter(Boolean).join(' · ') || (transportDetails.isLoading ? 'Đang tải...' : '—'); } },
            { header: 'Hàng cần nhận', width: '300px', cell: row => row.issue.lines.map(line => <div key={line.id}>{line.sku} · {line.productName} · HSD {formatDate(line.expirationDate)}</div>) },
            ...receiptCartonColumns((row: (typeof transferIncomingRows)[number]) => row.receipt ? transferReceiptCounts(row.receipt)
              : { expected: plannedCartons(row.issue), received: 0, missing: 0, damaged: 0 }),
            { header: 'Kho nhận', width: '180px', cell: row => whName(row.receipt?.document.warehouseId ?? row.issue.document.destinationWarehouseId) },
            { header: 'Thao tác', width: '210px', cell: row => row.receipt ? <button className="btn btn-sm btn-primary" onClick={e => { e.stopPropagation(); setSelected(row.receipt!.document.id); }}>Tiếp tục kiểm đếm</button> : admin ? 'Chờ thủ kho kiểm đếm' : <button className="btn btn-sm btn-primary" disabled={busy} onClick={e => { e.stopPropagation(); void act(`${base}/${row.issue.document.id}/create-document`, undefined, true); }}>Bắt đầu kiểm đếm</button> },
          ]} empty="Không có hàng luân chuyển chờ nhận tại kho của bạn." />}</QueryState>
      </Card>}
    </div>}
    {creating && !canCreate && <Card title="Không có quyền tạo chứng từ"><p>{workflow === 'inbound' ? 'Thủ kho tạo và thực hiện phiếu nhập tại kho được phân công.' : 'Tài khoản chưa được phân quyền tạo yêu cầu cho nghiệp vụ này. Vui lòng liên hệ Quản trị viên để cấu hình quyền trong mục Vai trò & Phân quyền.'}</p><Link className="btn" to={screen.path}>Về danh sách</Link></Card>}
    {creating && canCreate && <Card title={screen.create}>
      {workflow === 'outbound' && <p className="muted">Chọn kho và đơn đã có đơn thực hiện để phát hành đợt soạn thùng.</p>}
      <form noValidate={reason === 'Transfer'} onSubmit={e => { e.preventDefault(); if (reason === 'Transfer' && !transferLinesValid) return; void act(`${base}/requests`, { warehouseId: wh, destinationWarehouseId: reason === 'Transfer' ? destination : null, reason, orderIds: reason === 'Order' ? orderIds : [], lines: reason === 'Transfer' ? transferLines : [], note }, true); }}>
        {reason === 'Transfer' ? <TransferRequestRoute
          sourceWarehouses={executionWarehouses ?? []} destinationWarehouses={(warehouses.data ?? []).filter(w => w.isActive)}
          sourceId={wh} destinationId={destination} onSourceChange={changeSourceWarehouse} onDestinationChange={setDestination}
        /> : <div className="warehouse-request-fields">
          <FormField label="Kho xuất" required>
            <SearchSelect value={wh} placeholder="Tìm mã hoặc tên kho…" retainSelection onChange={changeSourceWarehouse} options={(executionWarehouses ?? []).filter(w => !requestRegion || requestWarehouseMetadata.data?.some(meta => meta.id === w.id && meta.regionId === requestRegion)).map(w => ({ value: w.id, label: w.code + ' · ' + w.name }))} />
          </FormField>
          <FormField label="Khu vực">
            <SearchSelect value={requestRegion} ariaLabel="Vùng" placeholder="Gõ để tìm vùng…" retainSelection onChange={value => { setRequestRegion(value); changeSourceWarehouse(''); }} options={[{ value: '', label: 'Tất cả khu vực' }, ...(requestRegions.data ?? []).filter(region => requestWarehouseMetadata.data?.some(w => w.regionId === region.id && executionWarehouses?.some(allowed => allowed.id === w.id))).map(region => ({ value: region.id, label: region.name }))]} />
          </FormField>
        </div>}
        {reason === 'Order' && <><p>Chọn các đơn có đơn thực hiện tại kho để phát hành một yêu cầu xuất tổng.{orderIds.length > 0 && <> Đã chọn <b>{orderIds.length}</b> đơn.</>}</p>{pickings.isError && <p role="alert">{errorMessage(pickings.error)}</p>}<SimpleTable paginate={false} rows={pickings.data?.rows ?? []} columns={[
          { header: 'Chọn', cell: p => <input type="checkbox" aria-label={`Chọn đơn ${p.orderCode}`} disabled={!!pickingBlock(p) || !p.orderId} checked={orderIds.includes(p.orderId)} onChange={e => setOrderIds(e.target.checked ? [...orderIds, p.orderId] : orderIds.filter(id => id !== p.orderId))} /> },
          { header: 'Đơn / khách hàng', cell: p => <>{p.orderCode} · {p.retailerName}{pickingBlock(p) && <div className="muted small">{pickingBlock(p)}</div>}</> },
          { header: 'Lô hàng theo phân bổ', cell: p => {
            const warehouseCode = executionWarehouses?.find(w => w.id === wh)?.code;
            return <details>
              <summary style={{ cursor: 'pointer', minHeight: 32, alignContent: 'center' }}>{new Set(p.items.map(i => i.sku)).size} SKU · <b>{p.items.reduce((sum, i) => sum + i.requestedQuantity, 0)}</b> carton</summary>
              <div role="table" style={{ display: 'grid', gridTemplateColumns: 'auto auto auto', justifyContent: 'start', gap: '4px 24px', marginTop: 8 }}>
                {['SKU', 'Mã lô', 'Số carton'].map((h, col) => <span key={h} role="columnheader" className="muted small" style={col === 2 ? { textAlign: 'right' } : undefined}>{h}</span>)}
                {p.items.map((i, n) => <div key={n} role="row" style={{ display: 'contents' }}>
                  <span role="cell">{i.sku}</span>
                  {/* Kho và SKU đã hiển thị nên bỏ tiền tố trùng; di chuột để xem mã đầy đủ. */}
                  <span role="cell" title={i.batchCode}>{i.batchCode.replace(`${warehouseCode}-${i.sku}-`, '')}</span>
                  <span role="cell" style={{ textAlign: 'right' }}>{i.requestedQuantity}</span>
                </div>)}
              </div>
            </details>;
          } },
        ]} empty={!wh ? 'Chọn kho xuất để xem đơn.' : pickings.isLoading ? 'Đang tải đơn…' : 'Kho chưa có đơn thực hiện chờ soạn.'} />
          {pickings.data && pickings.data.totalCount > 0 && <Pagination currentPage={pickCursors.length} totalCount={pickings.data.totalCount} pageSize={pickPaging.size} itemCount={pickings.data.rows.length}
            totalPages={Math.max(1, Math.ceil(pickings.data.totalCount / pickPaging.size))} loading={pickings.isFetching}
            pageSizeOptions={PAGE_SIZES}
            hasPrev={pickCursors.length > 1} hasNext={pickings.data.pageInfo.hasNextPage}
            navigablePages={[...pickCursors.map((_, i) => i + 1), ...(pickings.data.pageInfo.hasNextPage ? [pickCursors.length + 1] : [])]}
            onPrev={() => setPickCursors(pickCursors.slice(0, -1))}
            onNext={() => { const next = pickings.data?.pageInfo.endCursor; if (next) setPickCursors([...pickCursors, next]); }}
            onPage={n => {
              const next = pickings.data?.pageInfo.endCursor;
              if (n <= pickCursors.length) setPickCursors(pickCursors.slice(0, n));
              else if (n === pickCursors.length + 1 && next) setPickCursors([...pickCursors, next]);
            }}
            onPageSizeChange={size => setPickCursors([null], size as PageSize)} />}</>}
        {reason === 'Transfer' && <>
          {batches.isError && <p role="alert">{errorMessage(batches.error)}</p>}
          <TransferRequestBatches key={wh} batches={batches.data ?? []} lines={transferLines} onChange={setTransferLines} onValidityChange={setTransferLinesValid}
            emptyText={!wh ? 'Chọn kho gửi để xem lô hàng.' : batches.isLoading ? 'Đang tải lô hàng…' : 'Kho gửi chưa có lô hàng khả dụng.'} />
        </>}
        <div className="warehouse-request-note"><FormField label="Ghi chú"><TextArea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Nhập ghi chú cho yêu cầu xuất kho (không bắt buộc)" /></FormField></div>
        <div className="warehouse-request-actions"><Link className="btn" to={screen.path}>Hủy</Link><Button type="submit" variant="primary" loading={busy} disabled={busy || !wh || (reason === 'Order' ? !orderIds.length : !transferLinesValid || !transferLines.length || !destination || destination === wh)}>{screen.create}</Button></div>
      </form>
    </Card>}
    {workflow !== 'trace' && !selected && !creating && (
      (isInbound && activeTab === 'history') ? (
        <Card title={operationReason === 'Transfer' ? 'Danh sách Phiếu Nhập Luân Chuyển (PNK)' : 'Danh sách Phiếu Nhập Kho (PNK)'}
          actions={documentActions(visibleRows, 'Lịch sử phiếu nhập kho')}>
          {/* Factory receipts: one row per dispatch note (older per-pallet PNKs of the same note shown together). */}
          {operationReason === 'Factory' ? <QueryState query={docs}>{() => <FactoryReceiptHistory
            rows={groupHistoryRows(visibleRows, workflowRows, receiptGroups.data)}
            resetPageKey={filterPageKey}
            whName={whName}
            statusText={s => filterStatuses[s] ?? statuses[s] ?? s}
            onOpen={id => { setSelected(id); setError(''); }} />}</QueryState>
            : <QueryState query={docs}>{() => <SimpleTable paginate resetPageKey={filterPageKey} rows={visibleRows} onRowClick={w => { setSelected(w.document.id); setError(''); }} columns={[
              { header: 'Phiếu nhập / ngày lập', width: '320px', cell: w => <div><b className="warehouse-pallet-code">{w.document.code}</b><div className="muted">{formatInstantDateTime(w.document.createdAt)}</div></div> },
              { header: 'Loại chứng từ', width: '250px', cell: w => documentTypeLabel(w.document.kind, w.document.reason) },
              { header: 'Kho nhận', width: '220px', cell: w => `${whName(w.document.warehouseId)}${w.document.destinationWarehouseId && w.document.destinationWarehouseId !== w.document.warehouseId ? ' → ' + whName(w.document.destinationWarehouseId) : ''}` },
              ...receiptCartonColumns(transferReceiptCounts),
              { header: 'Trạng thái', width: '150px', cell: w => <span className={`chip ${w.document.status === 'Posted' ? 'chip-ok' : ''}`}>{filterStatuses[w.document.status] ?? statuses[w.document.status] ?? w.document.status}</span> },
            ]} empty="Không có chứng từ phù hợp." />}</QueryState>}
        </Card>
      ) : (isOutbound && activeTab === 'history') ? (
        <>
          <AdvancedFilterCard>
            <label className="lbl">Tìm chứng từ<input className="inp" value={search} onChange={e => setSearch(e.target.value)} placeholder="Mã PXK, đơn hàng, SKU hoặc mã lô" /></label>
            <label className="lbl">Trạng thái<SearchSelect searchable={false} ariaLabel="Trạng thái" value={statusFilter} onChange={setStatusFilter}
              options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(filterStatuses).map(([value, label]) => ({ value, label }))]} /></label>
            {warehouseFilters}
            {clearDocumentAction}
          </AdvancedFilterCard>
          <Card title={operationReason === 'Transfer'
            ? (workflow === 'outbound' ? 'Lịch sử xuất luân chuyển' : 'Danh sách Phiếu Xuất Luân Chuyển (PXK)')
            : 'Danh sách Phiếu Xuất Kho (PXK)'}
            actions={documentActions(visibleRows, 'Lịch sử phiếu xuất kho')}>
              <QueryState query={docs}>{() => <SimpleTable paginate resetPageKey={filterPageKey} rows={visibleRows} onRowClick={w => { setSelected(w.document.id); setError(''); }} columns={[
              { header: 'Chứng từ / ngày lập', width: '320px', cell: w => <div><b className="warehouse-pallet-code">{w.document.code}</b><div className="muted">{formatInstantDateTime(w.document.createdAt)}</div></div> },
              { header: 'Loại chứng từ', width: '250px', cell: w => documentTypeLabel(w.document.kind, w.document.reason) },
              { header: 'Kho xuất', width: '220px', cell: w => `${whName(w.document.warehouseId)}${w.document.destinationWarehouseId && w.document.destinationWarehouseId !== w.document.warehouseId ? ' → ' + whName(w.document.destinationWarehouseId) : ''}` },
              { header: 'Số thùng', width: '130px', cell: w => `${w.lines.reduce((s, l) => s + l.quantity, 0)} carton` },
              { header: 'Trạng thái', width: '150px', cell: w => <span className={`chip ${w.document.status === 'Posted' ? 'chip-ok' : ''}`}>{filterStatuses[w.document.status] ?? statuses[w.document.status] ?? w.document.status}</span> },
            ]} empty="Không có phiếu xuất kho phù hợp." />}</QueryState>
          </Card>
        </>
      ) : (isOutbound && activeTab === 'todo') ? (
        <>
          <AdvancedFilterCard>
            <label className="lbl">Tìm chứng từ<input className="inp" value={search} onChange={e => setSearch(e.target.value)} placeholder="Mã chứng từ, đơn hàng, SKU hoặc lô hàng" /></label>
            <label className="lbl">Trạng thái<SearchSelect searchable={false} ariaLabel="Trạng thái" value={stepFilter} onChange={setStepFilter}
              options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(outboundSteps).map(([value, label]) => ({ value, label }))]} /></label>
            {warehouseFilters}
            {clearDocumentAction}
          </AdvancedFilterCard>
          <Card title={operationReason === 'Transfer' ? 'Danh sách lệnh xuất luân chuyển cần soạn' : 'Danh sách lệnh xuất và soạn hàng'}
            actions={documentActions(pendingOutboundRows, 'Danh sách lệnh xuất và soạn hàng')}>
            <QueryState query={docs}>{() => <SimpleTable paginate resetPageKey={filterPageKey + stepFilter} rows={pendingOutboundRows} onRowClick={w => { setSelected(w.document.id); setError(''); }} columns={[
              { header: 'Chứng từ / ngày lập', width: '300px', cell: w => <div><b className="warehouse-pallet-code">{w.document.code}</b><div className="muted">{formatInstantDateTime(w.document.createdAt)}</div></div> },
              { header: 'Loại chứng từ', width: '220px', cell: w => documentTypeLabel(w.document.kind, w.document.reason) },
              { header: 'Kho', width: '200px', cell: w => `${whName(w.document.warehouseId)}${w.document.destinationWarehouseId && w.document.destinationWarehouseId !== w.document.warehouseId ? ' → ' + whName(w.document.destinationWarehouseId) : ''}` },
              { header: 'Số thùng', width: '130px', cell: w => `${w.lines.reduce((s, l) => s + l.quantity, 0)} carton` },
              {
                header: 'Trạng thái', width: '160px', cell: w => {
                  if (w.document.kind === 'Request') return <span className="chip chip-warn">{outboundSteps.Request}</span>;
                  if (w.document.kind === 'Picking') return <span className="chip chip-info">{outboundSteps.Picking}</span>;
                  if (w.document.kind === 'Issue') return <span className="chip chip-warning">{outboundSteps.Issue}</span>;
                  return <span className="chip">{filterStatuses[w.document.status] ?? statuses[w.document.status] ?? w.document.status}</span>;
                }
              },
            ]} empty="Không có chứng từ cần xuất kho." />}</QueryState>
          </Card>
        </>
      ) : workflow === 'transfer' ? (
        <>
          <AdvancedFilterCard>
            <label className="lbl">Tìm lệnh điều chuyển<input className="inp" value={search} onChange={e => setSearch(e.target.value)} placeholder="Mã lệnh, SKU hoặc lô hàng" /></label>
            <label className="lbl">Trạng thái<SearchSelect searchable={false} ariaLabel="Trạng thái" value={statusFilter} onChange={setStatusFilter}
              options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(filterStatuses).map(([value, label]) => ({ value, label }))]} /></label>
            {warehouseFilters}
            <WarehouseRegionFilters warehouses={listWarehouses} warehouseLabel="Kho nhận" regionLabel="Vùng nhận"
              warehouseId={destinationFilter} regionId={destinationRegionFilter}
              onWarehouseChange={setDestinationFilter} onRegionChange={setDestinationRegionFilter} />
            {clearDocumentAction}
          </AdvancedFilterCard>
          <Card title="Danh sách lệnh điều chuyển kho" actions={documentActions(visibleRows, 'Danh sách lệnh điều chuyển kho')}>
            <QueryState query={docs}>{() => <SimpleTable paginate resetPageKey={filterPageKey} rows={visibleRows} onRowClick={w => { setSelected(w.document.id); setError(''); }} columns={[
              { header: 'Lệnh điều chuyển / ngày lập', width: '320px', cell: w => <div><b className="warehouse-pallet-code">{w.document.code}</b><div className="muted">{formatInstantDateTime(w.document.createdAt)}</div></div> },
              { header: 'Kho', width: '220px', cell: w => `${whName(w.document.warehouseId)}${w.document.destinationWarehouseId && w.document.destinationWarehouseId !== w.document.warehouseId ? ' → ' + whName(w.document.destinationWarehouseId) : ''}` },
              { header: 'Số thùng', width: '130px', cell: w => `${w.lines.reduce((s, l) => s + l.quantity, 0)} carton` },
              {
                header: 'Trạng thái', width: '150px', cell: w => w.document.status === 'Open' && w.pickingShortages?.some(shortage => !shortage.isRecovered)
                  ? 'Đang xử lý thiếu hàng' : filterStatuses[w.document.status] ?? statuses[w.document.status] ?? w.document.status
              },
            ]} empty="Không có chứng từ phù hợp." />}</QueryState>
          </Card>
        </>
      ) : null
    )}
    {selected && <QueryState query={docs}>{() => !active && <Card title="Không tìm thấy chứng từ"><p>Chứng từ không thuộc màn hình này hoặc ngoài phạm vi kho của bạn.</p><Link className="btn" to={screen.path}>Về danh sách</Link></Card>}</QueryState>}
    {active && d && <Card title={`${documentTypeLabel(d.kind, d.reason)} · ${d.code}`}>
      {d.kind === 'Receipt' ? <div className="pnk-summary-header">
        <div className="pnk-title-row">
          <div>
            <span className="badge" style={{ background: '#0284c7', color: '#fff', padding: '2px 8px', borderRadius: 4, fontSize: 12 }}>Phiếu Nhập Kho (PNK)</span>
            <h2 style={{ margin: '6px 0 0 0' }}>{d.code}</h2>
          </div>
          <div className="row-wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
            {factoryReceipt && !active?.originalFactoryReceiptId && <FactorySupplementAction key={d.id} id={d.id} version={d.version} />}
            <button className="btn btn-primary" onClick={() => void printLabels(false, true)}>In / Xuất PDF phiếu nhập kho</button>
          </div>
        </div>
        <div className="pnk-meta-grid">
          <div className="pnk-meta-item">
            <span className="muted">Nguồn nhập</span>
            <strong>{d.reason === 'Factory' ? 'Nhà máy sản xuất (Factory Dispatch)' : 'Luân chuyển từ kho khác'}</strong>
          </div>
          <div className="pnk-meta-item">
            <span className="muted">Kho tiếp nhận</span>
            <strong>{whName(d.warehouseId)}</strong>
          </div>
          <div className="pnk-meta-item">
            <span className="muted">Trạng thái ghi sổ</span>
            <strong style={{ color: d.status === 'Posted' ? '#166534' : '#b45309' }}>{statuses[d.status] ?? d.status}</strong>
          </div>
          <div className="pnk-meta-item">
            <span className="muted">Thời gian lập phiếu</span>
            <strong>{formatInstantDateTime(d.createdAt)}</strong>
          </div>
        </div>
      </div> : d.kind === 'Issue' ? <div className="pnk-summary-header">
        <div className="pnk-title-row">
          <div>
            <span className="badge" style={{ background: '#059669', color: '#fff', padding: '2px 8px', borderRadius: 4, fontSize: 12 }}>Phiếu Xuất Kho (PXK)</span>
            <h2 style={{ margin: '6px 0 0 0' }}>{d.code}</h2>
          </div>
          <button className="btn btn-primary" onClick={() => void printLabels(false, false, true)}>In / Xuất PDF phiếu xuất kho</button>
        </div>
        <div className="pnk-meta-grid">
          <div className="pnk-meta-item">
            <span className="muted">Loại xuất kho</span>
            <strong>{d.reason === 'Order' ? 'Xuất bán hàng (Bán lẻ / Đơn hàng)' : 'Xuất luân chuyển sang kho khác'}</strong>
          </div>
          <div className="pnk-meta-item">
            <span className="muted">Kho xuất hàng</span>
            <strong>{whName(d.warehouseId)}</strong>
          </div>
          <div className="pnk-meta-item">
            <span className="muted">Trạng thái ghi sổ</span>
            <strong style={{ color: d.status === 'Posted' ? '#166534' : '#b45309' }}>{statuses[d.status] ?? d.status}</strong>
          </div>
          <div className="pnk-meta-item">
            <span className="muted">Thời gian lập phiếu</span>
            <strong>{formatInstantDateTime(d.createdAt)}</strong>
          </div>
        </div>
      </div> : <p>{reasons[d.reason]} · {whName(d.warehouseId)}{d.destinationWarehouseId && d.destinationWarehouseId !== d.warehouseId ? ` → ${whName(d.destinationWarehouseId)}` : ''} · {statuses[d.status]} · {formatInstantDateTime(d.createdAt)}</p>}
      {(originalReceipt || supplementReceipts.length > 0) && <div className="row-wrap">
        <strong>{originalReceipt ? 'Phiếu nhập kho gốc' : 'Phiếu nhập bổ sung'}</strong>
        {(originalReceipt ? [originalReceipt] : supplementReceipts).map(receipt =>
          <Link key={receipt.id} className="btn btn-sm warehouse-document-code" to={warehouseDocumentPath(receipt)}>{receipt.code}</Link>)}
      </div>}
      {d.sourceDocumentId && <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 12px 0' }}>
        <span className="muted" style={{ fontWeight: 600 }}>Chứng từ nguồn (Lệnh gốc):</span>
        <button type="button" className="btn btn-sm warehouse-document-code" onClick={() => setSelected(d.sourceDocumentId!)} title="Bấm để xem chứng từ gốc ban đầu"><span>{docs.data?.find(w => w.document.id === d.sourceDocumentId)?.document.code ?? d.sourceDocumentId}</span></button>
      </div>}
      {d.note && <p className="muted" style={{ fontStyle: 'italic', margin: '4px 0 12px 0' }}>Ghi chú: {d.note}</p>}
      {d.reason === 'Factory' && d.kind === 'Receipt' && <div className="notice-banner" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '12px 16px', borderRadius: 8, marginBottom: 16 }}>
        <strong>Liên kết truy xuất nguồn gốc nhập kho:</strong>
        <p style={{ margin: '4px 0 0 0' }}>Lô sản xuất (BID), thùng carton (CID), phiếu nhập kho <b>{d.code}</b> và lô tồn FSCM.</p>
        <p style={{ margin: '4px 0 0 0', fontSize: 13, color: '#166534' }}>Chỉ thùng đạt được cộng vào tồn khả dụng. Kết quả kiểm đếm được gửi về nhà máy.</p>
      </div>}
      {d.reason === 'Transfer' && d.status === 'Cancelled' && <p role="status">Phiếu đã hủy và được lưu để tra cứu.</p>}
      {transferFailed && <p role="status" className="notice-banner">Giao luân chuyển thất bại. Chờ điều phối giao lại trước khi kiểm đếm.</p>}
      {d.reason === 'Transfer' && d.kind === 'Request' && d.status === 'Open' && <div className="notice-banner" style={{ background: '#fff7ed', border: '1px solid #fed7aa', padding: '12px 16px', borderRadius: 8, marginBottom: 16 }}>
        <strong>Lệnh điều chuyển kho do Quản trị viên lập:</strong>
        <p style={{ margin: '4px 0 0 0' }}>Kho gửi <b>{whName(d.warehouseId)}</b> chịu trách nhiệm xuất hàng đến kho nhận <b>{whName(d.destinationWarehouseId)}</b>. Thủ kho gửi bấm "Bắt đầu xuất luân chuyển & quét" để tạo phiếu xuất và quét từng thùng.</p>
      </div>}
      {d.reason === 'Transfer' && d.kind === 'Issue' && ['Open', 'Prepared'].includes(d.status) && <div className="notice-banner" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '12px 16px', borderRadius: 8, marginBottom: 16 }}>
        <strong>Phiếu xuất luân chuyển tại kho gửi:</strong>
        <p style={{ margin: '4px 0 0 0' }}>Thủ kho gửi quét mã thùng thực tế để đối chiếu. Sau khi quét đủ, bấm "Xác nhận xuất và ghi sổ PXK" để trừ tồn kho gửi và chuyển hàng đi.</p>
      </div>}
      {d.reason === 'Transfer' && d.kind === 'Issue' && d.status === 'Posted' && <div className="notice-banner" style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: '12px 16px', borderRadius: 8, marginBottom: 16 }}>
        <strong>Kho gửi đã xuất hàng thành công:</strong>
        <p style={{ margin: '4px 0 0 0' }}>Hàng đang trong quá trình luân chuyển đến kho nhận <b>{whName(d.destinationWarehouseId)}</b>. Thủ kho nhận sẽ mở phiếu nhập để kiểm đếm thực nhận.</p>
      </div>}
      {d.reason === 'Transfer' && d.kind === 'Receipt' && d.status === 'Open' && <div className="notice-banner" style={{ background: '#fdf4ff', border: '1px solid #f5d0fe', padding: '12px 16px', borderRadius: 8, marginBottom: 16 }}>
        <strong>Phiếu nhập luân chuyển tại kho nhận:</strong>
        <p style={{ margin: '4px 0 0 0' }}>Thủ kho nhận quét từng thùng carton thực tế khi hàng đến. Sau khi quét đủ và kiểm đếm, xác nhận nhập kho để ghi tăng tồn kho nhận.</p>
      </div>}
      {d.reason === 'Transfer' && d.kind === 'Receipt' && d.status === 'Posted' && <div className="notice-banner" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '12px 16px', borderRadius: 8, marginBottom: 16 }}>
        <strong>Đã hoàn tất nhập kho luân chuyển:</strong>
        <p style={{ margin: '4px 0 0 0' }}>Chỉ thùng đạt được cộng vào tồn kho <b>{whName(d.warehouseId)}</b>.</p>
      </div>}
      {d.kind !== 'Request' && hasOperation(user, 'api:WarehouseDocuments.ListDocumentQuarantine') &&
        <DocumentQuarantinePanel key={d.id} id={d.id} version={d.version} busy={busy}
          canResolve={user?.role === 'Admin' && hasOperation(user, 'api:WarehouseDocuments.ResolveDocumentQuarantine')}
          resolve={payload => act(`${base}/${d.id}/quarantine/resolve`, payload)} />}
      {d.reason !== 'Factory' && d.kind !== 'Receipt' && <><h3 style={{ marginBottom: 10 }}>Tổng hợp lấy hàng theo SKU / batch</h3>
        <SimpleTable rows={Object.values(active.lines.reduce<Record<string, { sku: string; batch: string; expiry: string; required: number; scanned: number }>>((result, line) => {
          const key = `${line.sku}:${line.batchCode ?? line.sourceLotCode}:${line.expirationDate}`;
          const row = result[key] ??= { sku: line.sku, batch: line.batchCode ?? line.sourceLotCode ?? 'Chờ nhập', expiry: line.expirationDate, required: 0, scanned: 0 };
          row.required += line.quantity; row.scanned += active.cartons.filter(c => c.lineId === line.id && c.scannedAt).length;
          return result;
        }, {})).sort((a, b) => a.expiry.localeCompare(b.expiry))} columns={[
          { header: 'SKU', cell: r => r.sku }, { header: 'Lô hàng cần lấy', cell: r => r.batch }, { header: 'HSD', cell: r => formatDate(r.expiry) },
          { header: 'Tổng thùng', cell: r => r.required }, { header: 'Đã quét', cell: r => r.scanned }, { header: 'Còn lấy', cell: r => r.required - r.scanned },
        ]} /></>}
      {transferToCancel?.id === d.id && <ConfirmDialog
        open
        danger
        title="Hủy phiếu luân chuyển"
        confirmLabel="Xác nhận hủy"
        message={<>Hủy chứng từ <b>{transferToCancel.code}</b> cùng các chứng từ luân chuyển liên quan và giải phóng tồn đã giữ. Nếu kho gửi đã soạn thùng, hãy xác nhận thùng đã được đưa về vị trí lưu kho.</>}
        onClose={() => setTransferToCancel(null)}
        onConfirm={async () => {
          setTransferToCancel(null);
          await act(`${base}/${transferToCancel.id}/cancel`, { expectedVersion: transferToCancel.version });
        }}
      />}
      {active.lines.length > 0 && !(d.kind === 'Receipt' && ['Transfer', 'Factory'].includes(d.reason)) && <SimpleTable paginate rows={active.lines} columns={[
        // Receipts are not tied to sales orders: the "Đơn hàng" column only applies to issue documents.
        ...(d.kind === 'Receipt' ? [] : [{ header: 'Đơn hàng', cell: (l: typeof active.lines[number]) => l.orderCode ?? '—' }]),
        { header: 'SKU / sản phẩm', cell: l => `${l.sku} · ${l.productName}` },
        { header: 'Mã tồn / lô hàng nhà máy', cell: l => [l.batchCode, l.sourceLotCode].filter(Boolean).join(' · ') || 'Chờ nhập' }, { header: 'HSD', cell: l => formatDate(l.expirationDate) },
        { header: 'Số thùng', cell: l => l.quantity }, { header: d.reason === 'Factory' ? 'Đã ghi nhận' : 'Đã quét', cell: l => active.cartons.filter(c => c.lineId === l.id && c.scannedAt).length },
      ]} />}
      {(d.kind === 'Picking' || d.kind === 'Issue') && d.reason === 'Order' && <PickingShortagesPanel key={`${d.id}:${d.version}`}
        lines={active.lines.map(line => ({ ...line, remaining: line.quantity - active.cartons.filter(c => c.lineId === line.id && c.scannedAt).length }))}
        shortages={active.pickingShortages ?? []}
        editable={d.status === 'Open' && hasOperation(user, 'api:WarehouseDocuments.ReportPickingShortage')}
        canAcknowledge={hasOperation(user, 'api:WarehouseDocuments.AcknowledgePickingShortage')}
        busy={busy}
        onReport={(lineId, quantity, reason) => act(`${base}/${d.id}/picking-shortages`, { lineId, quantity, reason, expectedVersion: d.version })}
        onAcknowledge={(id, recoveryDecision, recoveryNote) => act(`${base}/${d.id}/picking-shortages/${id}/acknowledge`, { recoveryDecision, recoveryNote, expectedVersion: d.version })}
      />}
      {d.kind !== 'Request' && <>
        {d.reason === 'Factory' && <>
          <p>Kho nhận cố định: <b>{whName(d.warehouseId)}</b> · Theo chỉ định của nhà máy.</p>
          <FactoryCartonReceiving key={d.id + legacyPalletOf(d.id)}
            initialCode={legacyPalletOf(d.id)}
            documentId={d.id} version={d.version} receivedCount={active.cartons.length} editable={d.status === 'Open'} />
        </>}
        {(d.kind === 'Picking' || d.kind === 'Issue') && d.status === 'Open' && active.lines.some(l => !l.sourceLotCode?.startsWith('BID-')) && <div className="row-wrap" style={{ gap: 12 }}><button className="btn" disabled={busy} onClick={() => void act(`${base}/${d.id}/prepare-cartons`)}>Chuẩn bị nhãn một thùng cho hàng tồn</button><button className="btn" onClick={() => void printLabels(true)}>Mở nhãn hàng tồn để in</button><span className="muted">Dán nhãn mới lên từng thùng; nhãn gộp cũ sau khi tách sẽ hết hiệu lực.</span></div>}
        {transferReceipt && <TransferReceipt key={d.id} cartons={active.cartons} posted={d.status === 'Posted'} busy={busy}
          supplements={active.transferSupplements ?? undefined}
          editable={!transferFailed && d.status === 'Open' && hasOperation(user, 'api:WarehouseDocuments.Post')
            && (user?.role === 'Admin' || !!user?.scope?.warehouseIds.includes(d.warehouseId))}
          canSupplement={!transferFailed && (d.status === 'Open' || d.status === 'Posted') && hasOperation(user, 'api:WarehouseDocuments.Post')
            && (user?.role === 'Admin' || !!user?.scope?.warehouseIds.includes(d.warehouseId))}
          sku={carton => active.lines.find(line => line.id === carton.lineId)?.sku}
          scan={code => act(`${base}/${d.id}/scans`, { cartonId: code.trim(), expectedVersion: d.version })}
          post={cartonExceptions => act(`${base}/${d.id}/post`, { expectedVersion: d.version, cartonExceptions })}
          postSupplement={transferSupplement => act(`${base}/${d.id}/post`, { expectedVersion: d.version, transferSupplement })} />}
        {d.reason !== 'Factory' && d.kind !== 'Receipt' && (d.status === 'Open' || d.status === 'Prepared') && <section className="warehouse-carton-scanner"><h3>Quét thùng xuất kho</h3><CartonCamera target="thùng" disabled={busy || d.status !== 'Open'} onScan={async code => { if (code.trim()) await act(`${base}/${d.id}/scans`, { cartonId: code.trim(), expectedVersion: d.version }); }} /><form onSubmit={e => { e.preventDefault(); if (scan.trim()) void act(`${base}/${d.id}/scans`, { cartonId: scan.trim(), expectedVersion: d.version }); }} className="row-wrap" style={{ gap: 12, margin: '14px 0' }}>
          <FormField label="Mã thùng / QR"><Input ref={scanInput} autoComplete="off" value={scan} onChange={e => setScan(e.target.value)} placeholder="Nhập mã hoặc quét bằng máy đọc QR" disabled={busy || d.status !== 'Open'} /></FormField>
          <button className="btn" disabled={busy || !scan.trim() || d.status !== 'Open'}>Ghi nhận thùng</button>
          <button type="button" className="btn btn-primary" disabled={busy || active.cartons.length === 0 || active.cartons.filter(c => c.scannedAt).length !== active.lines.reduce((s, l) => s + l.quantity, 0)} onClick={() => void act(`${base}/${d.id}/post`, { expectedVersion: d.version })}>Xác nhận xuất và ghi sổ PXK</button>
        </form></section>}
        {cartonEdit?.documentId === d.id && (d.kind === 'Picking' || d.kind === 'Issue') && ['Open', 'Prepared'].includes(d.status) && <form aria-label="Sửa thùng đang soạn" onSubmit={e => {
          e.preventDefault();
          if (!cartonEdit.reason.trim() || cartonEdit.replace && !cartonEdit.replacementCode.trim() ||
            cartonEdit.quarantineLocation !== undefined && !cartonEdit.quarantineLocation.trim()) return;
          void act(`${base}/${d.id}/remove-carton`, {
            cartonCode: cartonEdit.cartonCode, reason: cartonEdit.reason.trim(), expectedVersion: d.version,
            ...(cartonEdit.replace ? { replacementCode: cartonEdit.replacementCode.trim() } : {}),
            ...(cartonEdit.quarantineLocation !== undefined ? { quarantineLocation: cartonEdit.quarantineLocation.trim() } : {})
          });
        }}>
          <p>{cartonEdit.quarantineLocation !== undefined ? 'Cách ly' : cartonEdit.replace ? 'Đổi' : 'Bỏ'} thùng: {cartonEdit.cartonCode}</p>
          {cartonEdit.replace && <label>CID thay thế cùng lô hàng <input required disabled={busy} value={cartonEdit.replacementCode} onChange={e => setCartonEdit({ ...cartonEdit, replacementCode: e.target.value })} /></label>}
          {cartonEdit.quarantineLocation !== undefined && <label>Vị trí cách ly <input required maxLength={100} disabled={busy}
            value={cartonEdit.quarantineLocation} onChange={e => setCartonEdit({ ...cartonEdit, quarantineLocation: e.target.value })} /></label>}
          <label>Lý do sửa thùng <input required maxLength={300} disabled={busy} value={cartonEdit.reason} onChange={e => setCartonEdit({ ...cartonEdit, reason: e.target.value })} /></label>
          <button className="btn" disabled={busy}>Xác nhận sửa thùng</button>
          <button className="btn" type="button" disabled={busy} onClick={() => setCartonEdit(null)}>Hủy sửa thùng</button>
        </form>}
        {!transferReceipt && (d.reason !== 'Factory' || active.cartons.length > 0) && <>
        {d.reason !== 'Factory' && d.kind !== 'Receipt' && <hr style={{ border: 0, borderTop: '1px solid var(--c-border)', margin: '24px 0', width: '100%' }} />}
        <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 className={d.kind === 'Receipt' ? 'pallet-receiving-history' : undefined} style={{ margin: 0 }}>{d.kind === 'Receipt' ? 'Thùng đã ghi nhận trên phiếu' : 'Danh sách thùng'}</h3>
          {active.cartons.length > 0 && d.reason !== 'Factory' && d.kind !== 'Receipt' && <Button onClick={() => void printLabels()}>In QR</Button>}
        </div><SimpleTable paginate rows={d.kind === 'Receipt' ? active.cartons.filter(c => c.scannedAt) : active.cartons} columns={[
          { header: 'Mã thùng / QR', cell: c => c.cartonId },
          ...(d.kind === 'Receipt' ? [] : [{
            header: 'Sửa khi đang soạn', cell: (c: Carton) => (d.kind === 'Picking' || d.kind === 'Issue') && ['Open', 'Prepared'].includes(d.status) ? <div className="row-wrap">
              <button className="btn btn-sm" disabled={busy} onClick={() => setCartonEdit({ documentId: d.id, cartonCode: c.cartonId, replace: false, replacementCode: '', reason: '' })}>Trả thùng đạt về kệ</button>
              <button className="btn btn-sm" disabled={busy} onClick={() => setCartonEdit({ documentId: d.id, cartonCode: c.cartonId, replace: true, replacementCode: '', reason: '' })}>Đổi thùng đạt</button>
              <button className="btn btn-sm" disabled={busy} onClick={() => setCartonEdit({ documentId: d.id, cartonCode: c.cartonId, replace: false, replacementCode: '', reason: '', quarantineLocation: '' })}>Cách ly thùng hỏng</button>
            </div> : 'Đã khóa / không áp dụng'
          }]), { header: 'SKU', cell: c => active.lines.find(l => l.id === c.lineId)?.sku },
          { header: 'Quét lúc', cell: c => c.scannedAt ? formatInstantDateTime(c.scannedAt) : 'Chờ quét' },
        ]} /></>}
      </>}
    </Card>}
  </>;
}
