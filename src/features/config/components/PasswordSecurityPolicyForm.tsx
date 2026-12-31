import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { Button, Callout, Card, FormField, Input, ToggleSwitch } from '@/shared/ui';
import { useSaveConfigurationEntries } from '../hooks';
import type { PasswordSecurityPolicy } from '../types';
import { integerInRange } from '../validation';

export function PasswordSecurityPolicyForm({ initial }: { initial: PasswordSecurityPolicy }) {
  const [attempts, setAttempts] = useState(String(initial.maxFailedAttempts));
  const [minutes, setMinutes] = useState(String(initial.lockoutMinutes));
  const [notifyFailedPassword, setNotifyFailedPassword] = useState(initial.notifyFailedPassword);
  const [notifyAccountLocked, setNotifyAccountLocked] = useState(initial.notifyAccountLocked);
  const dirty = attempts !== String(initial.maxFailedAttempts) || minutes !== String(initial.lockoutMinutes) || notifyFailedPassword !== initial.notifyFailedPassword || notifyAccountLocked !== initial.notifyAccountLocked;
  const save = useSaveConfigurationEntries();
  const valid = integerInRange(attempts, 1, 20) && integerInRange(minutes, 1, 1440);
  const { showErrors, validate } = useSaveValidation(valid, attempts, minutes);
  return <Card title="Quy tắc nhập sai mật khẩu">
    <div className="config-section-body">
      <div className="config-fields config-fields--two">
        <FormField label="Số lần sai tối đa" hint="Số nguyên từ 1 đến 20. Áp dụng cho đăng nhập và xác minh mật khẩu hiện tại.">
          <Input inputMode="numeric" value={attempts} onChange={event => setAttempts(event.target.value)} />
        </FormField>
        <FormField label="Thời gian khóa (phút)" hint="Số nguyên từ 1 đến 1440. Tài khoản đã khóa giữ thời hạn cũ.">
          <Input inputMode="numeric" value={minutes} onChange={event => setMinutes(event.target.value)} />
        </FormField>
      </div>
      <div className="config-fields config-fields--two">
        <ToggleSwitch label="Gửi email khi nhập sai mật khẩu" checked={notifyFailedPassword} onChange={setNotifyFailedPassword} />
        <ToggleSwitch label="Gửi email khi tài khoản bị khóa" checked={notifyAccountLocked} onChange={setNotifyAccountLocked} />
      </div>
      {showErrors && <Callout tone="danger">Kiểm tra các giới hạn trước khi lưu.</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions"><Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => {
        if (save.isPending || !validate()) return;
        save.mutate([{ key: 'auth.password_security', value: {
          maxFailedAttempts: Number(attempts), lockoutMinutes: Number(minutes), notifyFailedPassword, notifyAccountLocked,
        } }]);
      }}>Lưu</Button></div>
    </div>
  </Card>;
}
