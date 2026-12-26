import { useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Card, ConfirmDialog, Input, PageHeader, QueryState, Select, SimpleTable, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { sortByDate } from '@/shared/lib/dateSort';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { useWarehouseListFilters, WarehouseListFilters } from '@/features/warehouses/components/WarehouseListFilters';
import { warehouseReturnsApi, type ReplacementIssue, type WarehouseReturn } from './returns';
import { useReceivingReasonOptions, useDisposalReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { ReasonSelect } from './ReasonSelect';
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
  if (!mayList) return null;
  const candidate = query.data?.find(row => row.claimId === selected);
  return <Card title="Hàng thay thế chờ soạn" actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
    {query.isError && <Callout tone="danger">{errorMessage(query.error)}</Callout>}
    {query.isPending && <p>Đang tải danh sách…</p>}
    {query.data?.length === 0 && <p>Chưa có yêu cầu giao bù hoặc đổi hàng chờ soạn.</p>}
    {!!query.data?.length && <div className="stack">
      <label>Yêu cầu <Select value={selected} placeholder="Chọn yêu cầu"
        options={query.data.map(row => ({ value: row.claimId, label: `${row.orderCode} · ${row.sku} · ${row.outstandingQuantity} thùng` }))}
        onChange={event => setSelected(event.target.value)} /></label>
      {candidate && <ReplacementPickingForm key={candidate.claimId} candidate={candidate}
        maySave={maySave} mayIssue={mayIssue} onComplete={() => setSelected('')} />}
    </div>}
  </Card>;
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
    <Card title="Hàng chờ xuất giao lại" actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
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

function receivedCount(receipt: WarehouseReturn) {
  if (receipt.status === 'Posted') return receipt.receivedQuantity;
  return receipt.cartons
    .filter(row => ['Accepted', 'Quarantined', 'Disposed', 'Released'].includes(row.disposition ?? ''))
    .reduce((sum, row) => sum + (row.inspectedQuantity ?? row.quantity), 0);
}

function returnCartonCounts(receipt: WarehouseReturn) {
  const inspected = receivedCount(receipt);
  const damaged = receipt.cartons.reduce((sum, row) => sum +
    (['Quarantined', 'Disposed', 'Released'].includes(row.disposition ?? '')
      ? row.inspectedQuantity ?? row.quantity : row.quarantineQuantity ?? 0), 0);
  const missing = receipt.status === 'Posted' ? Math.max(0, receipt.expectedQuantity - inspected)
    : receipt.cartons.filter(row => row.disposition === 'Missing').reduce((sum, row) => sum + row.quantity, 0);
  return { expected: receipt.expectedQuantity, received: inspected - damaged, missing, damaged };
}

function returnSourceLabel(receipt: WarehouseReturn) {
  return receipt.sourceKind === 'Delivery' ? 'Giao không thành công' : 'Trả hoặc thu hồi';
}

function returnStatus(receipt: WarehouseReturn) {
  const posted = receipt.status === 'Posted';
  return <span className={posted ? 'chip chip-ok' : 'chip chip-warn'}>{posted ? 'Đã ghi sổ' : 'Chờ kiểm đếm'}</span>;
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
  const query = useQuery({ queryKey: ['warehouse-returns'], queryFn: warehouseReturnsApi.list, enabled: canList });
  const { data: warehouses = [] } = useWarehouseFilterOptions();
  const filters = useWarehouseListFilters(showHistory ? 'return-history' : 'return-requests', warehouses);
  const returnQuery = (posted: boolean) => {
    const params = new URLSearchParams(search);
    params.set('source', 'Return');
    params.set('tab', posted ? 'history' : 'todo');
    return '?' + params.toString();
  };
  const detailPath = (receipt: WarehouseReturn) => `${basePath}/${encodeURIComponent(receipt.id)}${returnQuery(receipt.status === 'Posted')}`;
  if (receiptId) {
    const receipt = canList ? query.data?.find(row => row.id === receiptId) : undefined;
    return <>
      <PageHeader title={receipt ? `Chi tiết phiếu nhập trả · ${receipt.code}` : 'Chi tiết phiếu nhập trả'}
        back={canList ? basePath + returnQuery(receipt ? receipt.status === 'Posted' : showHistory) : basePath} chips={receipt && returnStatus(receipt)}
        subtitle={receipt && `${warehouseName(receipt.warehouseId)} · ${returnSourceLabel(receipt)}`} />
      {!canList ? <Callout tone="warn">Bạn không có quyền xem phiếu nhập trả.</Callout>
        : <QueryState query={query}>{() => receipt
          ? <Card title="Kiểm đếm hàng về">
              <ReturnInspection key={receipt.id} receipt={receipt} mayInspect={mayInspect} mayPost={mayPost} mayDispose={mayDispose} />
            </Card>
          : <Callout tone="warn">Không tìm thấy phiếu nhập trả trong phạm vi kho của bạn.</Callout>}
        </QueryState>}
    </>;
  }

  const term = filters.search.trim().toLocaleLowerCase('vi');
  const visibleReceipts = (receipts: WarehouseReturn[]) => sortByDate(receipts.filter(receipt =>
    (receipt.status === 'Posted') === showHistory &&
    filters.matchesWarehouse(receipt.warehouseId) && receipt.code.toLocaleLowerCase('vi').includes(term)),
  receipt => showHistory ? receipt.postedAt ?? receipt.createdAt : receipt.createdAt, filters.date);
  return <>
    <WarehouseListFilters filters={filters} warehouses={warehouses}
      searchPlaceholder="Mã phiếu nhập trả" warehouseLabel="Kho nhận" />
    <Card title={showHistory ? 'Lịch sử nhập trả' : 'Yêu cầu nhập trả'} actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
      <QueryState query={query}>{receipts => <SimpleTable
        rows={visibleReceipts(receipts)} resetPageKey={filters.resetPageKey}
        empty={showHistory ? 'Chưa có phiếu nhập trả đã ghi sổ.' : 'Chưa có yêu cầu nhập trả.'}
        onRowClick={receipt => history.push(detailPath(receipt))}
        columns={[
          { header: 'Mã phiếu', cell: receipt => <b className="warehouse-document-code">{receipt.code}</b> },
          { header: 'Kho nhận', cell: receipt => warehouseName(receipt.warehouseId) },
          { header: 'Nguồn hàng về', cell: returnSourceLabel },
          ...receiptCartonColumns(returnCartonCounts),
          { header: 'Trạng thái', cell: returnStatus },
          ...(showHistory ? [{ header: 'Thời điểm ghi sổ', cell: (receipt: WarehouseReturn) => formatInstantDateTime(receipt.postedAt) }] : []),
          { header: 'Thao tác', cell: receipt => <Link className="btn btn-sm" to={detailPath(receipt)}
            onClick={event => event.stopPropagation()}>Xem chi tiết</Link> },
        ]}
      />}</QueryState>
    </Card>
  </>;
}

function ReturnInspection({ receipt, mayInspect, mayPost, mayDispose }: { receipt: WarehouseReturn; mayInspect: boolean; mayPost: boolean; mayDispose: boolean }) {
  const [qrCode, setQrCode] = useState('');
  const [disposition, setDisposition] = useState('Accepted');
  const [note, setNote] = useState('');
  const [location, setLocation] = useState('');
  const [actual, setActual] = useState('');
  const [quarantine, setQuarantine] = useState('');
  const [retryAt, setRetryAt] = useState('');
  const partial = receipt.sourceKind === 'Claim';
  const mixed = disposition === 'Accepted' && Number(quarantine) > 0;
  const [discrepancyReason, setDiscrepancyReason] = useState('');
  const [disposeCode, setDisposeCode] = useState('');
  const [disposeReason, setDisposeReason] = useState('');
  const [quarantineDecision, setQuarantineDecision] = useState('Dispose');
  const inspect = useApiMutation(warehouseReturnsApi.inspect, { success: 'Đã lưu kết quả kiểm đếm.' });
  const post = useApiMutation(warehouseReturnsApi.post, { success: 'Đã ghi sổ hàng về.' });
  const dispose = useApiMutation(warehouseReturnsApi.dispose, { success: 'Đã ghi nhận xử lý hàng cách ly.' });
  const counted = receivedCount(receipt);
  const reasons = useReceivingReasonOptions(true);
  const disposalReasons = useDisposalReasonOptions(mayDispose, true);
  const quarantined = receipt.cartons.filter(row => row.disposition === 'Quarantined');
  return <div className="stack">
    <p>Thực nhận {counted} / {receipt.expectedQuantity} thùng</p>
    {reasons.isError && <Callout tone="danger">Không tải được danh mục nhập trả: {errorMessage(reasons.error)} <Button onClick={() => { void reasons.refetch(); }}>Thử lại</Button></Callout>}
    {mayDispose && disposalReasons.isError && <Callout tone="danger">Không tải được lý do hủy hàng: {errorMessage(disposalReasons.error)} <Button onClick={() => { void disposalReasons.refetch(); }}>Thử lại</Button></Callout>}
    {receipt.collectionRetryAt && <p>Hẹn thu hồi lại {new Date(receipt.collectionRetryAt).toLocaleString('vi-VN')}</p>}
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
        return dispositions.find(option => option.value === row.disposition)?.label ?? 'Chưa kiểm';
      } },
      { header: 'Vị trí cách ly', cell: row => row.location || '—' },
      { header: 'Ghi chú', cell: row => [
        row.note,
        row.sourceQrCode && !row.posted ? 'Tem phần còn tại nhà bán lẻ' : '',
      ].filter(Boolean).join(' · ') || '—' },
    ]} />
    {receipt.status !== 'Posted' && mayInspect && <form className="row-wrap" onSubmit={event => {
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
    {receipt.status !== 'Posted' && mayPost && <div className="row-wrap">
      {counted < receipt.expectedQuantity && <label>Lý do chênh lệch <ReasonSelect value={discrepancyReason}
        items={reasons.data?.discrepancyReasons} placeholder="Chọn lý do chênh lệch" onChange={setDiscrepancyReason} /></label>}
      {partial && counted < receipt.expectedQuantity && <label>Hẹn thu hồi phần còn thiếu <Input type="datetime-local" value={retryAt} onChange={event => setRetryAt(event.target.value)} /></label>}
      <Button variant="primary" loading={post.isPending}
        disabled={inspect.isPending || (counted < receipt.expectedQuantity && !discrepancyReason.trim())}
        onClick={() => post.mutate({ receipt, discrepancyReason, retryAt: retryAt && counted < receipt.expectedQuantity ? new Date(retryAt).toISOString() : undefined })}>{retryAt && counted < receipt.expectedQuantity ? 'Ghi nhận và hẹn thu hồi tiếp' : 'Ghi sổ hàng về'}</Button>
    </div>}
    {receipt.status === 'Posted' && mayDispose && quarantined.length > 0 && <div className="row-wrap">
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
