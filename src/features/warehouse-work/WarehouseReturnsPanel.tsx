import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Card, Chip, ConfirmDialog, Fields, Input, Modal, PageHeader, QueryState, Select, SimpleTable, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { sortByDate } from '@/shared/lib/dateSort';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { useWarehouseListFilters, WarehouseListFilters } from '@/features/warehouses/components/WarehouseListFilters';
import { warehouseReturnsApi, type ReplacementIssue, type WarehouseReturn } from './returns';
import { useReceivingReasonOptions, useDisposalReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { ReasonSelect } from './ReasonSelect';
import { ReturnReceiptHistory } from './ReturnReceiptHistory';
import { CloseCollectionDialog, CollectionClosureNote } from './CloseCollectionDialog';
import { complaintApi } from '@/features/complaints/api';
import { receiptCartonColumns } from './receiptCartons';

const dispositions = [
  { value: 'Accepted', label: 'Đạt, nhập tồn' },
  { value: 'Quarantined', label: 'Cách ly' },
  { value: 'Missing', label: 'Thiếu' },
];

export function ReplacementIssuesPanel() {
  const { user } = useAuth();
  const mayList = hasOperation(user, 'api:WarehouseDocuments.ListReplacementIssues');
  const maySave = hasOperation(user, 'api:WarehouseDocuments.SaveReplacementPicking');
  const mayIssue = hasOperation(user, 'api:WarehouseDocuments.IssueReplacement');
  const query = useQuery({ queryKey: ['replacement-issues'], queryFn: warehouseReturnsApi.replacementIssues, enabled: mayList });
  const [selected, setSelected] = useState('');
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const statusOptions = [{ value: 'pending', label: 'Chưa soạn' }, { value: 'picking', label: 'Đã lưu hàng soạn' }];
  const filters = useWarehouseListFilters('replacement-issues', warehouses, statusOptions);
  const rows = sortByDate((query.data ?? []).filter(row => filters.matchesWarehouse(row.warehouseId) &&
    (!filters.status || (row.pickedCartons.length ? 'picking' : 'pending') === filters.status) &&
    [row.orderCode, row.sku].join(' ').toLocaleLowerCase('vi').includes(filters.search.trim().toLocaleLowerCase('vi'))),
    row => row.createdAt ?? '', filters.date);
  if (!mayList) return null;
  const candidate = query.data?.find(row => row.claimId === selected);
  return <><WarehouseListFilters filters={filters} warehouses={warehouses} statusOptions={statusOptions} warehouseLabel="Kho xuất"
    searchPlaceholder="Tìm mã đơn hàng hoặc SKU…" /><Card title="Hàng thay thế chờ soạn" actions={<div className="row-wrap">
      <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
      <ListExcelButton title="Hàng thay thế chờ soạn" disabled={query.isFetching || !query.data?.length}
      headers={['Đơn hàng', 'SKU', 'Số thùng']} rows={() => (query.data ?? []).map(r => [r.orderCode, r.sku, r.outstandingQuantity])} />
    </div>}>
    {query.isError && <Callout tone="danger">{errorMessage(query.error)}</Callout>}
    {query.isPending && <p>Đang tải danh sách…</p>}
    {query.data?.length === 0 && <p>Chưa có yêu cầu giao bù hoặc đổi hàng chờ soạn.</p>}
    <SimpleTable paginate resetPageKey={filters.resetPageKey} rows={rows} onRowClick={row => setSelected(row.claimId)}
      empty="Không có yêu cầu thay thế phù hợp." columns={[
        { header: 'Đơn hàng', cell: row => row.orderId ? <Link to={`/orders/${row.orderId}`}>{row.orderCode}</Link> : row.orderCode },
        { header: 'SKU', cell: row => row.sku },
        { header: 'Kho', cell: row => { const warehouse = warehouses.find(item => item.id === row.warehouseId); return warehouse?.name ?? 'Chưa xác định kho'; } },
        { header: 'Số thùng cần soạn', cell: row => row.outstandingQuantity },
        { header: 'Đã soạn', cell: row => row.pickedCartons.reduce((sum, carton) => sum + carton.quantity, 0) },
        { header: 'Trạng thái', cell: row => row.pickedCartons.length ? 'Đã lưu hàng soạn' : 'Chưa soạn' },
      ]} />
    {candidate && <Modal open title={`Soạn hàng thay thế · ${candidate.orderCode}`} width={1000} onClose={() => setSelected('')}>
      <ReplacementPickingForm key={candidate.claimId} candidate={candidate}
        maySave={maySave} mayIssue={mayIssue} onComplete={() => setSelected('')} />
    </Modal>}
  </Card></>;
}

function ReplacementPickingForm({ candidate, maySave, mayIssue, onComplete }: {
  candidate: ReplacementIssue; maySave: boolean; mayIssue: boolean; onComplete: () => void;
}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<{ codes: string; version: number }>();
  const [confirmation, setConfirmation] = useState<{ codes: string[]; quantity: number; outstanding: number; version: number }>();
  const save = useApiMutation(warehouseReturnsApi.saveReplacementPicking, {
    success: 'Đã lưu hàng soạn.',
    onSuccess: saved => {
      client.setQueryData<ReplacementIssue[]>(['replacement-issues'], rows => rows?.map(row =>
        row.claimId === candidate.claimId && row.pickingVersion <= saved.pickingVersion ? { ...row, ...saved } : row));
      setDraft(undefined);
    },
  });
  const issue = useApiMutation(warehouseReturnsApi.issueReplacement, { success: result => `Đã tạo phiếu giao ${result.shipmentCode} chờ điều phối.` });
  const picked = candidate.pickedCartons;
  const quantity = picked.reduce((sum, item) => sum + item.quantity, 0);
  const savedCodes = picked.map(item => item.qrCode).join('\n');
  const codes = draft?.codes ?? savedCodes;
  const busy = save.isPending || issue.isPending;
  return <>
    <p>Đã lưu {quantity} / {candidate.outstandingQuantity} thùng cần soạn.</p>
    <SimpleTable rows={picked} empty="Chưa lưu tem thùng nào." columns={[
      { header: 'Tem thùng đã soạn', cell: item => item.qrCode },
      { header: 'Số thùng', cell: item => item.quantity },
    ]} />
    {maySave && <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (draft) save.mutate({
        claimId: candidate.claimId, version: draft.version, qrCodes: draft.codes.trim().split(/[\s,;]+/).filter(Boolean),
      });
    }}>
      <label className="lbl">Danh sách mã QR thùng thay thế
        <TextArea rows={3} value={codes} disabled={busy} placeholder="Quét hoặc nhập mỗi mã trên một dòng"
          onChange={event => {
            const value = event.target.value;
            setDraft(value === savedCodes ? undefined : { codes: value, version: draft?.version ?? candidate.pickingVersion });
          }} /></label>
      <div className="row-wrap">
        <Button type="submit" disabled={!draft || busy} loading={save.isPending}>Lưu hàng soạn</Button>
        {draft && <Button type="button" disabled={busy} onClick={() => {
          setDraft(undefined);
          void client.invalidateQueries({ queryKey: ['replacement-issues'] });
        }}>Bỏ thay đổi</Button>}
      </div>
    </form>}
    {mayIssue && <div><Button variant="primary" disabled={!!draft || !quantity || busy}
      onClick={() => setConfirmation({ codes: picked.map(item => item.qrCode), quantity, outstanding: candidate.outstandingQuantity, version: candidate.version })}>
      Xác nhận soạn xong
    </Button></div>}
    {confirmation && <ConfirmDialog open title="Xác nhận soạn xong hàng thay thế" confirmLabel="Tạo phiếu giao"
      onClose={() => { if (!issue.isPending) setConfirmation(undefined); }}
      message={`Tạo phiếu giao cho ${confirmation.quantity} thùng đã soạn. ${confirmation.quantity < confirmation.outstanding
        ? `Còn ${confirmation.outstanding - confirmation.quantity} thùng cần soạn cho lượt sau.` : 'Điều phối sẽ gán xe và tài xế.'}`}
      onConfirm={async () => {
        try {
          await issue.mutateAsync({ claimId: candidate.claimId, version: confirmation.version, qrCodes: confirmation.codes });
          onComplete();
        } catch { /* The mutation shows the server error. */ }
      }} />}
  </>;
}

export function RedeliveryIssuesPanel() {
  const { user } = useAuth();
  const mayList = hasOperation(user, 'api:WarehouseDocuments.ListRedeliveryIssues');
  const mayIssue = hasOperation(user, 'api:WarehouseDocuments.IssueRedelivery');
  const query = useQuery({ queryKey: ['redelivery-issues'], queryFn: warehouseReturnsApi.redeliveryIssues, enabled: mayList });
  const [selected, setSelected] = useState('');
  const [codes, setCodes] = useState('');
  const issue = useApiMutation(warehouseReturnsApi.issueRedelivery, { success: result => `Đã tạo phiếu giao lại ${result.shipmentCode}.` });
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const statusOptions = [
    { value: 'failed', label: 'Giao thất bại' },
    { value: 'partial', label: 'Giao thiếu' },
  ];
  const filters = useWarehouseListFilters('redelivery-issues', warehouses, statusOptions);
  if (!mayList) return null;
  const term = filters.search.trim().toLocaleLowerCase('vi');
  const rows = sortByDate((query.data ?? []).filter(row =>
    (!filters.status || (row.partiallyDelivered ? 'partial' : 'failed') === filters.status) &&
    filters.matchesWarehouse(row.warehouseId) &&
    [row.orderCode, row.shipmentCode].some(code => code.toLocaleLowerCase('vi').includes(term))),
  row => row.createdAt, filters.date);
  const candidate = rows.find(row => row.shipmentId === selected);
  return <>
    <WarehouseListFilters filters={filters} warehouses={warehouses} statusOptions={statusOptions}
      searchPlaceholder="Mã đơn hoặc phiếu giao gốc" warehouseLabel="Kho xuất" />
    <Card title="Hàng chờ xuất giao lại" actions={<div className="row-wrap">
      <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
      <ListExcelButton title="Hàng chờ xuất giao lại" disabled={query.isFetching || !rows.length}
      headers={['Đơn hàng', 'Phiếu giao', 'Kho', 'Số thùng']} rows={() => rows.map(r => [r.orderCode, r.shipmentCode, r.warehouseCode, r.outstandingQuantity])} />
    </div>}>
      {query.isError && <Callout tone="danger">{errorMessage(query.error)}</Callout>}
      {query.isPending && <p>Đang tải danh sách…</p>}
      {query.data?.length === 0 && <p>Chưa có đơn chờ xuất giao lại.</p>}
      {!!query.data?.length && !rows.length && <p>Không có đơn chờ xuất giao lại phù hợp với bộ lọc.</p>}
      {!!rows.length && <div className="stack">
        <label>Phần giao gốc <Select value={candidate?.shipmentId ?? ''} placeholder="Chọn phần giao"
          options={rows.map(row => ({ value: row.shipmentId,
            label: `${row.orderCode} · ${filters.warehousesById.get(row.warehouseId)?.name ?? row.warehouseCode} · ${row.shipmentCode} · còn ${row.outstandingQuantity} thùng` }))}
          onChange={event => { setSelected(event.target.value); setCodes(''); }} /></label>
        {candidate && mayIssue && <>
          <label>Tem thùng xuất giao lại <TextArea rows={3} value={codes} onChange={event => setCodes(event.target.value)} /></label>
          <Button loading={issue.isPending} disabled={!codes.trim()} onClick={() => issue.mutate({
            id: candidate.shipmentId, version: candidate.version, qrCodes: codes.trim().split(/[\s,;]+/),
          }, { onSuccess: () => { setSelected(''); setCodes(''); } })}>Xác nhận xuất giao lại</Button>
        </>}
      </div>}
    </Card>
  </>;
}

const isWaiting = (receipt: WarehouseReturn) => receipt.status === 'AwaitingSupplement';
const isPosted = (receipt: WarehouseReturn) => receipt.status === 'Posted' || isWaiting(receipt);
/** Cartons nobody has brought back yet, after every supplement. */
const remainingCount = (receipt: WarehouseReturn) => Math.max(0, receipt.expectedQuantity - receipt.receivedQuantity);

/** Cartons counted on this receipt only; the Backend total of an original also includes its supplements. */
function receivedCount(receipt: WarehouseReturn) {
  if (isPosted(receipt)) return receipt.receivedQuantity - receipt.supplements.reduce((sum, row) => sum + row.receivedQuantity, 0);
  return receipt.cartons
    .filter(row => ['Accepted', 'Quarantined', 'Disposed', 'Released'].includes(row.disposition ?? ''))
    .reduce((sum, row) => sum + (row.inspectedQuantity ?? row.quantity), 0);
}

function returnCartonCounts(receipt: WarehouseReturn) {
  const received = receivedCount(receipt);
  const damaged = receipt.cartons.reduce((sum, row) => sum +
    (['Quarantined', 'Disposed', 'Released'].includes(row.disposition ?? '')
      ? row.inspectedQuantity ?? row.quantity : row.quarantineQuantity ?? 0), 0);
  const missing = isPosted(receipt) ? Math.max(0, receipt.expectedQuantity - received)
    : receipt.cartons.filter(row => row.disposition === 'Missing').reduce((sum, row) => sum + row.quantity, 0);
  return { expected: receipt.expectedQuantity, received, missing, damaged };
}

function returnSourceLabel(receipt: WarehouseReturn) {
  return receipt.sourceKind === 'Delivery' ? 'Giao không thành công' : 'Trả hoặc thu hồi';
}

function returnStatus(receipt: WarehouseReturn) {
  if (isWaiting(receipt)) return <Chip tone="warn">Chờ nhận bổ sung {remainingCount(receipt)} thùng</Chip>;
  if (receipt.closure) return <Chip>Đã chốt thu hồi, thiếu {remainingCount(receipt)} thùng</Chip>;
  const posted = receipt.status === 'Posted';
  return <Chip tone={posted ? 'ok' : 'warn'}>{posted ? 'Đã ghi sổ' : 'Chờ kiểm đếm'}</Chip>;
}

export function WarehouseReturnsPanel({ basePath, receiptId, warehouseName, showHistory }: {
  basePath: string;
  receiptId: string;
  warehouseName: (id: string) => string;
  showHistory: boolean;
}) {
  const { user } = useAuth();
  const history = useHistory();
  const { search } = useLocation();
  const canList = hasOperation(user, 'api:WarehouseDocuments.ListReturns');
  const mayInspect = hasOperation(user, 'api:WarehouseDocuments.InspectReturn');
  const mayPost = hasOperation(user, 'api:WarehouseDocuments.PostReturn');
  const mayDispose = hasOperation(user, 'api:WarehouseDocuments.DisposeReturn');
  const maySupplement = mayPost && hasOperation(user, 'api:WarehouseDocuments.OpenReturnSupplement');
  const query = useQuery({ queryKey: ['warehouse-returns'], queryFn: warehouseReturnsApi.list, enabled: canList });
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const filters = useWarehouseListFilters(showHistory ? 'return-history' : 'return-requests', warehouses);
  const returnQuery = (posted: boolean) => {
    const params = new URLSearchParams(search);
    params.set('source', 'Return');
    params.set('tab', posted ? 'history' : 'todo');
    return '?' + params.toString();
  };
  const receiptPath = (id: string, posted: boolean) => `${basePath}/${encodeURIComponent(id)}${returnQuery(posted)}`;
  const detailPath = (receipt: WarehouseReturn) => receiptPath(receipt.id, receipt.status === 'Posted');
  if (receiptId) {
    const receipt = canList ? query.data?.find(row => row.id === receiptId) : undefined;
    const original = receipt?.original;
    return <>
      <PageHeader title={!receipt ? 'Chi tiết phiếu nhập trả' : original ? `Phiếu nhận bổ sung · ${receipt.code}` : `Chi tiết phiếu nhập trả · ${receipt.code}`}
        back={canList ? basePath + returnQuery(receipt ? receipt.status === 'Posted' : showHistory) : basePath} chips={receipt && returnStatus(receipt)}
        subtitle={receipt && (original
          ? <>{warehouseName(receipt.warehouseId)} · Bổ sung lần {original.number} cho phiếu gốc <Link to={receiptPath(original.receiptId, query.data?.find(row => row.id === original.receiptId)?.status === 'Posted')}>{original.code}</Link></>
          : `${warehouseName(receipt.warehouseId)} · ${returnSourceLabel(receipt)}`)} />
      {!canList ? <Callout tone="warn">Bạn không có quyền xem phiếu nhập trả.</Callout>
        : <QueryState query={query}>{receipts => receipt
          ? <>
              {(isWaiting(receipt) || receipt.supplements.length > 0 || receipt.closure) && <ReturnCollection receipt={receipt} receipts={receipts}
                receiptPath={receiptPath} mayInspect={mayInspect} mayPost={mayPost} maySupplement={maySupplement} mayClose={user?.role === 'Admin'} />}
              <Card title={isPosted(receipt) ? 'Chi tiết từng thùng' : 'Kiểm đếm hàng về'}>
                <ReturnInspection key={receipt.id} receipt={receipt} receipts={receipts}
                  mayInspect={mayInspect} mayPost={mayPost} mayDispose={mayDispose} />
              </Card>
            </>
          : <Callout tone="warn">Không tìm thấy phiếu nhập trả trong phạm vi kho của bạn.</Callout>}
        </QueryState>}
    </>;
  }

  const relatedLink = (id: string, code: string, posted: boolean) => <Link key={id}
    to={receiptPath(id, posted)} onClick={event => event.stopPropagation()}>{code}</Link>;
  const sourceCell = (receipt: WarehouseReturn, receipts: WarehouseReturn[]) => receipt.original
    ? <>Bổ sung lần {receipt.original.number} cho {relatedLink(receipt.original.receiptId, receipt.original.code,
        receipts.find(row => row.id === receipt.original?.receiptId)?.status === 'Posted')}</>
    : <>{returnSourceLabel(receipt)}{receipt.supplements.map(row =>
        <div key={row.receiptId}>Bổ sung lần {row.number}: {relatedLink(row.receiptId, row.code, row.status === 'Posted')}</div>)}</>;
  const term = filters.search.trim().toLocaleLowerCase('vi');
  const visibleReceipts = (receipts: WarehouseReturn[]) => sortByDate(receipts.filter(receipt =>
    (receipt.status === 'Posted') === showHistory &&
    filters.matchesWarehouse(receipt.warehouseId) &&
    [receipt.code, receipt.original?.code, ...receipt.supplements.map(row => row.code)]
      .some(code => code?.toLocaleLowerCase('vi').includes(term))),
  receipt => showHistory ? receipt.firstPostedAt ?? receipt.postedAt ?? receipt.createdAt : receipt.createdAt, filters.date);
  return <>
    <WarehouseListFilters filters={filters} warehouses={warehouses}
      searchPlaceholder="Mã phiếu nhập trả" warehouseLabel="Kho nhận" />
    <Card title={showHistory ? 'Lịch sử nhập trả' : 'Yêu cầu nhập trả'} actions={<div className="row-wrap">
      <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
      <ListExcelButton title={showHistory ? 'Lịch sử nhập trả' : 'Yêu cầu nhập trả'} disabled={query.isFetching || !visibleReceipts(query.data ?? []).length}
      headers={['Mã phiếu', 'Kho', 'Nguồn hàng', 'Dự kiến', 'Đã nhận', 'Thiếu', 'Hỏng', 'Thời điểm ghi sổ']}
      rows={() => visibleReceipts(query.data ?? []).map(r => {
        const counts = returnCartonCounts(r);
        return [r.code, warehouseName(r.warehouseId), returnSourceLabel(r), counts.expected, counts.received, counts.missing, counts.damaged, formatInstantDateTime(r.postedAt)];
      })} />
    </div>}>
      <QueryState query={query}>{receipts => <SimpleTable
        rows={visibleReceipts(receipts)} resetPageKey={filters.resetPageKey}
        empty={showHistory ? 'Chưa có phiếu nhập trả đã ghi sổ.' : 'Chưa có yêu cầu nhập trả.'}
        onRowClick={receipt => history.push(detailPath(receipt))}
        columns={[
          { header: 'Mã phiếu', cell: receipt => <b className="warehouse-document-code">{receipt.code}</b> },
          { header: 'Kho nhận', cell: receipt => warehouseName(receipt.warehouseId) },
          { header: 'Nguồn hàng về', cell: receipt => sourceCell(receipt, receipts) },
          ...receiptCartonColumns<WarehouseReturn>(returnCartonCounts, 'Trong đó hỏng'),
          { header: 'Trạng thái', cell: returnStatus },
          ...(showHistory ? [{ header: 'Thời điểm ghi sổ', cell: (receipt: WarehouseReturn) => formatInstantDateTime(receipt.firstPostedAt ?? receipt.postedAt) }] : []),
          { header: 'Thao tác', cell: receipt => <Link className="btn btn-sm" to={detailPath(receipt)}
            onClick={event => event.stopPropagation()}>Xem chi tiết</Link> },
        ]}
      />}</QueryState>
    </Card>
  </>;
}

function ReturnCollection({ receipt, receipts, receiptPath, mayInspect, mayPost, maySupplement, mayClose }: {
  receipt: WarehouseReturn; receipts: WarehouseReturn[]; receiptPath: (id: string, posted: boolean) => string;
  mayInspect: boolean; mayPost: boolean; maySupplement: boolean; mayClose: boolean;
}) {
  const [opened, setOpened] = useState<WarehouseReturn>();
  const open = useApiMutation(warehouseReturnsApi.openSupplement, { notify: false, onSuccess: setOpened });
  const pending = receipt.supplements.find(row => row.status !== 'Posted');
  const latest = opened && receipts.find(row => row.id === opened.id);
  const supplement = latest && latest.version >= opened.version ? latest : opened;
  const remaining = remainingCount(receipt);
  const [closing, setClosing] = useState(false);
  const requests = useQuery({ queryKey: ['complaints', 'list'], queryFn: complaintApi.list, enabled: mayClose && isWaiting(receipt) });
  const request = requests.data?.find(row => row.id === receipt.sourceId);
  return <>
    <Card title="Thu hồi và nhận bổ sung" actions={isWaiting(receipt) && <>
      {maySupplement && <Button variant="primary" loading={open.isPending} onClick={() => open.mutate(receipt)}>
        {pending ? 'Tiếp tục nhận bổ sung' : 'Nhận bổ sung hàng thu hồi'}
      </Button>}
      {mayClose && <Button loading={requests.isLoading} disabled={!request} onClick={() => setClosing(true)}>Chốt thu hồi</Button>}
    </>}>
      <div className="stack">
        {isWaiting(receipt)
          ? <Callout tone="warn">Còn {remaining} thùng chờ nhận bổ sung. Yêu cầu chỉ được xử lý tiếp khi kho nhận đủ hàng hoặc quản trị viên chốt thu hồi.</Callout>
          : remaining === 0 && <Callout tone="ok">Phần còn thiếu của phiếu này đã được nhận đủ qua phiếu bổ sung.</Callout>}
        <CollectionClosureNote receipt={receipt} />
        {requests.isError && <Callout tone="danger">Không tải được yêu cầu của phiếu này nên chưa chốt thu hồi được: {errorMessage(requests.error)} <Button size="sm" onClick={() => { void requests.refetch(); }}>Thử lại</Button></Callout>}
        {open.isError && <Callout tone="danger">Không mở được phiếu nhận bổ sung: {errorMessage(open.error)}</Callout>}
        {receipt.supplements.length > 0 && <ReturnReceiptHistory receipt={receipt} receiptPath={receiptPath} supplementsOnly />}
      </div>
    </Card>
    {closing && request && isWaiting(receipt) && <CloseCollectionDialog receipt={receipt} onClose={() => setClosing(false)}
      settlement={{ replacement: request.resolutionType === 'Replacement', unbilled: request.approvedSettlementMethod === 'None', amount: request.adjustmentAmount }} />}
    {supplement && <Modal open width={960} title="Nhận bổ sung hàng thu hồi" onClose={() => setOpened(undefined)}
      subtitle={`${supplement.code} · Bổ sung lần ${supplement.original?.number ?? ''} cho phiếu gốc ${receipt.code}`}>
      <ReturnInspection receipt={supplement} receipts={receipts}
        mayInspect={mayInspect} mayPost={mayPost} mayDispose={false} onPosted={() => setOpened(undefined)} />
    </Modal>}
  </>;
}

function ReturnInspection({ receipt, receipts, mayInspect, mayPost, mayDispose, onPosted }: {
  receipt: WarehouseReturn; receipts: WarehouseReturn[];
  mayInspect: boolean; mayPost: boolean; mayDispose: boolean; onPosted?: () => void;
}) {
  const [qrCode, setQrCode] = useState('');
  const [disposition, setDisposition] = useState('Accepted');
  const [note, setNote] = useState('');
  const [location, setLocation] = useState('');
  const [actual, setActual] = useState('');
  const [quarantine, setQuarantine] = useState('');
  const supplement = receipt.sourceKind === 'ClaimSupplement';
  const partial = receipt.sourceKind === 'Claim' || supplement;
  const mixed = disposition === 'Accepted' && Number(quarantine) > 0;
  const [chosenReason, setDiscrepancyReason] = useState<string>();
  const [disposeCode, setDisposeCode] = useState('');
  const [disposeReason, setDisposeReason] = useState('');
  const [quarantineDecision, setQuarantineDecision] = useState('Dispose');
  const inspect = useApiMutation(warehouseReturnsApi.inspect, { success: 'Đã lưu kết quả kiểm đếm.' });
  const post = useApiMutation(warehouseReturnsApi.post, { success: supplement ? 'Đã ghi sổ phiếu bổ sung.' : 'Đã ghi sổ hàng về.', onSuccess: onPosted });
  const dispose = useApiMutation(warehouseReturnsApi.dispose, { success: 'Đã ghi nhận xử lý hàng cách ly.' });
  const counted = receivedCount(receipt);
  const missing = Math.max(0, receipt.expectedQuantity - counted);
  const reasons = useReceivingReasonOptions(true);
  const original = receipts.find(row => row.id === receipt.original?.receiptId);
  const previousReason = original?.supplements.filter(row => row.status === 'Posted').pop()?.discrepancyReason ?? original?.discrepancyReason ?? '';
  const discrepancyReason = chosenReason ??
    (reasons.data?.discrepancyReasons.some(item => item.enabled && item.label === previousReason) ? previousReason : '');
  const disposalReasons = useDisposalReasonOptions(mayDispose, true);
  const quarantined = receipt.cartons.filter(row => row.disposition === 'Quarantined');
  return <div className="stack">
    {isPosted(receipt) ? <Fields cols={3} items={[
      { label: 'Dự kiến', value: `${receipt.expectedQuantity} thùng` },
      { label: 'Đã nhận', value: `${counted}/${receipt.expectedQuantity} thùng` },
      { label: 'Thiếu', value: `${missing} thùng` },
      { label: 'Thời điểm ghi sổ', value: formatInstantDateTime(receipt.firstPostedAt ?? receipt.postedAt) },
      ...(missing > 0 && receipt.discrepancyReason ? [{ label: 'Lý do thiếu', value: receipt.discrepancyReason }] : []),
    ]} /> : <p>Thực nhận {counted} / {receipt.expectedQuantity} thùng</p>}
    {reasons.isError && <Callout tone="danger">Không tải được danh mục nhập trả: {errorMessage(reasons.error)} <Button onClick={() => { void reasons.refetch(); }}>Thử lại</Button></Callout>}
    {mayDispose && disposalReasons.isError && <Callout tone="danger">Không tải được lý do hủy hàng: {errorMessage(disposalReasons.error)} <Button onClick={() => { void disposalReasons.refetch(); }}>Thử lại</Button></Callout>}
    {!isPosted(receipt) && receipt.collectionRetryAt && <p>Hẹn thu hồi lại {new Date(receipt.collectionRetryAt).toLocaleString('vi-VN')}</p>}
    <SimpleTable rows={receipt.cartons} empty="Phiếu chưa có tem thùng." columns={[
      { header: 'Mã thùng / QR', cell: row => <b className="warehouse-document-code">{row.qrCode}</b> },
      { header: 'Số thùng theo tem', align: 'right', cell: row => row.quantity },
      { header: 'Thùng thực nhận', align: 'right', cell: row => {
        if (!row.disposition) return '—';
        return row.disposition === 'Missing' ? 0 : (row.inspectedQuantity ?? row.quantity);
      } },
      { header: 'Kết quả', cell: row => {
        if (row.disposition === 'Disposed') return 'Đã tiêu hủy';
        if (row.disposition === 'Released') return 'Kiểm lại đạt, đã nhập tồn';
        return dispositions.find(option => option.value === row.disposition)?.label ?? (isPosted(receipt) ? 'Chưa nhận' : 'Chưa kiểm');
      } },
      { header: 'Vị trí cách ly', cell: row => row.location || '—' },
      { header: 'Ghi chú', cell: row => [
        row.note,
        row.sourceQrCode && !row.posted ? 'Tem phần còn tại nhà bán lẻ' : '',
      ].filter(Boolean).join(' · ') || '—' },
    ]} />
    {!isPosted(receipt) && mayInspect && <form className="row-wrap" onSubmit={event => {
      event.preventDefault();
      inspect.mutate({ receipt, qrCode, disposition, note, location,
        quantity: partial && actual ? Number(actual) : undefined,
        quarantineQuantity: partial && mixed ? Number(quarantine) : undefined },
        { onSuccess: () => { setQrCode(''); setActual(''); setQuarantine(''); } });
    }}>
      <label>Quét hoặc nhập tem <Input required value={qrCode} onChange={event => setQrCode(event.target.value)} /></label>
      <label>Kết quả <Select value={disposition} options={dispositions} onChange={event => setDisposition(event.target.value)} /></label>
      {partial && disposition !== 'Missing' && <label>Thùng thực nhận <Input type="number" min={1} step={1} value={actual} onChange={event => setActual(event.target.value)} placeholder="Để trống nếu nhận nguyên tem" /></label>}
      {partial && disposition === 'Accepted' && <label>Trong đó cách ly <Input type="number" min={0} step={1} value={quarantine} onChange={event => setQuarantine(event.target.value)} /></label>}
      {(mixed || disposition !== 'Accepted') && <label>Lý do <ReasonSelect required value={note}
        items={mixed || disposition === 'Quarantined' ? reasons.data?.quarantineReasons : reasons.data?.discrepancyReasons}
        placeholder="Chọn lý do" onChange={setNote} /></label>}
      {(mixed || disposition === 'Quarantined') && <label>Vị trí cách ly <ReasonSelect required value={location}
        items={reasons.data?.quarantineLocations} placeholder="Chọn vị trí cách ly" onChange={setLocation} /></label>}
      <Button type="submit" loading={inspect.isPending}>Lưu tem</Button>
    </form>}
    {!isPosted(receipt) && mayPost && partial && missing > 0 && <Callout tone="warn">
      {counted > 0 ? <>Còn {missing} thùng chưa nhận. Ghi sổ sẽ nhập kho phần đã nhận, phần còn thiếu nhận sau bằng nút <b>Nhận bổ sung hàng thu hồi</b>.</>
        : supplement ? 'Quét ít nhất một thùng để ghi sổ phiếu bổ sung.'
          : 'Chưa nhận thùng nào. Nếu khách không trả hàng, ghi sổ 0 thùng kèm lý do để quản trị viên chốt thu hồi.'}
    </Callout>}
    {!isPosted(receipt) && mayPost && <div className="row-wrap">
      {missing > 0 && (!supplement || counted > 0) && <label>{supplement ? 'Lý do vẫn còn thiếu' : 'Lý do chênh lệch'} <ReasonSelect value={discrepancyReason}
        items={reasons.data?.discrepancyReasons} placeholder="Chọn lý do chênh lệch" onChange={setDiscrepancyReason} /></label>}
      <Button variant="primary" loading={post.isPending}
        disabled={inspect.isPending || (supplement && counted === 0) || (missing > 0 && !discrepancyReason.trim())}
        onClick={() => post.mutate({ receipt, discrepancyReason: missing > 0 ? discrepancyReason : '' })}>{supplement ? `Ghi sổ phiếu bổ sung (${counted} thùng)` : 'Ghi sổ hàng về'}</Button>
    </div>}
    {isPosted(receipt) && mayDispose && quarantined.length > 0 && <div className="row-wrap">
      <label>Tem cần xử lý <Select value={disposeCode} placeholder="Chọn tem cách ly"
        options={quarantined.map(row => ({ value: row.qrCode, label: row.qrCode }))} onChange={event => setDisposeCode(event.target.value)} /></label>
      <label>Kết quả kiểm lại <Select value={quarantineDecision} options={[
        {value:'Dispose',label:'Đã tiêu hủy'}, {value:'Release',label:'Kiểm lại đạt, nhập tồn'},
      ]} onChange={event => setQuarantineDecision(event.target.value)} /></label>
      <label>Lý do <ReasonSelect value={disposeReason} placeholder="Chọn lý do" onChange={setDisposeReason}
        items={quarantineDecision === 'Release' ? reasons.data?.quarantineReasons : disposalReasons.data?.map(label => ({ label, enabled: true }))} /></label>
      <Button disabled={!quarantined.some(row => row.qrCode === disposeCode) || !disposeReason.trim()} loading={dispose.isPending}
        onClick={() => dispose.mutate({ receipt, qrCode: disposeCode, reason: disposeReason, releaseToStock: quarantineDecision === 'Release' })}>Xác nhận xử lý</Button>
    </div>}
  </div>;
}
