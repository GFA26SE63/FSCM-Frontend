import { OtpPolicyForm } from './OtpPolicyForm';
import { Callout, QueryState } from '@/shared/ui';
import { useEmailTemplates, useSaveConfigurationEntries } from '../hooks';
import { EmailTemplateEditor } from './EmailTemplateEditor';

export function EmailSettingsSection() {
  const query = useEmailTemplates();
  const save = useSaveConfigurationEntries();
  return <QueryState query={query}>{templates => <div className="config-sections">
    <Callout tone="info">Email và màn hình kích hoạt dùng chung quy tắc OTP. Thông tin xác thực luôn được thêm ở cuối email; dùng các biến OTP bên dưới để nội dung luôn đồng bộ.</Callout>
    <OtpPolicyForm initial={templates.policy} key={JSON.stringify(templates.policy)} />
    {save.error && <Callout tone="danger">{save.error.message}</Callout>}
    <EmailTemplateEditor title="Thông báo tạo tài khoản nhà bán lẻ" initial={templates.accountCreated}
      footer={`Quy tắc OTP: ${templates.policy.codeLength} chữ số; hiệu lực ${templates.policy.lifetimeMinutes} phút; tối đa ${templates.policy.maxFailedAttempts} lần nhập sai; gửi lại sau ${templates.policy.resendCooldownSeconds} giây. Mã chỉ dùng một lần; cần đặt mật khẩu để hoàn tất kích hoạt.`}
      key={JSON.stringify(templates.accountCreated)} pending={save.isPending} requiredVariable="{{phone}}"
      variables={{ otpLifetimeMinutes: String(templates.policy.lifetimeMinutes), otpCodeLength: String(templates.policy.codeLength), otpMaxFailedAttempts: String(templates.policy.maxFailedAttempts), otpResendCooldownSeconds: String(templates.policy.resendCooldownSeconds), recipientName: 'Nguyễn Văn An', retailerName: 'Cửa hàng An Phát', retailerCode: 'RT-001', phone: '0901234567' }}
      onSave={value => save.mutate([{ key: 'email.retailer_account_created', value }])} />
    <EmailTemplateEditor title="Mã OTP kích hoạt tài khoản" initial={templates.otp}
      footer={`Quy tắc OTP: ${templates.policy.codeLength} chữ số; hiệu lực ${templates.policy.lifetimeMinutes} phút; tối đa ${templates.policy.maxFailedAttempts} lần nhập sai; gửi lại sau ${templates.policy.resendCooldownSeconds} giây. Mã chỉ dùng một lần; cần đặt mật khẩu để hoàn tất kích hoạt.`}
      key={JSON.stringify(templates.otp)} pending={save.isPending} requiredVariable="{{otp}}"
      variables={{ otpLifetimeMinutes: String(templates.policy.lifetimeMinutes), otpCodeLength: String(templates.policy.codeLength), otpMaxFailedAttempts: String(templates.policy.maxFailedAttempts), otpResendCooldownSeconds: String(templates.policy.resendCooldownSeconds), recipientName: 'Nguyễn Văn An', otp: '123456' }}
      onSave={value => save.mutate([{ key: 'email.retailer_activation_otp', value }])} />
  </div>}</QueryState>;
}
