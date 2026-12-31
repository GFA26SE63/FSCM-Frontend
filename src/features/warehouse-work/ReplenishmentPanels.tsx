import { RotateCcw } from 'lucide-react';
import { Link } from '@/shared/router/compat';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { AdvancedFilterCard, ToggleSwitch, Button, Callout, Card, Input, Modal, QueryState, SearchSelect, SimpleTable, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { isOpenReplenishment, replenishmentApi, replenishmentStatusLabels, type ReplenishmentRequest, type ReplenishmentShortage } from './replenishment';

const norm = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const matchText = (query: string, ...fields: (string | null | undefined)[]) =>
  !query.trim() || fields.some(field => norm(field ?? '').includes(norm(query.trim())));

function useReplenishments() {
  const { user } = useAuth();
  const enabled = hasOperation(user, 'api:ReplenishmentRequests.List');
  return { enabled, query: useQuery({ queryKey: ['replenishment-requests'], queryFn: replenishmentApi.list, enabled }) };
}

/** Form tạo yêu cầu sản xuất bù cho một ca giao bù khi kho không đủ hàng. */
export function ReplenishmentCreateSection({ claimId, outstanding }: { claimId: string; outstanding: number }) {
  const { user } = useAuth();
  const mayCreate = hasOperation(user, 'api:ReplenishmentRequests.Create');
  const { enabled, query } = useReplenishments();
  const [quantity, setQuantity] = useState(String(outstanding));
  const [note, setNote] = useState('');
  const create = useApiMutation(replenishmentApi.create, {
    success: 'Đã gửi yêu cầu sản xuất bù, chờ duyệt.',
    onSuccess: () => setNote(''),
  });
  if (!enabled) return null;
  const current = query.data?.find(row => row.claimId === claimId && isOpenReplenishment(row.status));
  const count = Number(quantity);
  const valid = Number.isInteger(count) && count > 0 && count <= outstanding;
  return <div className="stack">
    <strong>Sản xuất bù hàng</strong>
    {current && <Callout tone="info">
      Yêu cầu {current.code}: {current.quantity} thùng · {replenishmentStatusLabels[current.status]}.
    </Callout>}
    {!current && mayCreate && <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (valid) create.mutate({ claimId, quantity: count, note: note.trim() || undefined });
    }}>
      <p className="muted">Chỉ gửi khi kho không còn đủ hàng để giao bù. Hệ thống sẽ từ chối nếu kho vẫn đủ tồn.</p>
      <label className="lbl">Số thùng cần sản xuất bù (tối đa {outstanding})
        <Input type="number" min={1} max={outstanding} step={1} value={quantity} disabled={create.isPending}
          invalid={!valid} onChange={event => setQuantity(event.target.value)} /></label>
      <label className="lbl">Ghi chú
        <TextArea rows={2} maxLength={500} value={note} disabled={create.isPending}
          onChange={event => setNote(event.target.value)} /></label>
      {create.isError && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
      <div><Button type="submit" disabled={!valid} loading={create.isPending}>Gửi yêu cầu sản xuất bù</Button></div>
    </form>}
  </div>;
}

/** Danh sách yêu cầu sản xuất bù: duyệt/từ chối (người duyệt) và hủy khi chưa sản xuất. */
export function ReplenishmentRequestsPanel() {
  const { user } = useAuth();
  const mayReview = hasOperation(user, 'api:ReplenishmentRequests.Review');
  const mayCancel = hasOperation(user, 'api:ReplenishmentRequests.Cancel');
  const { enabled, query } = useReplenishments();
  const [selected, setSelected] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const done = () => { setSelected(''); setNote(''); };
  const review = useApiMutation(replenishmentApi.review, {
    success: (_, vars) => vars.approved ? 'Đã duyệt yêu cầu sản xuất bù.' : 'Đã từ chối yêu cầu sản xuất bù.', onSuccess: done,
  });
  const cancel = useApiMutation(replenishmentApi.cancel, { success: 'Đã hủy yêu cầu sản xuất bù.', onSuccess: done });
  if (!enabled) return null;
  const candidate = query.data?.find(row => row.id === selected);
  const busy = review.isPending || cancel.isPending;
  const decide = (row: ReplenishmentRequest, approved: boolean) =>
    review.mutate({ id: row.id, expectedVersion: row.version, approved, note: note.trim() });
  const all = query.data ?? [];
  const warehouses = [...new Set(all.map(row => row.warehouseCode))].sort();
  const rows = all.filter(row => (!status || row.status === status) && (!warehouse || row.warehouseCode === warehouse) &&
    matchText(search, row.code, row.orderCode, row.sku, row.productName, row.factoryBatchCode));
  return <>
    <AdvancedFilterCard className="replenishment-filter-card">
      <label className="lbl">Tìm kiếm<input className="inp" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Mã yêu cầu, đơn, SKU, lô…" /></label>
      <label className="lbl">Trạng thái<SearchSelect searchable={false} ariaLabel="Trạng thái" value={status} onChange={setStatus}
        options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(replenishmentStatusLabels).map(([value, label]) => ({ value, label }))]} /></label>
      <label className="lbl">Kho nhận<SearchSelect ariaLabel="Kho nhận" value={warehouse} onChange={setWarehouse} placeholder="Tất cả kho"
        options={[{ value: '', label: 'Tất cả kho' }, ...warehouses.map(value => ({ value, label: value }))]} /></label>
      <Button type="button" onClick={() => { setSearch(''); setStatus(''); setWarehouse(''); }}><RotateCcw size={16} aria-hidden />Xóa lọc</Button>
    </AdvancedFilterCard>
    <Card title="Yêu cầu sản xuất bù hàng" actions={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}>
    <QueryState query={query}>{() => {
      return <div className="stack">
        <SimpleTable rows={rows} empty="Không có yêu cầu sản xuất bù phù hợp." columns={[
        { header: 'Mã yêu cầu', cell: row => row.code },
        { header: 'Đơn / nguồn', cell: row => row.orderId ? <Link to={`/orders/${row.orderId}`}>{row.orderCode}</Link> : row.orderCode ?? 'Tạo thủ công' },
        { header: 'SKU', cell: row => `${row.sku} · ${row.productName}` },
        { header: 'Kho nhận', cell: row => row.warehouseCode },
        { header: 'Số thùng', cell: row => row.quantity },
        { header: 'Trạng thái', cell: row => replenishmentStatusLabels[row.status] },
        { header: 'Lô nhà máy', cell: row => row.factoryBatchCode ?? '—' },
        { header: 'Tạo lúc', cell: row => formatInstantDateTime(row.createdAt) },
        { header: 'Thao tác', cell: row => (row.status === 'Pending' && mayReview) ||
          ((row.status === 'Pending' || row.status === 'Approved') && mayCancel)
          ? <Button type="button" onClick={() => { setSelected(row.id); setNote(''); }}>Xử lý</Button> : '—' },
      ]} /></div>;
    }}</QueryState>
    {candidate && <Modal open title={`Xử lý yêu cầu ${candidate.code}`} busy={busy} onClose={done}><div className="stack">
      <dl className="replenishment-detail">
        <dt>SKU</dt><dd><b>{candidate.sku}</b></dd>
        <dt>Sản phẩm</dt><dd>{candidate.productName}</dd>
        <dt>Số thùng</dt><dd>{candidate.quantity} thùng</dd>
        <dt>Kho nhận</dt><dd>{candidate.warehouseCode}</dd>
        <dt>Nguồn</dt><dd>{candidate.orderCode ? `Đơn ${candidate.orderCode}` : 'Tạo thủ công'}</dd>
        {candidate.reason && <><dt>Lý do</dt><dd>{candidate.reason}</dd></>}
        {candidate.note && <><dt>Ghi chú của kho</dt><dd>{candidate.note}</dd></>}
      </dl>
      {candidate.status === 'Pending' && mayReview && <label className="lbl">Ghi chú duyệt (bắt buộc)
        <TextArea rows={2} maxLength={500} value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>}
      {(review.isError || cancel.isError) && <Callout tone="danger">{errorMessage(review.error ?? cancel.error)}</Callout>}
      <div className="row-wrap">
        {candidate.status === 'Pending' && mayReview && <>
          <Button variant="primary" disabled={!note.trim() || busy} loading={review.isPending}
            onClick={() => decide(candidate, true)}>Duyệt sản xuất</Button>
          <Button disabled={!note.trim() || busy} onClick={() => decide(candidate, false)}>Từ chối</Button>
        </>}
        {(candidate.status === 'Pending' || candidate.status === 'Approved') && mayCancel &&
          <Button disabled={busy} loading={cancel.isPending}
            onClick={() => cancel.mutate({ id: candidate.id, expectedVersion: candidate.version })}>Hủy yêu cầu</Button>}
      </div>
    </div></Modal>}
    </Card>
  </>;
}

/** Tạo yêu cầu thủ công: không gắn với khiếu nại, bắt buộc chọn lý do. */
function ManualReplenishmentModal({ onClose }: { onClose: () => void }) {
  const options = useQuery({ queryKey: ['replenishment-options'], queryFn: replenishmentApi.options });
  const [warehouseId, setWarehouseId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const create = useApiMutation(replenishmentApi.createManual, { success: 'Đã gửi yêu cầu sản xuất bù, chờ duyệt.', onSuccess: onClose });
  const count = Number(quantity);
  const valid = !!warehouseId && !!productId && !!reason && Number.isInteger(count) && count > 0 &&
    (reason !== 'Khác' || !!note.trim());
  return <Modal open title="Tạo yêu cầu sản xuất bù thủ công" busy={create.isPending} onClose={onClose}>
    <QueryState query={options}>{data => <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (valid) create.mutate({ warehouseId, productId, quantity: count, reason, note: note.trim() || undefined });
    }}>
      <p className="muted">Dùng khi cần sản xuất bù mà không có khiếu nại đang xử lý. Yêu cầu vẫn phải được duyệt trước khi nhà máy sản xuất.</p>
      <label className="lbl">Kho nhận hàng <SearchSelect value={warehouseId} placeholder="Tìm mã hoặc tên kho…" disabled={create.isPending}
        options={data.warehouses.map(item => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
        onChange={setWarehouseId} /></label>
      <label className="lbl">Sản phẩm (SKU) <SearchSelect value={productId} placeholder="Tìm SKU hoặc tên sản phẩm…" disabled={create.isPending}
        options={data.products.map(item => ({ value: item.id, label: `${item.sku} · ${item.name}` }))}
        onChange={setProductId} /></label>
      <label className="lbl">Số thùng cần sản xuất
        <Input type="number" min={1} step={1} value={quantity} disabled={create.isPending}
          invalid={!!quantity && !(Number.isInteger(count) && count > 0)} onChange={event => setQuantity(event.target.value)} /></label>
      <label className="lbl">Lý do <SearchSelect value={reason} placeholder="Tìm hoặc chọn lý do…" disabled={create.isPending}
        options={data.reasons.map(item => ({ value: item, label: item }))}
        onChange={setReason} /></label>
      <label className="lbl">Ghi chú{reason === 'Khác' ? ' (bắt buộc)' : ''}
        <TextArea rows={2} maxLength={500} value={note} disabled={create.isPending}
          onChange={event => setNote(event.target.value)} /></label>
      {create.isError && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
      <div className="row-wrap">
        <Button type="submit" variant="primary" disabled={!valid} loading={create.isPending}>Gửi yêu cầu</Button>
        <Button type="button" disabled={create.isPending} onClick={onClose}>Hủy</Button>
      </div>
    </form>}</QueryState>
  </Modal>;
}

/** Danh sách ca thiếu hàng: chọn nhiều ca rồi tạo yêu cầu một lần, hoặc tạo thủ công không cần khiếu nại. */
export function ReplenishmentCreateCard() {
  const { user } = useAuth();
  const mayBatch = hasOperation(user, 'api:ReplenishmentRequests.Shortages') && hasOperation(user, 'api:ReplenishmentRequests.CreateBatch');
  const mayManual = hasOperation(user, 'api:ReplenishmentRequests.CreateManual') &&
    hasOperation(user, 'api:ReplenishmentRequests.Options');
  const query = useQuery({ queryKey: ['replenishment-shortages'], queryFn: replenishmentApi.shortages, enabled: mayBatch });
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [manual, setManual] = useState(false);
  const [search, setSearch] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [onlyShort, setOnlyShort] = useState(true);
  const create = useApiMutation(replenishmentApi.createBatch, {
    success: rows => `Đã gửi ${rows.length} yêu cầu sản xuất bù, chờ duyệt.`,
    onSuccess: () => { setSelected([]); setNote(''); },
  });
  if (!mayBatch && !mayManual) return null;
  const all = query.data ?? [];
  const warehouses = [...new Set(all.map(row => row.warehouseCode))].sort();
  const rows = all.filter(row => (!warehouse || row.warehouseCode === warehouse) && (!onlyShort || (row.suggested > 0 && !row.hasOpenRequest)) &&
    matchText(search, row.orderCode, row.sku, row.productName));
  const pickable = (row: ReplenishmentShortage) => !row.hasOpenRequest && row.suggested > 0;
  const chosen = rows.filter(row => selected.includes(row.claimId) && pickable(row));
  const total = chosen.reduce((sum, row) => sum + row.suggested, 0);
  const toggle = (id: string) => setSelected(cur => cur.includes(id) ? cur.filter(item => item !== id) : [...cur, id]);
  const allPickable = rows.filter(pickable);
  return <>
    {mayBatch && <AdvancedFilterCard className="replenishment-filter-card">
      <label className="lbl">Tìm kiếm<input className="inp" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Mã đơn, SKU, tên sản phẩm…" /></label>
      <label className="lbl">Kho<SearchSelect ariaLabel="Kho" value={warehouse} onChange={setWarehouse} placeholder="Tất cả kho"
        options={[{ value: '', label: 'Tất cả kho' }, ...warehouses.map(value => ({ value, label: value }))]} /></label>
      <ToggleSwitch label="Chỉ hiện đơn cần sản xuất" checked={onlyShort} onChange={setOnlyShort} />
      <Button type="button" onClick={() => { setSearch(''); setWarehouse(''); setOnlyShort(true); }}><RotateCcw size={16} aria-hidden />Xóa lọc</Button>
    </AdvancedFilterCard>}
  <Card title="Tạo phiếu yêu cầu sản xuất bù" actions={<div className="row-wrap">
    {mayBatch && <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
    {mayManual && <Button type="button" onClick={() => setManual(true)}>Tạo thủ công (không theo khiếu nại)</Button>}
  </div>}>
    {manual && <ManualReplenishmentModal onClose={() => setManual(false)} />}
    {mayBatch && <QueryState query={query}>{() => <div className="stack">
      <p className="muted">Các đơn khiếu nại đang chờ giao bù hoặc đổi hàng. Tồn kho được trừ dần theo thứ tự đơn; chỉ đơn còn thiếu hàng mới chọn được.</p>
      <SimpleTable paginate={false} rows={rows} empty={all.length === 0 ? 'Chưa có ca giao bù hoặc đổi hàng nào đang chờ.' : 'Không có đơn phù hợp bộ lọc.'} columns={[
        { header: 'Chọn',
          width: '70px', cell: row => <input type="checkbox" aria-label={`Chọn đơn ${row.orderCode}`} checked={selected.includes(row.claimId) && pickable(row)}
            disabled={!pickable(row) || create.isPending} onChange={() => toggle(row.claimId)} /> },
        { header: 'Đơn hàng', cell: row => row.orderId ? <Link to={`/orders/${row.orderId}`}>{row.orderCode}</Link> : row.orderCode },
        { header: 'SKU', cell: row => `${row.sku} · ${row.productName}` },
        { header: 'Kho', cell: row => row.warehouseCode },
        { header: 'Cần giao bù', cell: row => `${row.outstanding} thùng` },
        { header: 'Tồn kho', cell: row => `${row.available} thùng` },
        { header: 'Cần sản xuất', cell: row => row.hasOpenRequest ? 'Đã có yêu cầu'
          : row.suggested > 0 ? `${row.suggested} thùng` : 'Kho đủ hàng' },
      ]} />
      <div className="row-wrap"><Button type="button" size="sm" disabled={allPickable.length === 0 || create.isPending}
        onClick={() => setSelected(chosen.length === allPickable.length ? [] : allPickable.map(row => row.claimId))}>
        {chosen.length === allPickable.length && allPickable.length > 0 ? 'Bỏ chọn tất cả' : 'Chọn tất cả đơn còn thiếu'}</Button></div>
      <label className="lbl">Ghi chú chung
        <TextArea rows={2} maxLength={500} value={note} disabled={create.isPending} onChange={event => setNote(event.target.value)} /></label>
      {create.isError && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
      <div className="row-wrap">
        <Button variant="primary" disabled={chosen.length === 0} loading={create.isPending}
          onClick={() => create.mutate({ claimIds: chosen.map(row => row.claimId), note: note.trim() || undefined })}>
          Tạo yêu cầu cho {chosen.length} đơn{chosen.length > 0 ? ` (${total} thùng)` : ''}
        </Button>
      </div>
    </div>}</QueryState>}
  </Card>
  </>;
}
