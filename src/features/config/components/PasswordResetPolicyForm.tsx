import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { Button, Callout, Card, FormField, Input } from '@/shared/ui';
import { useSaveConfigurationEntries } from '../hooks';
import type { PasswordResetPolicy } from '../types';
import { integerInRange } from '../validation';

// Same bounds as PasswordResetPolicy in the backend, which stays authoritative.
const fields: { key: keyof PasswordResetPolicy; label: string; hint: string; min: number; max: number }[] = [
  { key: 'resendCooldownSeconds', label: 'Chờ gửi lại (giây)', min: 30, max: 3600,
    hint: 'Trong thời gian này, yêu cầu mới cho cùng tài khoản sẽ không gửi thêm email.' },
  { key: 'linkLifetimeMinutes', label: 'Hiệu lực liên kết (phút)', min: 5, max: 1440,
    hint: 'Áp dụng cho liên kết gửi sau khi lưu; liên kết đã gửi giữ hạn cũ.' },
];

export function PasswordResetPolicyForm({ initial }: { initial: PasswordResetPolicy }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(fields.map(field => [field.key, String(initial[field.key])])));
  const dirty = fields.some(field => draft[field.key] !== String(initial[field.key]));
  const save = useSaveConfigurationEntries();
  const valid = fields.every(field => integerInRange(draft[field.key], field.min, field.max));
  const { showErrors, validate } = useSaveValidation(valid, draft);
  return <Card title="Quy tắc đặt lại mật khẩu">
    <div className="config-section-body">
      <div className="config-fields config-fields--two">
        {fields.map(field => <FormField key={field.key} label={field.label} hint={`Số nguyên từ ${field.min} đến ${field.max}. ${field.hint}`}>
          <Input inputMode="numeric" value={draft[field.key]} onChange={event => setDraft({ ...draft, [field.key]: event.target.value })} />
        </FormField>)}
      </div>
      {showErrors && <Callout tone="danger">Kiểm tra các giới hạn trước khi lưu.</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions"><Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => {
        if (save.isPending || !validate()) return;
        save.mutate([{ key: 'auth.password_reset', value: Object.fromEntries(fields.map(field => [field.key, Number(draft[field.key])])) }]);
      }}>Lưu</Button></div>
    </div>
  </Card>;
}
