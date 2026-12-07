import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { Button, Callout, Input, QueryState, SimpleTable, TextArea } from '@/shared/ui';
import { formatDate } from '@/shared/lib/dates';
import { PalletReceiving } from './PalletReceiving';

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

const isFactoryCartonLine = (code: string) => code.startsWith('CDL-');

export function FactoryCartonReceiving(props: {
  documentId: string;
  version: number;
  receivedCount: number;
  editable: boolean;
  initialCode: string;
}) {
  const { documentId, version, editable } = props;
  const { user } = useAuth();
  const client = useQueryClient();
  const path = `/warehouse-documents/${documentId}`;
  const expected = useQuery({
    queryKey: ['factory-carton-expectation', documentId],
    queryFn: () => http.get<Expectation>(`${path}/expected-pallets`).then(response => response.status === 204 ? null : response.data),
  });
  const [editing, setEditing] = useState<string>();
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
      setEditing(undefined);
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
  if (!expectation?.pallets.some(row => isFactoryCartonLine(row.palletCode))) return <PalletReceiving {...props} />;
  const selected = expectation.pallets.find(row => !row.received && row.palletId === editing);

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
        <Button size="sm" disabled={busy} onClick={() => { setEditing(row.palletId); setError(''); }}>Kiểm đếm</Button> }] : []),
    ]} />
    {selected && canCount && <CartonCountForm key={selected.palletId} row={selected} busy={busy} onCancel={() => setEditing(undefined)}
      onSubmit={line => void update(() => {
        const body = { expectedVersion: version, line: { ...line, lineId: selected.palletId } };
        const fingerprint = JSON.stringify(body);
        if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, requestId: crypto.randomUUID() };
        return http.post(`${path}/receive-cartons`, { ...body, requestId: request.current.requestId });
      })} />}
    {canPost && <div><Button variant="primary" disabled={!expectation.allReceived || busy}
      onClick={() => void update(() => http.post(`${path}/post`, { expectedVersion: version }))}>Hoàn tất phiếu nhập kho</Button></div>}
  </section>;
}

function CartonCountForm({ row, busy, onCancel, onSubmit }: {
  row: ExpectedLine;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (line: { receivedCount: number; missingCodes: string[]; damagedCodes: string[]; reason: string; quarantineLocation: string }) => void;
}) {
  const [count, setCount] = useState('');
  const [missing, setMissing] = useState('');
  const [damaged, setDamaged] = useState('');
  const [reason, setReason] = useState('');
  const [location, setLocation] = useState('');
  const receivedCount = Number(count);
  const short = count !== '' && receivedCount > 0 && receivedCount < row.cartonCount;
  const damagedCodes = receivedCount > 0 ? cartonCodes(damaged) : [];
  const discrepancy = count !== '' && (receivedCount !== row.cartonCount || damagedCodes.length > 0);

  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    onSubmit({ receivedCount, missingCodes: short ? cartonCodes(missing) : [], damagedCodes,
      reason: discrepancy ? reason.trim() : '', quarantineLocation: damagedCodes.length ? location.trim() : '' });
  }}>
    <h4>{row.sku} · {row.batchCode}</h4>
    <label>Số thùng thực nhận <Input type="number" min={0} max={9999} step={1} required value={count}
      disabled={busy} onChange={event => setCount(event.target.value)} /></label>
    {short && <label>Mã {row.cartonCount - receivedCount} thùng thiếu <TextArea rows={2} value={missing}
      disabled={busy} required onChange={event => setMissing(event.target.value)} /></label>}
    {receivedCount > 0 && <label>Mã thùng hỏng, nếu có <TextArea rows={2} value={damaged}
      disabled={busy} onChange={event => setDamaged(event.target.value)} /></label>}
    {damagedCodes.length > 0 && <label>Vị trí cách ly <Input maxLength={100} required value={location}
      disabled={busy} onChange={event => setLocation(event.target.value)} /></label>}
    {discrepancy && <label>Lý do chênh lệch <Input maxLength={300} required value={reason}
      disabled={busy} onChange={event => setReason(event.target.value)} /></label>}
    <div className="row-wrap">
      <Button variant="primary" type="submit" loading={busy}>Xác nhận số thùng</Button>
      <Button type="button" disabled={busy} onClick={onCancel}>Hủy</Button>
    </div>
  </form>;
}
