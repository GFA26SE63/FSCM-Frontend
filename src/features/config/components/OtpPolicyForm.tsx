import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { Button, Callout, Card, FormField, Input } from '@/shared/ui';
import { useSaveConfigurationEntries } from '../hooks';
import type { RetailerOtpPolicy } from '../types';
import { integerInRange } from '../validation';

const fields: { key: keyof RetailerOtpPolicy; label: string; min: number; max: number }[] = [
  { key: 'codeLength', label: 'Số chữ số OTP', min: 6, max: 8 },
  { key: 'lifetimeMinutes', label: 'Hiệu lực OTP (phút)', min: 1, max: 15 },
  { key: 'maxFailedAttempts', label: 'Số lần nhập sai tối đa', min: 1, max: 10 },
  { key: 'resendCooldownSeconds', label: 'Chờ gửi lại (giây)', min: 30, max: 300 },
  { key: 'accountRequestsPerHour', label: 'Số lần gửi / tài khoản / giờ', min: 1, max: 20 },
  { key: 'ipRequestsPerHour', label: 'Số lần gửi / IP / giờ', min: 1, max: 100 },
  { key: 'setupTokenLifetimeMinutes', label: 'Thời gian đặt mật khẩu sau xác thực (phút)', min: 5, max: 30 },
];

export function OtpPolicyForm({ initial }: { initial: RetailerOtpPolicy }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(fields.map(field => [field.key, String(initial[field.key])])));
  const dirty = fields.some(field => draft[field.key] !== String(initial[field.key]));
  const save = useSaveConfigurationEntries();
  const valid = fields.every(field => integerInRange(draft[field.key], field.min, field.max));
  const { showErrors, validate } = useSaveValidation(valid, draft);
  return <Card title="Quy tắc xác thực OTP">
    <div className="config-section-body">
      <div className="config-fields config-fields--three">
        {fields.map(field => <FormField key={field.key} label={field.label} hint={`Số nguyên từ ${field.min} đến ${field.max}.`}>
          <Input inputMode="numeric" value={draft[field.key]} onChange={event => setDraft({ ...draft, [field.key]: event.target.value })} />
        </FormField>)}
      </div>
      {showErrors && <Callout tone="danger">Kiểm tra các giới hạn trước khi lưu.</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions"><Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => {
        if (save.isPending || !validate()) return;
        save.mutate([{ key: 'auth.retailer_otp', value: Object.fromEntries(fields.map(field => [field.key, Number(draft[field.key])])) }]);
      }}>Lưu</Button></div>
    </div>
  </Card>;
}
