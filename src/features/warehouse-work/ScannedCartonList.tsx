import { useState } from 'react';
import { Button, Checkbox } from '@/shared/ui';
import { useReceivingReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { ReasonSelect } from './ReasonSelect';
import type { ScannedCarton, useCartonScanDraft } from './useCartonScanDraft';
import './carton-scan.css';

export function ScannedCartonList({ draft, disabled }: { draft: ReturnType<typeof useCartonScanDraft>; disabled: boolean }) {
  const [saved, setSaved] = useState<ScannedCarton[]>();
  const [saveError, setSaveError] = useState(false);
  const options = useReceivingReasonOptions().data;
  if (!draft.rows.length) return null;
  const damaged = draft.rows.filter(row => row.damaged).length;
  return <div className="stack">
    <strong>Đã quét {draft.rows.length} thùng · Đạt {draft.rows.length - damaged} · Cách ly {damaged}</strong>
    <div className="carton-scan-rows">
      <ul className="carton-scan-list">{draft.rows.map(row => <li className="carton-scan-row" key={row.code}>
        <code>{row.code}</code>
        <Checkbox label="Cách ly" ariaLabel={'Cách ly thùng ' + row.code} disabled={disabled} checked={row.damaged}
          onChange={damaged => { draft.mark(row.code, { damaged }); setSaved(undefined); }} />
        {row.damaged && <>
          <ReasonSelect ariaLabel={'Lý do cách ly ' + row.code} placeholder="Lý do cách ly" items={options?.quarantineReasons}
            value={row.reason ?? ''} disabled={disabled} required
            onChange={reason => { draft.mark(row.code, { reason }); setSaved(undefined); }} />
          <ReasonSelect ariaLabel={'Vị trí cách ly ' + row.code} placeholder="Vị trí cách ly" items={options?.quarantineLocations}
            value={row.location ?? ''} disabled={disabled} required
            onChange={location => { draft.mark(row.code, { location }); setSaved(undefined); }} />
        </>}
        <Button className="carton-scan-remove" size="sm" variant="danger" disabled={disabled}
          onClick={() => { draft.remove(row.code); setSaved(undefined); }}>Bỏ thùng</Button>
      </li>)}</ul>
    </div>
    <div className="row-wrap">
      <Button type="button" size="sm" disabled={disabled} onClick={() => { const success = draft.save(); setSaved(success ? draft.rows : undefined); setSaveError(!success); }}>Lưu tạm lượt quét</Button>
      {saved === draft.rows && <span role="status">Đã lưu tạm. Có thể tiếp tục quét.</span>}
      {saveError && <span role="alert">Trình duyệt không lưu được bản nháp. Danh sách vẫn còn trên màn hình.</span>}
    </div>
  </div>;
}
