import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { http } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { Button, Callout, Input, Select, SimpleTable } from '@/shared/ui';

interface QuarantinedCarton {
  id: string;
  cartonCode: string;
  reason: string | null;
  location: string | null;
  status: 'Quarantined' | 'QuarantineReleased' | 'QuarantineDisposed';
  resolutionReason: string | null;
  resolvedAt: string | null;
}

interface Resolution {
  expectedVersion: number;
  cartonId: string;
  releaseToStock: boolean;
  reason: string;
}

const statuses = {
  Quarantined: 'Đang cách ly',
  QuarantineReleased: 'Đã nhập lại tồn',
  QuarantineDisposed: 'Đã tiêu hủy',
};

export function DocumentQuarantinePanel({ id, version, busy, canResolve, resolve }: {
  id: string;
  version: number;
  busy: boolean;
  canResolve: boolean;
  resolve: (payload: Resolution) => Promise<void>;
}) {
  const query = useQuery({
    queryKey: ['document-quarantine', id, version],
    queryFn: () => http.get<QuarantinedCarton[]>(`/warehouse-documents/${id}/quarantine`).then(response => response.data),
  });
  const [cartonId, setCartonId] = useState('');
  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  if (query.isError) return <Callout tone="danger">{errorMessage(query.error)}
    <Button size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
  </Callout>;
  if (!query.data?.length) return null;
  const pending = query.data.filter(carton => carton.status === 'Quarantined');
  const selected = pending.some(carton => carton.id === cartonId);

  return <section className="stack">
    <div className="row-wrap">
      <h3 className="spacer">Hàng cách ly trên chứng từ</h3>
      <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
    </div>
    <SimpleTable rows={query.data} columns={[
      { header: 'Tem thùng', cell: row => row.cartonCode },
      { header: 'Vị trí cách ly', cell: row => row.location || '—' },
      { header: 'Lý do cách ly', cell: row => row.reason || '—' },
      { header: 'Kết quả', cell: row => <>{statuses[row.status]}{row.resolvedAt &&
        <div className="muted">{formatInstantDateTime(row.resolvedAt)} · {row.resolutionReason}</div>}</> },
    ]} />
    {canResolve && pending.length > 0 && <form className="row-wrap" onSubmit={event => {
      event.preventDefault();
      if (selected && decision && reason.trim())
        void resolve({ expectedVersion: version, cartonId, releaseToStock: decision === 'release', reason: reason.trim() });
    }}>
      <label>Tem cần xử lý <Select value={selected ? cartonId : ''} required disabled={busy}
        placeholder="Chọn tem" options={pending.map(row => ({ value: row.id, label: row.cartonCode }))}
        onChange={event => { setCartonId(event.target.value); setDecision(''); setReason(''); }} /></label>
      <label>Kết quả kiểm định <Select value={decision} required disabled={busy} placeholder="Chọn kết quả"
        options={[{ value: 'release', label: 'Đạt, nhập lại tồn' }, { value: 'dispose', label: 'Đã tiêu hủy' }]}
        onChange={event => setDecision(event.target.value)} /></label>
      <label>Lý do <Input value={reason} required maxLength={500} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
      <Button type="submit" disabled={!selected || !decision || !reason.trim()} loading={busy}>Xác nhận xử lý</Button>
    </form>}
  </section>;
}
