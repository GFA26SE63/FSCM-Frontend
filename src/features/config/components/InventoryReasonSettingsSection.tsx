import { useState } from 'react';
import { Button, Callout, Card, FormField, QueryState, Tabs, TextArea } from '@/shared/ui';
import { formatLockReason } from '@/shared/lib/status';
import { useDisposalReasonOptions, useInventoryLockReasonOptions, type StockLockReasonOption } from '@/shared/hooks/useInventoryReasonOptions';
import { useSaveConfigurationEntries } from '../hooks';

function LockReasonsForm({ initial }: { initial: StockLockReasonOption[] }) {
  const editable = initial.filter(reason => reason.code !== 'Other');
  const [text, setText] = useState(() => editable.map(reason => reason.enabled ? reason.label : '').join('\n'));
  const save = useSaveConfigurationEntries();
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const lineOrder = editable.map((reason, index) => `${index + 1}. ${formatLockReason(reason.code)}`).join(' · ');
  const error = lines.length !== editable.length
    ? `Cần giữ đúng ${editable.length} dòng theo thứ tự bên dưới.`
    : lines.some(line => line.length > 100) ? 'Mỗi lý do được nhập tối đa 100 ký tự.' : undefined;
  return <Card title="Lý do khóa hàng">
    <div className="config-section-body">
      <FormField label="Danh sách lý do" hint={<>
        Nhập tên hiển thị theo thứ tự dưới đây. Để trống nội dung của dòng muốn tắt và giữ nguyên vị trí dòng.
        <br />{lineOrder}
        <br />Mục Khác đã có sẵn để nhập nội dung riêng.
      </>}>
        <TextArea rows={8} wrap="off" value={text} readOnly={save.isPending} invalid={Boolean(error)}
          aria-invalid={Boolean(error)} onChange={event => setText(event.target.value)} />
      </FormField>
      {error && <Callout tone="danger">{error}</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" loading={save.isPending} disabled={Boolean(error)}
          onClick={() => save.mutate([{
            key: 'inventory.lock_reasons',
            value: [...editable.map((reason, index) => ({
              code: reason.code, label: lines[index] || reason.label, enabled: Boolean(lines[index]),
            })), ...initial.filter(reason => reason.code === 'Other')],
          }])}>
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
