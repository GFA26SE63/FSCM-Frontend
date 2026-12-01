import { Callout, QueryState } from '@/shared/ui';
import { useEmailTemplates, useSaveConfigurationEntries } from '../hooks';
import { EmailTemplateEditor } from './EmailTemplateEditor';

export function EmailSettingsSection() {
  const query = useEmailTemplates();
  const save = useSaveConfigurationEntries();
  return <QueryState query={query}>{templates => <div className="config-sections">
    <Callout tone="info">Thay đổi áp dụng cho email gửi sau khi lưu. Mã OTP vẫn có hiệu lực 5 phút và chỉ dùng một lần.</Callout>
    {save.error && <Callout tone="danger">{save.error.message}</Callout>}
    <EmailTemplateEditor title="Thông báo tạo tài khoản nhà bán lẻ" initial={templates.accountCreated}
      key={JSON.stringify(templates.accountCreated)} pending={save.isPending} requiredVariable="{{phone}}"
      variables={{ recipientName: 'Nguyễn Văn An', retailerName: 'Cửa hàng An Phát', retailerCode: 'RT-001', phone: '0901234567' }}
      onSave={value => save.mutate([{ key: 'email.retailer_account_created', value }])} />
    <EmailTemplateEditor title="Mã OTP kích hoạt tài khoản" initial={templates.otp}
      key={JSON.stringify(templates.otp)} pending={save.isPending} requiredVariable="{{otp}}"
      variables={{ recipientName: 'Nguyễn Văn An', otp: '123456' }}
      onSave={value => save.mutate([{ key: 'email.retailer_activation_otp', value }])} />
  </div>}</QueryState>;
}
