import { useRef, useState } from 'react';
import { Link, useNavigate } from '@/shared/router/compat';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { Button, Callout, Input, QueryState, SimpleTable, TextArea } from '@/shared/ui';
import { formatDate } from '@/shared/lib/dates';
import { FactoryCartonScanner } from './FactoryCartonScanner';
import { ScannedCartonList } from './ScannedCartonList';
import { ReasonSelect } from './ReasonSelect';
import { useReceivingReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { useCartonScanDraft } from './useCartonScanDraft';

interface ExpectedLine {
  palletId: string;
  palletCode: string;
  batchCode: string;
  sku: string;
  productName: string;
  cartonCount: number;
  expirationDate: string;
  received: boolean;
  acceptedCount: number;
  missingCount: number;
  damagedCount: number;
  excessCount: number;
}

interface Expectation {
  dispatchCode: string;
  allReceived: boolean;
  pallets: ExpectedLine[];
}

const cartonCodes = (text: string) => text.trim().split(/[\s,;]+/).filter(Boolean);


export function FactoryCartonReceiving(props: {
  documentId: string;
  version: number;
  receivedCount: number;
  editable: boolean;
  initialCode: string;
  countLineId?: string;
}) {
  const { documentId, version, editable, countLineId } = props;
  const navigate = useNavigate();
  const receiptPath = `/warehouse-inbound/${encodeURIComponent(documentId)}`;
  const { user } = useAuth();
  const client = useQueryClient();
  const path = `/warehouse-documents/${documentId}`;
  const expected = useQuery({
    queryKey: ['factory-carton-expectation', documentId],
    queryFn: () => graphql<{ warehouseExpectedPallets: Expectation | null }>(`
      query FactoryCartonExpectation($id: UUID!) {
        warehouseExpectedPallets(id: $id) {
          dispatchCode allReceived
          pallets {
            palletId palletCode batchCode sku productName cartonCount expirationDate received
            acceptedCount missingCount damagedCount excessCount
          }
        }
      }
    `, { id: documentId }).then(data => data.warehouseExpectedPallets),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<{ fingerprint: string; requestId: string } | null>(null);
  const running = useRef(false);
  const canCount = editable && hasOperation(user, 'api:WarehouseDocuments.ReceivePallet');
  const canPost = editable && hasOperation(user, 'api:WarehouseDocuments.Post');
  const expectation = expected.data;

  async function update(action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      request.current = null;
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      await Promise.all(['factory-carton-expectation', 'warehouse-documents', 'factory-pending', 'factory-supplement',
        'factory-receipt-groups', 'inventory', 'qr-inventory', 'batches', 'qr-labels']
        .map(key => client.invalidateQueries({ queryKey: [key] })));
      running.current = false;
      setBusy(false);
    }
  }

  if (expected.isLoading || expected.isError) return <QueryState query={expected}>{() => null}</QueryState>;
  if (countLineId !== undefined) {
    const selected = expectation?.pallets.find(row => !row.received && row.palletId === countLineId);
    if (!selected || !canCount) return <Callout tone="warn">Dòng hàng không còn chờ kiểm đếm hoặc bạn không có quyền nhận hàng.</Callout>;
    return <section className="stack">
      {error && <Callout tone="danger">{error}</Callout>}
      <CartonCountForm key={selected.palletId} documentId={documentId} row={selected} busy={busy} onCancel={() => navigate(receiptPath)}
        onSubmit={(line, clearDraft) => void update(async () => {
          const body = { expectedVersion: version, line: { ...line, lineId: selected.palletId } };
          const fingerprint = JSON.stringify(body);
          if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, requestId: crypto.randomUUID() };
          await http.post(`${path}/receive-cartons`, { ...body, requestId: request.current.requestId });
          clearDraft();
          navigate(receiptPath, { replace: true });
        })} />
    </section>;
  }
  if (!expectation) return <Callout tone="warn">Chưa có danh sách thùng cần nhận từ phiếu xuất.</Callout>;

  return <section className="stack">
    <h3>Kiểm đếm thùng carton</h3>
    <p>Phiếu xuất xưởng <b>{expectation.dispatchCode}</b>. Thùng dư được ghi nhận để đối soát với nhà máy.</p>
    {error && <Callout tone="danger">{error}</Callout>}
    <SimpleTable rows={expectation.pallets} columns={[
      { header: 'SKU / sản phẩm', cell: row => `${row.sku} · ${row.productName}` },
      { header: 'Lô / HSD', cell: row => `${row.batchCode} · ${formatDate(row.expirationDate)}` },
      { header: 'Thùng dự kiến', cell: row => row.cartonCount },
      { header: 'Thùng đạt', cell: row => row.received ? row.acceptedCount : '—' },
      { header: 'Thiếu', cell: row => row.received ? row.missingCount : '—' },
      { header: 'Hỏng', cell: row => row.received ? row.damagedCount : '—' },
      { header: 'Dư', cell: row => row.received ? row.excessCount : '—' },
      ...(canCount ? [{ header: 'Thao tác', cell: (row: ExpectedLine) => row.received ? 'Đã xác nhận' :
        <Link className="btn btn-sm" to={receiptPath + '/kiem-dem?' + new URLSearchParams({ line: row.palletId })}>Kiểm đếm</Link> }] : []),
    ]} />
    {canPost && <div><Button variant="primary" disabled={!expectation.allReceived || busy}
      onClick={() => void update(() => http.post(`${path}/post`, { expectedVersion: version }))}>Hoàn tất phiếu nhập kho</Button></div>}
  </section>;
}

function CartonCountForm({ documentId, row, busy, onCancel, onSubmit }: {
  documentId: string;
  row: ExpectedLine;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (line: { receivedCount: number; receivedCodes?: string[]; missingCodes: string[]; damagedCodes: string[]; reason: string; quarantineLocation: string; damagedCartons?: { cartonCode: string; disposition: string; reason: string; quarantineLocation: string }[] }, clearDraft: () => void) => void;
}) {
  const [count, setCount] = useState('');
  const draft = useCartonScanDraft(documentId + ':' + row.palletId);
  const [review, setReview] = useState(false);
  const options = useReceivingReasonOptions().data;
  const scanned = draft.rows.map(item => item.code);
  const [missing, setMissing] = useState('');
  const [damaged, setDamaged] = useState('');
  const [reason, setReason] = useState('');
  const [location, setLocation] = useState('');
  const scanMode = scanned.length > 0;
  const receivedCount = scanMode ? scanned.length : Number(count);
  const short = !scanMode && count !== '' && receivedCount > 0 && receivedCount < row.cartonCount;
  const damage = draft.rows.filter(item => item.damaged);
  const damagedCodes = !scanMode && receivedCount > 0 ? cartonCodes(damaged) : [];
  const discrepancy = (scanMode || count !== '') && (receivedCount !== row.cartonCount || damagedCodes.length > 0);

  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    if (scanMode && receivedCount !== row.cartonCount && !review) {
      setReview(true);
      return;
    }
    onSubmit({ receivedCount, receivedCodes: scanMode ? scanned : undefined, missingCodes: short ? cartonCodes(missing) : [], damagedCodes,
      reason: discrepancy ? reason.trim() : '', quarantineLocation: damagedCodes.length ? location.trim() : '',
      damagedCartons: scanMode && damage.length ? damage.map(item => ({
        cartonCode: item.code, disposition: 'Damaged', reason: item.reason?.trim() ?? '', quarantineLocation: item.location?.trim() ?? '',
      })) : undefined }, draft.clear);
  }}>
    <h4>{row.sku} · {row.batchCode}</h4>
    <p className="muted">Dự kiến nhận {row.cartonCount} thùng.</p>
    <FactoryCartonScanner documentId={documentId} lineCode={row.palletCode} lot={row.batchCode} sku={row.sku} disabled={busy}
      onCode={code => { draft.add(code); setReview(false); }} />
    <ScannedCartonList draft={draft} disabled={busy} />
    {scanMode && review && receivedCount < row.cartonCount && <Callout tone="warn">
      Còn {row.cartonCount - receivedCount} thùng chưa quét. Có thể quét tiếp hoặc nhập lý do rồi xác nhận thiếu.
    </Callout>}
    <label>Số thùng thực nhận <Input type="number" min={0} max={9999} step={1} required value={scanMode ? scanned.length : count}
      disabled={busy} readOnly={scanMode} onChange={event => setCount(event.target.value)} /></label>
    {short && <label>Mã {row.cartonCount - receivedCount} thùng thiếu <TextArea rows={2} value={missing}
      disabled={busy} required onChange={event => setMissing(event.target.value)} /></label>}
    {!scanMode && receivedCount > 0 && <label>Mã thùng hỏng, nếu có <TextArea rows={2} value={damaged}
      disabled={busy} onChange={event => setDamaged(event.target.value)} /></label>}
    {damagedCodes.length > 0 && <label>Vị trí cách ly <ReasonSelect required placeholder="Chọn vị trí cách ly" items={options?.quarantineLocations}
      value={location} disabled={busy} onChange={setLocation} /></label>}
    {discrepancy && (!scanMode || review) && <label>Lý do chênh lệch <ReasonSelect required placeholder="Chọn lý do chênh lệch" items={options?.discrepancyReasons}
      value={reason} disabled={busy} onChange={setReason} /></label>}
    <div className="row-wrap">
      <Button variant="primary" type="submit" loading={busy}>Xác nhận số thùng</Button>
      <Button type="button" disabled={busy} onClick={onCancel}>Hủy</Button>
    </div>
  </form>;
}
