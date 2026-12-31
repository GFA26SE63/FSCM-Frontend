import { useSaveValidation } from '../useSaveValidation';
import { useRef, useState } from 'react';
import { toVietnamDateTimeInput, vietnamDateTimeToIso } from '@/shared/lib/dates';
import { Button, Callout, Card, Chip, DateInput, DateTimeInput, Input, ToggleSwitch } from '@/shared/ui';
import { useSaveBackgroundJobs } from '../hooks';
import type { BackgroundJobs, FiscalYearConfig } from '../types';
import { fiscalYearsError, nextFiscalYearSuggestion } from '../validation';

interface FiscalYearRow {
  key: number;
  code: string;
  startDate: string;
  endDate: string;
  closingLocal: string;
  locked: boolean;
  closingAt?: string;
}

function toRow(year: FiscalYearConfig, key: number, nowMs: number): FiscalYearRow {
  const closingMs = Date.parse(year.closingAt);
  const locked = Number.isFinite(closingMs) && nowMs >= closingMs;
  return {
    key,
    code: year.code,
    startDate: year.startDate,
    endDate: year.endDate,
    closingLocal: Number.isFinite(closingMs) ? toVietnamDateTimeInput(year.closingAt).slice(0, 16) : '',
    locked,
    closingAt: locked ? year.closingAt : undefined,
  };
}

function toPayload(row: FiscalYearRow): FiscalYearConfig {
  let closingAt = row.closingAt ?? '';
  if (!row.locked) {
    try { closingAt = row.closingLocal ? vietnamDateTimeToIso(row.closingLocal) : ''; }
    catch { closingAt = ''; }
  }
  return {
    code: row.code.trim().toUpperCase(),
    startDate: row.startDate,
    endDate: row.endDate,
    closingAt,
  };
}

export function FiscalYearSettings({ current }: { current: BackgroundJobs['productionPlanning'] }) {
  const [planning, setPlanning] = useState(current);
  const nextRowKey = useRef((current?.fiscalYears?.length ?? 0) + 1);
  const [nowMs] = useState(() => Date.now());
  const [fiscalRows, setFiscalRows] = useState<FiscalYearRow[]>(() =>
    (current?.fiscalYears ?? []).map((y, index) => toRow(y, index + 1, nowMs)),
  );
  const save = useSaveBackgroundJobs();
  const fiscalPayload = fiscalRows.map(toPayload);
  const planningChanged = !!planning && (JSON.stringify(fiscalPayload) !== JSON.stringify((current?.fiscalYears ?? []).map((year, index) => toPayload(toRow(year, index + 1, nowMs)))) || planning.enabled !== current?.enabled);
  const fiscalProblem = planningChanged ? fiscalYearsError(fiscalPayload) : undefined;
  const { showErrors, validate } = useSaveValidation(!fiscalProblem, planning, fiscalRows);

  function updateRow(key: number, patch: Partial<FiscalYearRow>) {
    setFiscalRows(rows => rows.map(r => (r.key === key && !r.locked ? { ...r, ...patch } : r)));
  }

  function addFiscalYear() {
    const suggestion = nextFiscalYearSuggestion(fiscalPayload);
    setFiscalRows(rows => [...rows, toRow(suggestion, nextRowKey.current++, nowMs)]);
  }

  function removeRow(key: number) {
    setFiscalRows(rows => rows.filter(r => r.key !== key || r.locked));
  }

  return <div className="config-sections">
    <Card title="Lập kế hoạch sản xuất tự động" actions={planning && (
      <Button variant="primary" onClick={addFiscalYear} disabled={fiscalRows.length >= 50}>+ Thêm năm tài chính</Button>
    )}>
      {planning ? <div className="config-section-body">
        <ToggleSwitch label="Tự động lập và công bố kế hoạch theo năm tài chính" checked={planning.enabled}
          onChange={enabled => setPlanning({ ...planning, enabled })} />
        <div className="tbl-wrap config-fiscal-years">
          <table className="tbl compact">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Từ ngày</th>
                <th>Tới ngày</th>
                <th>Thời điểm chốt sổ (giờ VN)</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {fiscalRows.length === 0 ? (
                <tr><td colSpan={6} className="muted">Chưa cấu hình năm tài chính. Bấm &ldquo;+ Thêm năm tài chính&rdquo; để tạo mới.</td></tr>
              ) : fiscalRows.map(row => (
                <tr key={row.key}>
                  <td>
                    <Input aria-label="Mã năm tài chính" value={row.code} disabled={row.locked} maxLength={20}
                      onChange={e => updateRow(row.key, { code: e.target.value })} />
                  </td>
                  <td>
                    <DateInput aria-label={`Từ ngày · ${row.code || 'năm tài chính'}`} value={row.startDate}
                      disabled={row.locked} required onChange={startDate => updateRow(row.key, { startDate })} />
                  </td>
                  <td>
                    <DateInput aria-label={`Tới ngày · ${row.code || 'năm tài chính'}`} value={row.endDate}
                      disabled={row.locked} required onChange={endDate => updateRow(row.key, { endDate })} />
                  </td>
                  <td>
                    <DateTimeInput aria-label={`Thời điểm chốt sổ · ${row.code || 'năm tài chính'}`}
                      value={row.closingLocal} disabled={row.locked} required
                      onChange={closingLocal => updateRow(row.key, { closingLocal })} />
                  </td>
                  <td>
                    <Chip tone={row.locked ? 'dark' : 'ok'}>{row.locked ? 'Đã chốt' : 'Đang mở'}</Chip>
                  </td>
                  <td>
                    <Button disabled={row.locked} onClick={() => removeRow(row.key)}>Xóa</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {showErrors && fiscalProblem && <Callout tone="danger">{fiscalProblem}</Callout>}
        <div className="config-actions config-save-actions">
          <Button variant="primary" loading={save.isPending} disabled={!planningChanged} onClick={() => {
            if (!save.isPending && validate()) save.mutate({ productionPlanning: { enabled: planning.enabled, fiscalYears: fiscalPayload } });
          }}>Lưu</Button>
        </div>
      </div> : <Callout tone="warn">Chưa có cấu hình lập kế hoạch sản xuất trên máy chủ.</Callout>}
    </Card>
  </div>;
}
