import { useState } from 'react';
import { Button, FormField, Input, SimpleTable } from '@/shared/ui';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { PalletCamera } from './PalletCamera';

export interface TransferReceiptCarton {
  id: string;
  cartonId: string;
  lineId: string;
  scannedAt: string | null;
  receiptDisposition?: 'Accepted' | 'Damaged' | 'Missing' | null;
  receiptReason?: string | null;
  quarantineLocation?: string | null;
}

type CartonException = {
  cartonCode: string;
  disposition: 'Damaged' | 'Missing';
  reason: string;
  quarantineLocation: string;
};

export type TransferSupplement = {
  receiptId: string;
  receiptCode: string;
  cartonCode: string;
  disposition: 'Accepted' | 'Damaged';
};

export type TransferSupplementRequest = { cartonCode: string; reason: string; quarantineLocation?: string };

export function TransferReceipt({ cartons, supplements = [], editable, canSupplement, posted, busy, sku, scan, post, postSupplement }: {
  cartons: TransferReceiptCarton[];
  supplements?: TransferSupplement[];
  editable: boolean;
  canSupplement: boolean;
  posted: boolean;
  busy: boolean;
  sku: (carton: TransferReceiptCarton) => string | undefined;
  scan: (code: string) => Promise<void>;
  post: (exceptions: CartonException[]) => Promise<void>;
  postSupplement: (receipt: TransferSupplementRequest) => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [drafts, setDrafts] = useState<Record<string, CartonException>>({});
  const pending = cartons.filter(c => !c.receiptDisposition);
  const eligibleDraft = (c: TransferReceiptCarton) => {
    const draft = drafts[c.cartonId];
    return !c.receiptDisposition && draft?.disposition === (c.scannedAt ? 'Damaged' : 'Missing') ? draft : undefined;
  };
  const exceptions = pending.flatMap(c => {
    const draft = eligibleDraft(c);
    return draft ? [draft] : [];
  });
  const accounted = pending.filter(c => c.scannedAt || eligibleDraft(c)).length;
  const valid = exceptions.every(c => c.reason.trim() && (c.disposition === 'Missing' || c.quarantineLocation.trim()));
  const supplemented = new Map(supplements.map(row => [row.cartonCode, row]));
  const accepted = cartons.filter(c => c.receiptDisposition === 'Accepted' || posted && !c.receiptDisposition && c.scannedAt).length
    + supplements.filter(row => row.disposition === 'Accepted').length;
  const damaged = cartons.filter(c => c.receiptDisposition === 'Damaged').length
    + supplements.filter(row => row.disposition === 'Damaged').length;
  const missing = cartons.filter(c => c.receiptDisposition === 'Missing' && !supplemented.has(c.cartonId));

  return <section aria-label="Kiểm đếm thùng luân chuyển">
    <h3>Kiểm đếm thùng luân chuyển</h3>
    <p>Đạt {accepted} · Cách ly {damaged} · Thiếu {missing.length} · Chờ ghi nhận {cartons.length - accepted - damaged - missing.length}</p>
    {editable && <>
      <p>Quét thùng đã đến. Chọn cách ly cho thùng hỏng đã quét hoặc xác nhận thiếu cho thùng chưa đến. Các thùng còn chờ có thể được ghi nhận sau.</p>
      <PalletCamera target="thùng" disabled={busy} onScan={scan} />
      <form className="row-wrap" style={{ gap: 12, margin: '14px 0' }} onSubmit={e => {
        e.preventDefault();
        if (code.trim()) void scan(code.trim()).then(() => setCode(''));
      }}>
        <FormField label="Mã thùng / QR"><Input autoComplete="off" value={code} onChange={e => setCode(e.target.value)} disabled={busy} /></FormField>
        <Button disabled={busy || !code.trim()} type="submit">Ghi nhận thùng</Button>
      </form>
    </>}
    <SimpleTable rows={cartons} columns={[
      { header: 'Mã thùng / QR', cell: c => c.cartonId },
      { header: 'SKU', cell: sku },
      { header: 'Quét lúc', cell: c => c.scannedAt ? formatInstantDateTime(c.scannedAt) : 'Chờ quét' },
      { header: 'Kết quả', cell: c => {
        const draft = eligibleDraft(c);
        if (c.receiptDisposition === 'Damaged') return `Cách ly · ${c.quarantineLocation} · ${c.receiptReason}`;
        if (c.receiptDisposition === 'Missing') {
          const supplement = supplemented.get(c.cartonId);
          return supplement
            ? `Đã nhận bổ sung · ${supplement.receiptCode} · ${supplement.disposition === 'Accepted' ? 'Đạt' : 'Cách ly'} (ban đầu thiếu: ${c.receiptReason})`
            : `Thiếu · ${c.receiptReason}`;
        }
        if (c.receiptDisposition === 'Accepted' || posted && c.scannedAt) return 'Đạt · Đã nhập kho';
        if (!editable) return c.scannedAt ? 'Đã quét' : 'Chờ quét';
        return <div>
          <label>
            <input type="checkbox" checked={!!draft} disabled={busy} onChange={e => {
              if (e.target.checked) setDrafts({ ...drafts, [c.cartonId]: {
                cartonCode: c.cartonId, disposition: c.scannedAt ? 'Damaged' : 'Missing', reason: '', quarantineLocation: '',
              } });
              else {
                const next = { ...drafts };
                delete next[c.cartonId];
                setDrafts(next);
              }
            }} />
            {c.scannedAt ? 'Hỏng · cách ly' : 'Xác nhận thiếu'}
          </label>
          {draft && <div className="row-wrap">
            <FormField label="Lý do"><Input maxLength={300} value={draft.reason} disabled={busy} onChange={e =>
              setDrafts({ ...drafts, [c.cartonId]: { ...draft, reason: e.target.value } })} /></FormField>
            {draft.disposition === 'Damaged' && <FormField label="Vị trí cách ly"><Input maxLength={100} value={draft.quarantineLocation} disabled={busy} onChange={e =>
              setDrafts({ ...drafts, [c.cartonId]: { ...draft, quarantineLocation: e.target.value } })} /></FormField>}
          </div>}
        </div>;
      } },
    ]} />
    {editable && <Button type="button" variant="primary" disabled={busy || accounted === 0 || !valid} onClick={() => void post(exceptions)}>
      {accounted > 0 && accounted === pending.length ? 'Ghi nhận và hoàn tất phiếu nhập' : 'Ghi nhận đợt nhập'}
    </Button>}
    {canSupplement && missing.length > 0 &&
      <ReceiveLateCarton key={missing.length} busy={busy} missing={missing} post={postSupplement} />}
  </section>;
}

function ReceiveLateCarton({ busy, missing, post }: {
  busy: boolean;
  missing: TransferReceiptCarton[];
  post: (receipt: TransferSupplementRequest) => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [quarantine, setQuarantine] = useState(false);
  const [location, setLocation] = useState('');
  const cartonCode = code.trim();
  const matched = missing.some(row => row.cartonId === cartonCode);
  const canPost = matched && reason.trim() && (!quarantine || location.trim());

  return <section aria-label="Nhận bổ sung thùng điều chuyển">
    <h4>Nhận bổ sung thùng đã báo thiếu</h4>
    <PalletCamera target="thùng" disabled={busy} onScan={async value => setCode(value.trim())} />
    <form className="row-wrap" style={{ gap: 12, margin: '14px 0' }} onSubmit={event => {
      event.preventDefault();
      if (canPost && !busy) void post({
        cartonCode, reason: reason.trim(), quarantineLocation: quarantine ? location.trim() : undefined,
      });
    }}>
      <FormField label="Mã thùng đến muộn"><Input value={code} maxLength={120} disabled={busy} onChange={event => setCode(event.target.value)} /></FormField>
      <FormField label="Lý do nhận bổ sung"><Input value={reason} maxLength={300} disabled={busy} onChange={event => setReason(event.target.value)} /></FormField>
      <label><input type="checkbox" checked={quarantine} disabled={busy} onChange={event => setQuarantine(event.target.checked)} /> Đưa vào cách ly</label>
      {quarantine && <FormField label="Vị trí cách ly"><Input value={location} maxLength={100} disabled={busy} onChange={event => setLocation(event.target.value)} /></FormField>}
      {cartonCode && !matched && <p role="status">Tem này không còn trong số thùng thiếu trên phiếu.</p>}
      <Button type="submit" disabled={busy || !canPost}>Ghi sổ phiếu nhận bổ sung</Button>
    </form>
  </section>;
}
