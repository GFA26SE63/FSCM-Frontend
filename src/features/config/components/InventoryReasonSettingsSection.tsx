import { useState } from 'react';
import { Button, Callout, Card, Checkbox, FormField, Input, QueryState, Tabs, TextArea } from '@/shared/ui';
import { formatLockReason } from '@/shared/lib/status';
import { useDisposalReasonOptions, useInventoryLockReasonOptions, type StockLockReasonOption } from '@/shared/hooks/useInventoryReasonOptions';
import { useSaveConfigurationEntries } from '../hooks';

function LockReasonsForm({ initial }: { initial: StockLockReasonOption[] }) {
  const [reasons, setReasons] = useState(initial);
  const save = useSaveConfigurationEntries();
  const update = (code: StockLockReasonOption['code'], patch: Partial<Pick<StockLockReasonOption, 'label' | 'enabled'>>) => {
    setReasons(current => current.map(reason => reason.code === code ? { ...reason, ...patch } : reason));
  };
  return <Card title="Lý do khóa hàng">
    <div className="config-section-body">
      {reasons.map(reason => <div className="config-fields config-fields--two" key={reason.code}>
        <FormField label={formatLockReason(reason.code)} required>
          <Input value={reason.label} maxLength={100} readOnly={save.isPending}
            onChange={event => update(reason.code, { label: event.target.value })} />
        </FormField>
        <Checkbox label="Cho phép chọn khi khóa hàng" checked={reason.enabled} disabled={save.isPending}
          onChange={enabled => update(reason.code, { enabled })} />
      </div>)}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending}
          disabled={!reasons.some(reason => reason.enabled) || reasons.some(reason => !reason.label.trim())}
          onClick={() => save.mutate([{ key: 'inventory.lock_reasons', value: reasons.map(reason => ({ ...reason, label: reason.label.trim() })) }])}>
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
      <FormField label="Danh sách lý do" hint="Nhập mỗi lý do trên một dòng. Mục Khác đã có sẵn để nhập nội dung riêng.">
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
