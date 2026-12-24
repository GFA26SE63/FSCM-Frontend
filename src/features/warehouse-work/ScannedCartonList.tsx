import { Button, Checkbox } from '@/shared/ui';
import { useReceivingReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { ReasonSelect } from './ReasonSelect';
import type { useCartonScanDraft } from './useCartonScanDraft';
import './carton-scan.css';

export function ScannedCartonList({ draft, disabled }: { draft: ReturnType<typeof useCartonScanDraft>; disabled: boolean }) {
  const options = useReceivingReasonOptions().data;
  const saveError = draft.saveError && <span role="alert">Trình duyệt không lưu được lượt quét trên tab này.</span>;
  if (!draft.rows.length) return saveError || null;
  const damaged = draft.rows.filter(row => row.damaged).length;
  return <div className="stack">
    <strong>Đã quét {draft.rows.length} thùng · Đạt {draft.rows.length - damaged} · Cách ly {damaged}</strong>
    <div className="carton-scan-rows">
      <ul className="carton-scan-list">{draft.rows.map(row => <li className="carton-scan-row" key={row.code}>
        <code>{row.code}</code>
        <Checkbox label="Cách ly" ariaLabel={'Cách ly thùng ' + row.code} disabled={disabled} checked={row.damaged}
          onChange={damaged => draft.mark(row.code, { damaged })} />
        {row.damaged && <>
          <ReasonSelect ariaLabel={'Lý do cách ly ' + row.code} placeholder="Lý do cách ly" items={options?.quarantineReasons}
            value={row.reason ?? ''} disabled={disabled} required
            onChange={reason => draft.mark(row.code, { reason })} />
          <ReasonSelect ariaLabel={'Vị trí cách ly ' + row.code} placeholder="Vị trí cách ly" items={options?.quarantineLocations}
            value={row.location ?? ''} disabled={disabled} required
            onChange={location => draft.mark(row.code, { location })} />
        </>}
        <Button className="carton-scan-remove" size="sm" variant="danger" disabled={disabled}
          onClick={() => draft.remove(row.code)}>Bỏ thùng</Button>
      </li>)}</ul>
    </div>
    {saveError || <span className="muted small">Lượt quét được tự động lưu tạm trên tab này.</span>}
  </div>;
}
