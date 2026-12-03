import { useState } from 'react';
import { QueryState, Tabs } from '@/shared/ui';
import { useEmailTemplates } from '../hooks';
import { OtpPolicyForm } from './OtpPolicyForm';
import { PasswordSecurityPolicyForm } from './PasswordSecurityPolicyForm';

export function AuthenticationSettingsSection() {
  const [tab, setTab] = useState<'otp' | 'password'>('otp');
  const query = useEmailTemplates();
  return <QueryState query={query}>{templates => <div>
    <div className="config-subtabs">
      <Tabs variant="pills" items={[
        { key: 'otp', label: 'Quy tắc xác thực OTP' },
        { key: 'password', label: 'Quy tắc nhập sai mật khẩu' },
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
  </div>}</QueryState>;
}
