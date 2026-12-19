import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { replenishmentApi } from '@/features/warehouse-work/replenishment';
import { Button, Callout, Card, Input, QueryState, SimpleTable, Tabs, ToggleSwitch } from '@/shared/ui';
import { useDisposalReasonOptions, useInventoryLockReasonOptions, type StockLockReasonOption } from '@/shared/hooks/useInventoryReasonOptions';
import { useSaveConfigurationEntries } from '../hooks';

const reasonListHint = 'Lý do hiển thị theo thứ tự các dòng. Xóa dòng để bỏ lý do. Mục Khác đã có sẵn.';

let rowSeq = 0;
const nextId = () => ++rowSeq;

type LockRow = { id: number; label: string; code: string; enabled: boolean; saved: boolean };
const newCode = () => `Custom-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;

function LockReasonsForm({ initial }: { initial: StockLockReasonOption[] }) {
  const other = initial.filter(reason => reason.code === 'Other');
  const [rows, setRows] = useState<LockRow[]>(() => initial.filter(reason => reason.code !== 'Other')
    .map(reason => ({ id: nextId(), label: reason.label, code: reason.code, enabled: reason.enabled, saved: true })));
  const save = useSaveConfigurationEntries();
  const patch = (id: number, change: Partial<LockRow>) => setRows(cur => cur.map(row => row.id === id ? { ...row, ...change } : row));
  const labels = rows.map(row => row.label.trim());
  const names = new Set(labels.map(label => label.toLowerCase()));
  const error = rows.length + other.length > 50 ? 'Nhập tối đa 50 lý do khóa hàng.'
    : labels.some(label => !label) ? 'Tên lý do không được để trống.'
    : labels.some(label => label.length > 100) ? 'Mỗi lý do được nhập tối đa 100 ký tự.'
    : names.size !== labels.length || names.has('khác') ? 'Tên lý do phải khác nhau. Mục Khác đã có sẵn.'
    : undefined;
  return <Card title="Lý do khóa hàng">
    <div className="config-section-body">
      <p className="muted small">{reasonListHint} Lý do đã lưu không xóa được vì lịch sử khóa còn dùng; hãy tắt “Đang dùng” để ngừng chọn.</p>
      <SimpleTable paginate={false} rows={rows} empty="Chưa có lý do nào." columns={[
        { header: '#', width: '48px', cell: (_row, index) => index + 1 },
        { header: 'Lý do', cell: row => <Input aria-label="Lý do khóa hàng" value={row.label} disabled={save.isPending}
          invalid={Boolean(error)} onChange={event => patch(row.id, { label: event.target.value })} /> },
        { header: 'Đang dùng', width: '120px', cell: row => <ToggleSwitch label="Đang dùng" checked={row.enabled} disabled={save.isPending}
          onChange={enabled => patch(row.id, { enabled })} /> },
        { header: '', width: '80px', cell: row => row.saved ? null : <Button size="sm" disabled={save.isPending}
          onClick={() => setRows(cur => cur.filter(item => item.id !== row.id))}>Xóa</Button> },
      ]} />
      <div className="config-actions">
        <Button disabled={save.isPending || rows.length + other.length >= 50}
          onClick={() => setRows(cur => [...cur, { id: nextId(), label: '', code: newCode(), enabled: true, saved: false }])}>Thêm lý do</Button>
      </div>
      {error && <Callout tone="danger">{error}</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending} disabled={Boolean(error)}
          onClick={() => {
            if (error) return;
            save.mutate([{ key: 'inventory.lock_reasons', value: [
              ...rows.map(({ code, label, enabled }) => ({ code, label: label.trim(), enabled })),
              ...other,
            ] }]);
          }}>
          Lưu lý do khóa hàng
        </Button>
      </div>
    </div>
  </Card>;
}

function SimpleReasonsForm({ initial, title, configKey, noun }: { initial: string[]; title: string; configKey: string; noun: string }) {
  const [rows, setRows] = useState(() => initial.map(value => ({ id: nextId(), value })));
  const save = useSaveConfigurationEntries();
  const reasons = rows.map(row => row.value.trim()).filter(Boolean);
  const names = new Set(reasons.map(reason => reason.toLowerCase()));
  const error = reasons.length > 50 ? `Nhập tối đa 50 lý do ${noun}.`
    : reasons.some(reason => reason.length > 100 || /\p{Cc}/u.test(reason))
      ? 'Mỗi lý do được nhập tối đa 100 ký tự và chỉ dùng ký tự hiển thị.'
      : names.size !== reasons.length || names.has('khác') || names.has('other')
        ? 'Tên lý do phải khác nhau. Mục Khác đã có sẵn.'
        : undefined;
  return <Card title={title}>
    <div className="config-section-body">
      <p className="muted small">{reasonListHint}</p>
      <SimpleTable paginate={false} rows={rows} empty="Chưa có lý do nào." columns={[
        { header: '#', width: '48px', cell: (_row, index) => index + 1 },
        { header: 'Lý do', cell: row => <Input aria-label={title} value={row.value} disabled={save.isPending}
          invalid={Boolean(error)} onChange={event => setRows(cur => cur.map(item => item.id === row.id ? { ...item, value: event.target.value } : item))} /> },
        { header: '', width: '80px', cell: row => <Button size="sm" disabled={save.isPending}
          onClick={() => setRows(cur => cur.filter(item => item.id !== row.id))}>Xóa</Button> },
      ]} />
      <div className="config-actions">
        <Button disabled={save.isPending || rows.length >= 50} onClick={() => setRows(cur => [...cur, { id: nextId(), value: '' }])}>Thêm lý do</Button>
      </div>
      {error && <Callout tone="danger">{error}</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending} disabled={Boolean(error)}
          onClick={() => {
            if (!error) save.mutate([{ key: configKey, value: reasons }]);
          }}>
          Lưu {title.toLowerCase()}
        </Button>
      </div>
    </div>
  </Card>;
}

export function InventoryReasonSettingsSection() {
  const [tab, setTab] = useState<'lock' | 'disposal' | 'replenishment'>('lock');
  const replenishment = useQuery({ queryKey: ['replenishment-options'], queryFn: replenishmentApi.options });
  const locks = useInventoryLockReasonOptions();
  const disposal = useDisposalReasonOptions();
  return <>
    <div className="config-subtabs">
      <Tabs variant="pills" items={[
        { key: 'lock', label: 'Lý do khóa hàng' },
        { key: 'disposal', label: 'Lý do hủy hàng' },
        { key: 'replenishment', label: 'Lý do sản xuất bù' },
      ]} value={tab} onChange={setTab} />
    </div>
    <div role="tabpanel" aria-label="Lý do khóa hàng" hidden={tab !== 'lock'} className="config-subpanel">
      <QueryState query={locks}>{reasons => <LockReasonsForm key={JSON.stringify(reasons)} initial={reasons} />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Lý do hủy hàng" hidden={tab !== 'disposal'} className="config-subpanel">
      <QueryState query={disposal}>{reasons => <SimpleReasonsForm key={JSON.stringify(reasons)} initial={reasons} title="Lý do hủy hàng" configKey="inventory.disposal_reasons" noun="hủy hàng" />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Lý do sản xuất bù" hidden={tab !== 'replenishment'} className="config-subpanel">
      <QueryState query={replenishment}>{data => <SimpleReasonsForm key={JSON.stringify(data.reasons)}
        initial={data.reasons.filter(reason => reason !== 'Khác')} title="Lý do sản xuất bù" configKey="replenishment.reasons" noun="sản xuất bù" />}</QueryState>
    </div>
  </>;
}
