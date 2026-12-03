import { useState } from 'react';
import { QueryState, Tabs } from '@/shared/ui';
import { useEmailTemplates } from '../hooks';
import { OtpPolicyForm } from './OtpPolicyForm';
import { PasswordResetPolicyForm } from './PasswordResetPolicyForm';
import { PasswordSecurityPolicyForm } from './PasswordSecurityPolicyForm';

export function AuthenticationSettingsSection() {
  const [tab, setTab] = useState<'otp' | 'password' | 'reset-policy'>('otp');
  const query = useEmailTemplates();
  return <QueryState query={query}>{templates => <div>
    <div className="config-subtabs">
      <Tabs variant="pills" items={[
        { key: 'otp', label: 'Quy tắc xác thực OTP' },
        { key: 'password', label: 'Quy tắc nhập sai mật khẩu' },
        { key: 'reset-policy', label: 'Quy tắc đặt lại mật khẩu' },
      ]} value={tab} onChange={setTab} />
    </div>
    <div role="tabpanel" aria-label="Quy tắc xác thực OTP" hidden={tab !== 'otp'} className="config-subpanel">
      <div className="config-sections">
        <OtpPolicyForm initial={templates.policy} key={JSON.stringify(templates.policy)} />
      </div>
    </div>
    <div role="tabpanel" aria-label="Quy tắc nhập sai mật khẩu" hidden={tab !== 'password'} className="config-subpanel">
      <div className="config-sections">
        <PasswordSecurityPolicyForm initial={templates.passwordSecurityPolicy} key={JSON.stringify(templates.passwordSecurityPolicy)} />
      </div>
    </div>
    <div role="tabpanel" aria-label="Quy tắc đặt lại mật khẩu" hidden={tab !== 'reset-policy'} className="config-subpanel">
      <div className="config-sections">
        <PasswordResetPolicyForm initial={templates.passwordResetPolicy} key={JSON.stringify(templates.passwordResetPolicy)} />
      </div>
    </div>
  </div>}</QueryState>;
}
