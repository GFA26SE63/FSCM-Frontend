import { useSaveValidation } from '../useSaveValidation';
import { useRef, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { toVietnamDateTimeInput, vietnamDateTimeToIso } from '@/shared/lib/dates';
import { Button, Callout, Card, Chip, DateInput, DateTimeInput, FormField, Input, Select, ToggleSwitch } from '@/shared/ui';
import { useSaveBackgroundJobs } from '../hooks';
import type { BackgroundJobs, FiscalYearConfig } from '../types';
import { fiscalYearsError, integerInRange, nextFiscalYearSuggestion } from '../validation';

const timeZones = [
  { value: 'Asia/Ho_Chi_Minh', label: 'Việt Nam — Asia/Ho_Chi_Minh' },
  { value: 'Asia/Bangkok', label: 'Thái Lan — Asia/Bangkok' },
  { value: 'Asia/Singapore', label: 'Singapore — Asia/Singapore' },
  { value: 'Asia/Shanghai', label: 'Trung Quốc — Asia/Shanghai' },
  { value: 'Asia/Tokyo', label: 'Nhật Bản — Asia/Tokyo' },
  { value: 'Asia/Seoul', label: 'Hàn Quốc — Asia/Seoul' },
  { value: 'Asia/Kolkata', label: 'Ấn Độ — Asia/Kolkata' },
  { value: 'Asia/Dubai', label: 'Dubai — Asia/Dubai' },
  { value: 'Australia/Sydney', label: 'Sydney — Australia/Sydney' },
  { value: 'UTC', label: 'Giờ phối hợp quốc tế — UTC' },
  { value: 'Europe/London', label: 'London — Europe/London' },
  { value: 'Europe/Paris', label: 'Paris — Europe/Paris' },
  { value: 'America/New_York', label: 'New York — America/New_York' },
  { value: 'America/Los_Angeles', label: 'Los Angeles — America/Los_Angeles' },
];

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

export function BackgroundJobsSection({ current }: { current: BackgroundJobs }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [draft, setDraft] = useState(current);
  const nextRowKey = useRef((current.productionPlanning?.fiscalYears?.length ?? 0) + 1);
  const [nowMs] = useState(() => Date.now());
  const planning = draft.productionPlanning;
  const [fiscalRows, setFiscalRows] = useState<FiscalYearRow[]>(() =>
    (current.productionPlanning?.fiscalYears ?? []).map((y, index) => toRow(y, index + 1, nowMs)),
  );
  const [fiscalDirty, setFiscalDirty] = useState(false);
  const [pollSeconds, setPollSeconds] = useState(String(current.inventoryOutbox.pollIntervalSeconds));
  const [batchSize, setBatchSize] = useState(String(current.inventoryOutbox.batchSize));
  const save = useSaveBackgroundJobs();
  let validZone = true;
  try { new Intl.DateTimeFormat('vi-VN', { timeZone: draft.dateTracker.timeZone }).format(); }
  catch { validZone = false; }
  const options = timeZones.some(zone => zone.value === current.dateTracker.timeZone) ? timeZones
    : [{ value: current.dateTracker.timeZone, label: current.dateTracker.timeZone }, ...timeZones];

  const fiscalPayload = fiscalRows.map(toPayload);
  const planningChanged = !!planning && (fiscalDirty || planning.enabled !== current.productionPlanning?.enabled);
  const fiscalProblem = isAdmin && planningChanged ? fiscalYearsError(fiscalPayload) : undefined;
  const valid = validZone && draft.dateTracker.timeZone.trim() !== ''
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(draft.dateTracker.runAtLocalTime)
    && integerInRange(pollSeconds, 1, 300) && integerInRange(batchSize, 1, 500)
    && !fiscalProblem;
  const { showErrors, validate } = useSaveValidation(valid, draft, fiscalRows, pollSeconds, batchSize);

  function updateRow(key: number, patch: Partial<FiscalYearRow>) {
    setFiscalDirty(true);
    setFiscalRows(rows => rows.map(r => (r.key === key && !r.locked ? { ...r, ...patch } : r)));
  }

  function addFiscalYear() {
    const suggestion = nextFiscalYearSuggestion(fiscalPayload);
    setFiscalDirty(true);
    setFiscalRows(rows => [...rows, toRow(suggestion, nextRowKey.current++, nowMs)]);
  }

  function removeRow(key: number) {
    setFiscalDirty(true);
    setFiscalRows(rows => rows.filter(r => r.key !== key || r.locked));
  }

  return <div className="config-sections">
    {isAdmin && <Card title="Lập kế hoạch sản xuất tự động" actions={planning && (
      <Button onClick={addFiscalYear} disabled={fiscalRows.length >= 50}>+ Thêm năm tài chính</Button>
    )}>
      {planning ? <div className="config-section-body">
        <ToggleSwitch label="Tự động lập và công bố kế hoạch theo năm tài chính" checked={planning.enabled}
          onChange={enabled => setDraft({ ...draft, productionPlanning: { ...planning, enabled } })} />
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
        <p className="muted small">
          Hệ thống chỉ lập lịch theo từng năm tài chính sau khi năm liền trước đã qua thời điểm chốt sổ.
          Mọi đơn của năm mới hoặc phân bổ kho ghi nhận từ thời điểm chốt sổ trở đi sẽ bị khóa khỏi dữ liệu lập lịch.
          Năm đã chốt không thể sửa hoặc xóa.
        </p>
      </div> : <Callout tone="warn">Chưa có cấu hình lập kế hoạch sản xuất trên máy chủ.</Callout>}
    </Card>}
    <Card title="Kiểm tra hạn sử dụng lô hàng">
      <div className="config-section-body">
        <ToggleSwitch label="Bật kiểm tra hạn sử dụng lô hàng" checked={draft.dateTracker.enabled} onChange={enabled => setDraft({ ...draft, dateTracker: { ...draft.dateTracker, enabled } })} />
        <div className="config-fields config-fields--two">
          <FormField label="Múi giờ chạy tác vụ" hint="Ngày nghiệp vụ HSD vẫn tính theo giờ Việt Nam.">
            <Select options={options} value={draft.dateTracker.timeZone} onChange={e => setDraft({ ...draft, dateTracker: { ...draft.dateTracker, timeZone: e.target.value } })} />
          </FormField>
          <FormField label="Giờ chạy hằng ngày" hint="Định dạng HH:mm; tác vụ chạy bù nếu bỏ lỡ giờ chạy.">
            <Input type="time" value={draft.dateTracker.runAtLocalTime} onChange={e => setDraft({ ...draft, dateTracker: { ...draft.dateTracker, runAtLocalTime: e.target.value } })} />
          </FormField>
        </div>
      </div>
    </Card>
    <Card title="Thông báo lô hàng hết hạn">
      <div className="config-section-body">
        <ToggleSwitch label="Bật thông báo lô hàng hết hạn" checked={draft.inventoryOutbox.enabled} onChange={enabled => setDraft({ ...draft, inventoryOutbox: { ...draft.inventoryOutbox, enabled } })} />
        <div className="config-fields config-fields--two">
          <FormField label="Chu kỳ kiểm tra (giây)" hint="Từ 1 đến 300 giây."><Input inputMode="numeric" value={pollSeconds} onChange={e => setPollSeconds(e.target.value)} /></FormField>
          <FormField label="Số thông điệp tối đa mỗi lượt" hint="Từ 1 đến 500."><Input inputMode="numeric" value={batchSize} onChange={e => setBatchSize(e.target.value)} /></FormField>
        </div>
      </div>
    </Card>
    <Card title="Phục hồi phân bổ bị gián đoạn">
      <div className="config-section-body">
        <ToggleSwitch label="Bật phục hồi phân bổ bị gián đoạn" checked={draft.allocationRecovery.enabled} onChange={enabled => setDraft({ ...draft, allocationRecovery: { enabled } })} />
        <p className="muted small">Tự thử lại các lần phân bổ bị gián đoạn, chu kỳ kiểm tra 1 phút.</p>
      </div>
    </Card>
    {showErrors && <Callout tone="danger">{fiscalProblem ?? 'Kiểm tra múi giờ, giờ chạy và giới hạn số của từng trường.'}</Callout>}
    <div className="config-actions">
      <Button variant="primary" loading={save.isPending} onClick={() => {
        if (save.isPending || !validate()) return;
        save.mutate({
          dateTracker: draft.dateTracker, allocationRecovery: draft.allocationRecovery,
          ...(isAdmin && planning && planningChanged ? {
            productionPlanning: { enabled: planning.enabled, fiscalYears: fiscalPayload },
          } : {}),
          inventoryOutbox: { ...draft.inventoryOutbox, pollIntervalSeconds: Number(pollSeconds), batchSize: Number(batchSize) },
        });
      }}>Lưu cấu hình tác vụ nền</Button>
    </div>
  </div>;
}
