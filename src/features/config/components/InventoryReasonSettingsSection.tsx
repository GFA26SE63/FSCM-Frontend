import { useState } from 'react';
import { Button, Callout, Card, FormField, QueryState, Select, Tabs, TextArea } from '@/shared/ui';
import { formatLockReason } from '@/shared/lib/status';
import { useDisposalReasonOptions, useInventoryLockReasonOptions, type StockLockReasonOption } from '@/shared/hooks/useInventoryReasonOptions';
import { useSaveConfigurationEntries } from '../hooks';

function LockReasonsForm({ initial }: { initial: StockLockReasonOption[] }) {
  const editable = initial.filter(reason => reason.code !== 'Other');
  const [text, setText] = useState(() => editable.filter(reason => reason.enabled).map(reason => reason.label).join('\n'));
  const [groups, setGroups] = useState<Map<string, string>>(() => new Map());
  const save = useSaveConfigurationEntries();
  const labels = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const existing = new Map(editable.map(reason => [reason.label.toLowerCase(), reason.code]));
  const selected = labels.map(label => {
    const name = label.toLowerCase();
    const existingCode = existing.get(name);
    return { label, code: existingCode ?? groups.get(name), renamed: !existingCode };
  });
  const assigned = selected.flatMap(reason => reason.code ? [reason.code] : []);
  const knownCodes = new Set(selected.filter(reason => !reason.renamed).map(reason => reason.code));
  const names = new Set(labels.map(label => label.toLowerCase()));
  const error = labels.length > editable.length ? `Nhập tối đa ${editable.length} lý do khóa hàng.`
    : labels.some(label => label.length > 100) ? 'Mỗi lý do được nhập tối đa 100 ký tự.'
    : names.size !== labels.length || names.has('khác') ? 'Tên lý do phải khác nhau. Mục Khác đã có sẵn.'
    : undefined;
  const canSave = !error && assigned.length === labels.length && new Set(assigned).size === assigned.length;
  return <Card title="Lý do khóa hàng">
    <div className="config-section-body">
      <FormField label="Danh sách lý do" hint="Nhập mỗi lý do trên một dòng theo thứ tự muốn hiển thị. Xóa dòng để tắt lý do. Mục Khác đã có sẵn.">
        <TextArea rows={8} value={text} readOnly={save.isPending} invalid={Boolean(error)}
          aria-invalid={Boolean(error)} onChange={event => setText(event.target.value)} />
      </FormField>
      {error && <Callout tone="danger">{error}</Callout>}
      {!error && selected.filter(reason => reason.renamed).map(reason => <FormField
        key={reason.label} label={`Nhóm lý do cho “${reason.label}”`} required>
        <Select placeholder="Chọn nhóm lý do" value={reason.code ?? ''} disabled={save.isPending}
          options={editable.map(group => ({
            value: group.code,
            label: formatLockReason(group.code),
            disabled: knownCodes.has(group.code) || selected.some(other => other !== reason && other.code === group.code),
          }))}
          onChange={event => {
            const code = event.target.value;
            setGroups(current => new Map(current).set(reason.label.toLowerCase(), code));
          }} />
      </FormField>)}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending} disabled={!canSave}
          onClick={() => {
            if (!canSave) return;
            save.mutate([{ key: 'inventory.lock_reasons', value: [
              ...selected.map(({ code, label }) => ({ code, label, enabled: true })),
              ...editable.filter(reason => !assigned.includes(reason.code)).map(reason => ({ ...reason, enabled: false })),
              ...initial.filter(reason => reason.code === 'Other'),
            ] }]);
          }}>
          Lưu lý do khóa hàng
        </Button>
      </div>
    </div>
  </Card>;
}

function DisposalReasonsForm({ initial }: { initial: string[] }) {
  const [text, setText] = useState(() => initial.join('\n'));
  const save = useSaveConfigurationEntries();
  const reasons = text.split(/\r?\n/).map(reason => reason.trim()).filter(Boolean);
  return <Card title="Lý do hủy hàng">
    <div className="config-section-body">
      <FormField label="Danh sách lý do" hint={<>
        Nhập mỗi lý do trên một dòng theo thứ tự muốn hiển thị. Để trống hoặc xóa dòng muốn bỏ.
        {initial.length > 0 && <><br />{initial.map((reason, index) => `${index + 1}. ${reason}`).join(' · ')}</>}
        <br />Mục Khác đã có sẵn để nhập nội dung riêng.
      </>}>
        <TextArea rows={8} value={text} maxLength={5050} readOnly={save.isPending} onChange={event => setText(event.target.value)} />
      </FormField>
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending}
          onClick={() => save.mutate([{ key: 'inventory.disposal_reasons', value: reasons }])}>
          Lưu lý do hủy hàng
        </Button>
      </div>
    </div>
  </Card>;
}

export function InventoryReasonSettingsSection() {
  const [tab, setTab] = useState<'lock' | 'disposal'>('lock');
  const locks = useInventoryLockReasonOptions();
  const disposal = useDisposalReasonOptions();
  return <>
    <div className="config-subtabs">
      <Tabs variant="pills" items={[
        { key: 'lock', label: 'Lý do khóa hàng' },
        { key: 'disposal', label: 'Lý do hủy hàng' },
      ]} value={tab} onChange={setTab} />
    </div>
    <div role="tabpanel" aria-label="Lý do khóa hàng" hidden={tab !== 'lock'} className="config-subpanel">
      <QueryState query={locks}>{reasons => <LockReasonsForm key={JSON.stringify(reasons)} initial={reasons} />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Lý do hủy hàng" hidden={tab !== 'disposal'} className="config-subpanel">
      <QueryState query={disposal}>{reasons => <DisposalReasonsForm key={JSON.stringify(reasons)} initial={reasons} />}</QueryState>
    </div>
  </>;
}
