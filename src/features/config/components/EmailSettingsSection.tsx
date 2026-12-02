import { useState } from 'react';
import { OtpPolicyForm } from './OtpPolicyForm';
import { PasswordResetPolicyForm } from './PasswordResetPolicyForm';
import { PasswordSecurityPolicyForm } from './PasswordSecurityPolicyForm';
import { Callout, QueryState, Tabs } from '@/shared/ui';
import { useEmailTemplates, useSaveConfigurationEntries } from '../hooks';
import { EmailTemplateEditor } from './EmailTemplateEditor';

export function EmailSettingsSection() {
  const [tab, setTab] = useState<'policy' | 'account-created' | 'otp-email' | 'password-reset' | 'password-security'>('policy');
  const query = useEmailTemplates();
  const save = useSaveConfigurationEntries();
  return <QueryState query={query}>{templates => <div>
    <div className="config-subtabs">
      <Tabs variant="pills" items={[
        { key: 'policy', label: 'Quy tắc OTP' },
        { key: 'account-created', label: 'Email tạo tài khoản' },
        { key: 'otp-email', label: 'Email OTP' },
        { key: 'password-reset', label: 'Email đặt lại mật khẩu' },
        { key: 'password-security', label: 'Sai mật khẩu & Khóa tài khoản' },
      ]} value={tab} onChange={setTab} />
    </div>
    {save.error && <Callout tone="danger">{save.error.message}</Callout>}
    <div role="tabpanel" aria-label="Sai mật khẩu & Khóa tài khoản" hidden={tab !== 'password-security'} className="config-subpanel">
      <div className="config-sections">
        <PasswordSecurityPolicyForm initial={templates.passwordSecurityPolicy} key={JSON.stringify(templates.passwordSecurityPolicy)} />
        <EmailTemplateEditor title="Cảnh báo nhập sai mật khẩu" initial={templates.failedPassword}
          key={JSON.stringify(templates.failedPassword)} pending={save.isPending} requiredVariable="{{failedAttempts}}"
          variables={{ recipientName: 'Nguyễn Văn An', occurredAt: '02/12/2026 10:00:00 UTC+07:00', failedAttempts: '1',
            maxFailedAttempts: String(templates.passwordSecurityPolicy.maxFailedAttempts),
            remainingAttempts: String(Math.max(0, templates.passwordSecurityPolicy.maxFailedAttempts - 1)),
            lockoutMinutes: String(templates.passwordSecurityPolicy.lockoutMinutes) }}
          onSave={value => save.mutate([{ key: 'email.failed_password', value }])} />
        <EmailTemplateEditor title="Thông báo khóa tài khoản" initial={templates.accountLocked}
          key={JSON.stringify(templates.accountLocked)} pending={save.isPending} requiredVariable="{{lockedUntil}}"
          variables={{ recipientName: 'Nguyễn Văn An', occurredAt: '02/12/2026 10:00:00 UTC+07:00',
            failedAttempts: String(templates.passwordSecurityPolicy.maxFailedAttempts),
            maxFailedAttempts: String(templates.passwordSecurityPolicy.maxFailedAttempts), remainingAttempts: '0',
            lockoutMinutes: String(templates.passwordSecurityPolicy.lockoutMinutes), lockedUntil: '02/12/2026 10:15:00 UTC+07:00' }}
          onSave={value => save.mutate([{ key: 'email.account_locked', value }])} />
      </div>
    </div>
    <div role="tabpanel" aria-label="Quy tắc OTP" hidden={tab !== 'policy'} className="config-subpanel">
      <div className="config-sections">
        <OtpPolicyForm initial={templates.policy} key={JSON.stringify(templates.policy)} />
      </div>
    </div>
    <div role="tabpanel" aria-label="Email tạo tài khoản" hidden={tab !== 'account-created'} className="config-subpanel">
      <div className="config-sections">
        <EmailTemplateEditor title="Thông báo tạo tài khoản nhà bán lẻ" initial={templates.accountCreated}
        footer={`Quy tắc OTP: ${templates.policy.codeLength} chữ số; hiệu lực ${templates.policy.lifetimeMinutes} phút; tối đa ${templates.policy.maxFailedAttempts} lần nhập sai; gửi lại sau ${templates.policy.resendCooldownSeconds} giây. Mã chỉ dùng một lần; cần đặt mật khẩu để hoàn tất kích hoạt.`}
        key={JSON.stringify(templates.accountCreated)} pending={save.isPending} requiredVariable="{{phone}}"
        variables={{ otpLifetimeMinutes: String(templates.policy.lifetimeMinutes), otpCodeLength: String(templates.policy.codeLength), otpMaxFailedAttempts: String(templates.policy.maxFailedAttempts), otpResendCooldownSeconds: String(templates.policy.resendCooldownSeconds), recipientName: 'Nguyễn Văn An', retailerName: 'Cửa hàng An Phát', retailerCode: 'RT-001', phone: '0901234567' }}
        onSave={value => save.mutate([{ key: 'email.retailer_account_created', value }])} />
      </div>
    </div>
    <div role="tabpanel" aria-label="Email OTP" hidden={tab !== 'otp-email'} className="config-subpanel">
      <div className="config-sections">
        <EmailTemplateEditor title="Mã OTP kích hoạt tài khoản" initial={templates.otp}
        footer={`Quy tắc OTP: ${templates.policy.codeLength} chữ số; hiệu lực ${templates.policy.lifetimeMinutes} phút; tối đa ${templates.policy.maxFailedAttempts} lần nhập sai; gửi lại sau ${templates.policy.resendCooldownSeconds} giây. Mã chỉ dùng một lần; cần đặt mật khẩu để hoàn tất kích hoạt.`}
        key={JSON.stringify(templates.otp)} pending={save.isPending} requiredVariable="{{otp}}"
        variables={{ otpLifetimeMinutes: String(templates.policy.lifetimeMinutes), otpCodeLength: String(templates.policy.codeLength), otpMaxFailedAttempts: String(templates.policy.maxFailedAttempts), otpResendCooldownSeconds: String(templates.policy.resendCooldownSeconds), recipientName: 'Nguyễn Văn An', otp: '123456' }}
        onSave={value => save.mutate([{ key: 'email.retailer_activation_otp', value }])} />
      </div>
    </div>
    <div role="tabpanel" aria-label="Email đặt lại mật khẩu" hidden={tab !== 'password-reset'} className="config-subpanel">
      <div className="config-sections">
        <PasswordResetPolicyForm initial={templates.passwordResetPolicy} key={JSON.stringify(templates.passwordResetPolicy)} />
        <EmailTemplateEditor title="Đặt lại mật khẩu" initial={templates.passwordReset}
        key={JSON.stringify(templates.passwordReset)} pending={save.isPending} requiredVariable="{{resetLink}}"
        variables={{ recipientName: 'Nguyễn Văn An', resetLink: 'https://portal.fscm.vn/reset-password?token=...', resetLifetimeMinutes: String(templates.passwordResetPolicy.linkLifetimeMinutes) }}
        onSave={value => save.mutate([{ key: 'email.password_reset', value }])} />
      </div>
    </div>
  </div>}</QueryState>;
}
