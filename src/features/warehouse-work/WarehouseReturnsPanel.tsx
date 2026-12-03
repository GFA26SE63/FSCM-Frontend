import { useState } from 'react';
import { Link, useHistory } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout, Card, Input, PageHeader, QueryState, Select, SimpleTable, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { warehouseReturnsApi, type WarehouseReturn } from './returns';

const dispositions = [
  { value: 'Accepted', label: 'Đạt, nhập tồn' },
  { value: 'Quarantined', label: 'Cách ly' },
  { value: 'Missing', label: 'Thiếu' },
];

export function ReplacementIssuesPanel() {
  const { user } = useAuth();
  const mayList = hasOperation(user, 'api:WarehouseDocuments.ListReplacementIssues');
  const mayIssue = hasOperation(user, 'api:WarehouseDocuments.IssueReplacement');
  const query = useQuery({ queryKey: ['replacement-issues'], queryFn: warehouseReturnsApi.replacementIssues, enabled: mayList });
  const [selected, setSelected] = useState('');
  const [codes, setCodes] = useState('');
  const issue = useApiMutation(warehouseReturnsApi.issueReplacement, { success: result => `Đã tạo phiếu giao ${result.shipmentCode}.` });
  if (!mayList) return null;
  const candidate = query.data?.find(row => row.claimId === selected);
  return <Card title="Hàng thay thế chờ xuất">
    {query.isError && <Callout tone="danger">{errorMessage(query.error)}</Callout>}
    {query.isPending && <p>Đang tải danh sách…</p>}
    {query.data?.length === 0 && <p>Chưa có yêu cầu giao bù hoặc đổi hàng chờ xuất.</p>}
    {!!query.data?.length && <div className="stack">
      <label>Yêu cầu <Select value={selected} placeholder="Chọn yêu cầu"
        options={query.data.map(row => ({ value: row.claimId, label: `${row.orderCode} · ${row.sku} · ${row.outstandingQuantity} thùng` }))}
        onChange={event => { setSelected(event.target.value); setCodes(''); }} /></label>
      {candidate && mayIssue && <><label>Tem thùng thay thế <Input value={codes} onChange={event => setCodes(event.target.value)} /></label>
        <p>Có thể xuất từng phần, tối đa {candidate.outstandingQuantity} thùng trong lần này.</p>
        <Button loading={issue.isPending} disabled={!codes.trim()} onClick={() => issue.mutate({
          claimId: candidate.claimId, version: candidate.version, qrCodes: codes.trim().split(/[\s,;]+/),
        }, { onSuccess: () => { setSelected(''); setCodes(''); } })}>Xác nhận xuất hàng thay thế</Button></>}
    </div>}
  </Card>;
}

export function RedeliveryIssuesPanel() {
  const { user } = useAuth();
  const mayList = hasOperation(user, 'api:WarehouseDocuments.ListRedeliveryIssues');
  const mayIssue = hasOperation(user, 'api:WarehouseDocuments.IssueRedelivery');
  const query = useQuery({ queryKey: ['redelivery-issues'], queryFn: warehouseReturnsApi.redeliveryIssues, enabled: mayList });
  const [selected, setSelected] = useState('');
  const [codes, setCodes] = useState('');
  const issue = useApiMutation(warehouseReturnsApi.issueRedelivery, { success: result => `Đã tạo phiếu giao lại ${result.shipmentCode}.` });
  if (!mayList) return null;
  const candidate = query.data?.find(row => row.shipmentId === selected);
  return <Card title="Hàng chờ xuất giao lại">
    {query.isError && <Callout tone="danger">{errorMessage(query.error)}</Callout>}
    {query.isPending && <p>Đang tải danh sách…</p>}
    {query.data?.length === 0 && <p>Chưa có đơn chờ xuất giao lại.</p>}
    {!!query.data?.length && <div className="stack">
      <label>Phần giao gốc <Select value={selected} placeholder="Chọn phần giao"
        options={query.data.map(row => ({ value: row.shipmentId,
          label: `${row.orderCode} · ${row.warehouseCode} · ${row.shipmentCode} · còn ${row.outstandingQuantity} thùng` }))}
        onChange={event => { setSelected(event.target.value); setCodes(''); }} /></label>
      {candidate && mayIssue && <>
        <label>Tem thùng xuất giao lại <TextArea rows={3} value={codes} onChange={event => setCodes(event.target.value)} /></label>
        <Button loading={issue.isPending} disabled={!codes.trim()} onClick={() => issue.mutate({
          id: candidate.shipmentId, version: candidate.version, qrCodes: codes.trim().split(/[\s,;]+/),
        }, { onSuccess: () => { setSelected(''); setCodes(''); } })}>Xác nhận xuất giao lại</Button>
      </>}
    </div>}
  </Card>;
}

function receivedCount(receipt: WarehouseReturn) {
  if (receipt.status === 'Posted') return receipt.receivedQuantity;
  return receipt.cartons
    .filter(row => ['Accepted', 'Quarantined', 'Disposed', 'Released'].includes(row.disposition ?? ''))
    .reduce((sum, row) => sum + (row.inspectedQuantity ?? row.quantity), 0);
}

function returnSourceLabel(receipt: WarehouseReturn) {
  return receipt.sourceKind === 'Delivery' ? 'Giao không thành công' : 'Trả hoặc thu hồi';
}

function returnStatus(receipt: WarehouseReturn) {
  const posted = receipt.status === 'Posted';
  return <span className={posted ? 'chip chip-ok' : 'chip chip-warn'}>{posted ? 'Đã ghi sổ' : 'Chờ kiểm đếm'}</span>;
}

export function WarehouseReturnsPanel({ basePath, receiptId, warehouseName }: {
  basePath: string;
  receiptId: string;
  warehouseName: (id: string) => string;
}) {
  const { user } = useAuth();
  const history = useHistory();
  const canList = hasOperation(user, 'api:WarehouseDocuments.ListReturns');
  const mayInspect = hasOperation(user, 'api:WarehouseDocuments.InspectReturn');
  const mayPost = hasOperation(user, 'api:WarehouseDocuments.PostReturn');
  const mayDispose = hasOperation(user, 'api:WarehouseDocuments.DisposeReturn');
  const query = useQuery({ queryKey: ['warehouse-returns'], queryFn: warehouseReturnsApi.list, enabled: canList });
  const returnQuery = '?source=Return';
  const detailPath = (receipt: WarehouseReturn) => `${basePath}/${encodeURIComponent(receipt.id)}${returnQuery}`;
  if (receiptId) {
    const receipt = canList ? query.data?.find(row => row.id === receiptId) : undefined;
    return <>
      <PageHeader title={receipt ? `Chi tiết phiếu nhập trả · ${receipt.code}` : 'Chi tiết phiếu nhập trả'}
        back={canList ? basePath + returnQuery : basePath} chips={receipt && returnStatus(receipt)}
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

  return <Card title="Danh sách phiếu nhập trả (PNK)">
    <QueryState query={query}>{receipts => <SimpleTable
      rows={receipts} empty="Chưa có phiếu nhập trả." onRowClick={receipt => history.push(detailPath(receipt))}
      columns={[
        { header: 'Mã phiếu', cell: receipt => <b className="warehouse-document-code">{receipt.code}</b> },
        { header: 'Kho nhận', cell: receipt => warehouseName(receipt.warehouseId) },
        { header: 'Nguồn hàng về', cell: returnSourceLabel },
        { header: 'Thùng dự kiến', align: 'right', cell: receipt => receipt.expectedQuantity },
        { header: 'Thùng thực nhận', align: 'right', cell: receivedCount },
        { header: 'Trạng thái', cell: returnStatus },
        { header: 'Thao tác', cell: receipt => <Link className="btn btn-sm" to={detailPath(receipt)}
          onClick={event => event.stopPropagation()}>Xem chi tiết</Link> },
      ]}
    />}</QueryState>
  </Card>;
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
  const quarantined = receipt.cartons.filter(row => row.disposition === 'Quarantined');
  return <div className="stack">
    <p>Thực nhận {counted} / {receipt.expectedQuantity} thùng</p>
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
      {(mixed || disposition !== 'Accepted') && <label>Lý do <Input required value={note} maxLength={500} onChange={event => setNote(event.target.value)} /></label>}
      {(mixed || disposition === 'Quarantined') && <label>Vị trí cách ly <Input required value={location} maxLength={150} onChange={event => setLocation(event.target.value)} /></label>}
      <Button type="submit" loading={inspect.isPending}>Lưu tem</Button>
    </form>}
    {receipt.status !== 'Posted' && mayPost && <div className="row-wrap">
      {counted < receipt.expectedQuantity && <label>Lý do chênh lệch <Input value={discrepancyReason} maxLength={500} onChange={event => setDiscrepancyReason(event.target.value)} /></label>}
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
      <label>Lý do <Input value={disposeReason} maxLength={500} onChange={event => setDisposeReason(event.target.value)} /></label>
      <Button disabled={!quarantined.some(row => row.qrCode === disposeCode) || !disposeReason.trim()} loading={dispose.isPending}
        onClick={() => dispose.mutate({ receipt, qrCode: disposeCode, reason: disposeReason, releaseToStock: quarantineDecision === 'Release' })}>Xác nhận xử lý</Button>
    </div>}
  </div>;
}
