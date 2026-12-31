import { useBulkDelete } from '../useBulkDelete';
import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { Button, Callout, Card, FormField, Input, QueryState, SimpleTable, Tabs, ToggleSwitch } from '@/shared/ui';
import { useDisposalReasonSettings, useInventoryLockReasonOptions, useReceivingReasonSettings, useReplenishmentReasonSettings, type ReasonSetting, type StockLockReasonOption } from '@/shared/hooks/useInventoryReasonOptions';
import { useSaveConfigurationEntries, useSettings } from '../hooks';
import { ReturnReasonSettings } from './ReturnReasonSettings';


let rowSeq = 0;
const nextId = () => ++rowSeq;

type LockRow = { id: number; label: string; code: string; enabled: boolean; saved: boolean };
const newCode = () => `Custom-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;

function LockReasonsForm({ initial }: { initial: StockLockReasonOption[] }) {
  const other = initial.filter(reason => reason.code === 'Other');
  // Lý do đã xóa được gửi lại ở dạng archived để lịch sử khóa còn tên.
  const archived = initial.filter(reason => reason.archived);
  const [removed, setRemoved] = useState<StockLockReasonOption[]>([]);
  const [rows, setRows] = useState<LockRow[]>(() => initial.filter(reason => reason.code !== 'Other' && !reason.archived)
    .map(reason => ({ id: nextId(), label: reason.label, code: reason.code, enabled: reason.enabled, saved: true })));
  const dirty = removed.length > 0 || JSON.stringify(rows.map(({ code, label, enabled }) => ({ code, label: label.trim(), enabled }))) !== JSON.stringify(initial.filter(reason => reason.code !== 'Other' && !reason.archived).map(({ code, label, enabled }) => ({ code, label, enabled })));
  const save = useSaveConfigurationEntries();
  const patch = (id: number, change: Partial<LockRow>) => setRows(cur => cur.map(row => row.id === id ? { ...row, ...change } : row));
  const labels = rows.map(row => row.label.trim());
  const names = new Set(labels.map(label => label.toLowerCase()));
  const error = rows.length + other.length + archived.length + removed.length > 50 ? 'Nhập tối đa 50 lý do khóa hàng.'
    : labels.some(label => !label) ? 'Tên lý do không được để trống.'
    : labels.some(label => label.length > 100) ? 'Mỗi lý do được nhập tối đa 100 ký tự.'
    : names.size !== labels.length || names.has('khác') ? 'Tên lý do phải khác nhau. Mục Khác đã có sẵn.'
    : undefined;
  const { showErrors, validate } = useSaveValidation(!error, rows);
  const bulk = useBulkDelete(rows, indexes => {
    const archivedRows = rows.filter((row, index) => row.saved && indexes.has(index));
    setRemoved(current => [...current, ...archivedRows.map(row => ({
      code: row.code, label: row.label.trim() || row.code, enabled: false, archived: true,
    }))]);
    setRows(current => current.filter((_, index) => !indexes.has(index)));
  }, { pending: save.isPending, inHeader: true });
  return <Card title="Lý do khóa hàng" actions={<Button variant="primary" disabled={save.isPending || rows.length + other.length + archived.length + removed.length >= 50}
          onClick={() => setRows(cur => [...cur, { id: nextId(), label: '', code: newCode(), enabled: true, saved: false }])}>Thêm lý do</Button>}>
    <div className="config-section-body">
      <SimpleTable paginate={false} rows={rows} empty="Chưa có lý do nào." columns={[
        bulk.column,
        { header: 'STT', cell: (_row, index) => index + 1 },
        { header: 'Lý do', cell: row => <Input aria-label="Lý do khóa hàng" value={row.label} disabled={save.isPending}
          invalid={showErrors} onChange={event => patch(row.id, { label: event.target.value })} /> },
        { header: 'Đang dùng', cell: row => <ToggleSwitch hideLabel label={`Áp dụng lý do ${row.label.trim() || 'mới'}`} checked={row.enabled} disabled={save.isPending}
          onChange={enabled => patch(row.id, { enabled })} /> },
        { header: 'Thao tác', width: '100px', cell: (_, index) => <Button size="sm" variant="danger" disabled={save.isPending}
          onClick={() => bulk.remove([index])}>Xóa</Button> },
      ]} />
      {bulk.actions}
      {showErrors && <Callout tone="danger">{error}</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions config-save-actions">
        {bulk.footerDelete}
        <Button variant="primary" disabled={!dirty} loading={save.isPending}
          onClick={() => {
            if (!validate()) return;
            save.mutate([{ key: 'inventory.lock_reasons', value: [
              ...rows.map(({ code, label, enabled }) => ({ code, label: label.trim(), enabled })),
              ...archived, ...removed,
              ...other,
            ] }]);
          }}>
          Lưu
        </Button>
      </div>
    </div>
  </Card>;
}

function SimpleReasonsForm({ initial, title, configKey, noun, reserveOther = true }: {
  initial: ReasonSetting[]; title: string; configKey: string; noun: string; reserveOther?: boolean;
}) {
  const [rows, setRows] = useState(() => initial.map(reason => ({ id: nextId(), value: reason.label, enabled: reason.enabled })));
  const dirty = rows.length !== initial.length || rows.some((row, index) => row.value.trim() !== initial[index]?.label || row.enabled !== initial[index]?.enabled);
  const save = useSaveConfigurationEntries();
  const patch = (id: number, change: Partial<{ value: string; enabled: boolean }>) =>
    setRows(cur => cur.map(item => item.id === id ? { ...item, ...change } : item));
  const reasons = rows.map(row => ({ label: row.value.trim(), enabled: row.enabled }));
  const names = new Set(reasons.map(reason => reason.label.toLowerCase()));
  const error = reasons.length > 50 ? `Nhập tối đa 50 lý do ${noun}.`
    : reasons.some(reason => !reason.label) ? 'Tên lý do không được để trống.'
    : reasons.some(reason => reason.label.length > 100 || /\p{Cc}/u.test(reason.label))
      ? 'Mỗi lý do được nhập tối đa 100 ký tự và chỉ dùng ký tự hiển thị.'
      : names.size !== reasons.length || (reserveOther && (names.has('khác') || names.has('other')))
        ? `Tên phải khác nhau.${reserveOther ? ' Mục Khác đã có sẵn.' : ''}`
        : undefined;
  const { showErrors, validate } = useSaveValidation(!error, rows);
  const bulk = useBulkDelete(rows, indexes => setRows(current => current.filter((_, index) => !indexes.has(index))), { pending: save.isPending, inHeader: true });
  return <Card title={title} actions={<Button variant="primary" disabled={save.isPending || rows.length >= 50} onClick={() => setRows(cur => [...cur, { id: nextId(), value: '', enabled: true }])}>Thêm lý do</Button>}>
    <div className="config-section-body">
      <SimpleTable paginate={false} rows={rows} empty="Chưa có lý do nào." columns={[
        bulk.column,
        { header: 'STT', cell: (_row, index) => index + 1 },
        { header: 'Lý do', cell: row => <Input aria-label={title} value={row.value} disabled={save.isPending}
          invalid={showErrors} onChange={event => patch(row.id, { value: event.target.value })} /> },
        { header: 'Đang dùng', cell: row => <ToggleSwitch hideLabel label={`Áp dụng lý do ${row.value.trim() || 'mới'}`} checked={row.enabled} disabled={save.isPending}
          onChange={enabled => patch(row.id, { enabled })} /> },
        { header: 'Thao tác', width: '100px', cell: (_, index) => <Button size="sm" variant="danger" disabled={save.isPending}
          onClick={() => bulk.remove([index])}>Xóa</Button> },
      ]} />
      {bulk.actions}
      {showErrors && <Callout tone="danger">{error}</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions config-save-actions">
        {bulk.footerDelete}
        <Button variant="primary" disabled={!dirty} loading={save.isPending}
          onClick={() => {
            if (validate()) save.mutate([{ key: configKey, value: reasons }]);
          }}>
          Lưu
        </Button>
      </div>
    </div>
  </Card>;
}

function ComplaintImageLimitForm({ initial }: { initial: number }) {
  const [value, setValue] = useState(String(initial));
  const save = useSaveConfigurationEntries();
  const limit = Number(value);
  const valid = Number.isInteger(limit) && limit >= 1;
  return <Card title="Số ảnh bằng chứng tối đa">
    <div className="stack">
      <FormField label="Áp dụng cho khiếu nại và kiểm hàng khi nhận">
        <Input type="number" min={1} value={value} onChange={e => setValue(e.target.value)} />
      </FormField>
      {!valid && <Callout tone="danger">Nhập số nguyên từ 1 trở lên.</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending} disabled={!valid || value === String(initial)}
          onClick={() => save.mutate([{ key: 'complaint.max_evidence_images', value: limit }])}>Lưu</Button>
      </div>
    </div>
  </Card>;
}

export function InventoryReasonSettingsSection() {
  const [tab, setTab] = useState<'lock' | 'disposal' | 'returns' | 'replenishment' | 'quarantineReason' | 'quarantineLocation' | 'discrepancy' | 'returnDiscrepancy' | 'evidenceLimit'>('lock');
  const settings = useSettings();
  const receiving = useReceivingReasonSettings();
  const replenishment = useReplenishmentReasonSettings();
  const locks = useInventoryLockReasonOptions();
  const disposal = useDisposalReasonSettings();
  return <>
    <div className="config-subtabs config-subtabs--scroll">
      <Tabs variant="pills" items={[
        { key: 'lock', label: 'Lý do khóa hàng' },
        { key: 'disposal', label: 'Lý do hủy hàng' },
        { key: 'returns', label: 'Lý do hoàn hàng' },
        { key: 'replenishment', label: 'Lý do sản xuất bù' },
        { key: 'quarantineReason', label: 'Lý do cách ly' },
        { key: 'quarantineLocation', label: 'Vị trí cách ly' },
        { key: 'discrepancy', label: 'Lý do chênh lệch nhận hàng' },
        { key: 'returnDiscrepancy', label: 'Lý do chênh lệch nhập trả' },
        { key: 'evidenceLimit', label: 'Ảnh bằng chứng' },
      ]} value={tab} onChange={setTab} />
    </div>
    <div role="tabpanel" aria-label="Lý do khóa hàng" hidden={tab !== 'lock'} className="config-subpanel">
      <QueryState query={locks}>{reasons => <LockReasonsForm key={JSON.stringify(reasons)} initial={reasons} />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Lý do hủy hàng" hidden={tab !== 'disposal'} className="config-subpanel">
      <QueryState query={disposal}>{reasons => <SimpleReasonsForm key={JSON.stringify(reasons)} initial={reasons} title="Lý do hủy hàng" configKey="inventory.disposal_reasons" noun="hủy hàng" />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Lý do hoàn hàng" hidden={tab !== 'returns'} className="config-subpanel">
      <ReturnReasonSettings active={tab === 'returns'} />
    </div>
    <div role="tabpanel" aria-label="Lý do sản xuất bù" hidden={tab !== 'replenishment'} className="config-subpanel">
      <QueryState query={replenishment}>{reasons => <SimpleReasonsForm key={JSON.stringify(reasons)}
        initial={reasons} title="Lý do sản xuất bù" configKey="replenishment.reasons" noun="sản xuất bù" />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Ảnh bằng chứng" hidden={tab !== 'evidenceLimit'} className="config-subpanel">
      {tab === 'evidenceLimit' && <QueryState query={settings}>{s => <ComplaintImageLimitForm key={s.maxComplaintImages} initial={s.maxComplaintImages ?? 5} />}</QueryState>}
    </div>
    {([
      ['quarantineReason', 'Lý do cách ly', 'receiving.quarantine_reasons', 'cách ly', 'quarantineReasons'],
      ['quarantineLocation', 'Vị trí cách ly', 'receiving.quarantine_locations', 'vị trí cách ly', 'quarantineLocations'],
      ['discrepancy', 'Lý do chênh lệch nhận hàng', 'receiving.discrepancy_reasons', 'chênh lệch', 'discrepancyReasons'],
      ['returnDiscrepancy', 'Lý do chênh lệch nhập trả', 'receiving.return_discrepancy_reasons', 'chênh lệch nhập trả', 'returnDiscrepancyReasons'],
    ] as const).map(([key, title, configKey, noun, field]) =>
      <div key={key} role="tabpanel" aria-label={title} hidden={tab !== key} className="config-subpanel">
        <QueryState query={receiving}>{lists => <SimpleReasonsForm key={JSON.stringify(lists[field])} initial={lists[field]}
          title={title} configKey={configKey} noun={noun} reserveOther={false} />}</QueryState>
      </div>)}
  </>;
}
