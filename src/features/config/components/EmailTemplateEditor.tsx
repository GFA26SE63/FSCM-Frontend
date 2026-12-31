import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { Button, Callout, Card, FormField, Input, TextArea } from '@/shared/ui';
import type { EmailTemplate } from '../types';

const variableLabels = {
  recipientName: 'Tên người nhận',
  retailerName: 'Tên cửa hàng',
  retailerCode: 'Mã nhà bán lẻ',
  phone: 'Số điện thoại',
  otp: 'Mã xác thực OTP',
  otpLifetimeMinutes: 'Thời hạn sử dụng mã OTP (phút)',
  otpCodeLength: 'Số chữ số của mã OTP',
  otpMaxFailedAttempts: 'Số lần nhập sai mã OTP tối đa',
  otpResendCooldownSeconds: 'Thời gian chờ trước khi gửi lại mã OTP (giây)',
  resetLink: 'Đường dẫn đặt lại mật khẩu',
  resetLifetimeMinutes: 'Thời hạn sử dụng đường dẫn đặt lại mật khẩu (phút)',
  occurredAt: 'Thời điểm nhập sai mật khẩu',
  failedAttempts: 'Số lần đã nhập sai mật khẩu',
  maxFailedAttempts: 'Số lần nhập sai mật khẩu tối đa',
  remainingAttempts: 'Số lần nhập sai còn lại trước khi tài khoản bị khóa',
  lockoutMinutes: 'Thời gian khóa tài khoản (phút)',
  lockedUntil: 'Thời điểm hết khóa tài khoản',
};

type TemplateVariable = keyof typeof variableLabels;

/** Shared editor for transactional email templates; preview renders text safely. */
export function EmailTemplateEditor({ title, initial, variables, requiredVariable, pending, onSave, footer }: {
  title: string; initial: EmailTemplate; variables: Partial<Record<TemplateVariable, string>>; requiredVariable: string;
  pending: boolean; footer?: string; onSave: (value: EmailTemplate) => void;
}) {
  const [value, setValue] = useState(initial);
  const dirty = value.subject !== initial.subject || value.body !== initial.body;
  const preview = (text: string) => text.replace(/\{\{([A-Za-z][A-Za-z0-9]*)\}\}/g,
    (match, name: string) => variables[name as TemplateVariable] ?? match);
  const valid = value.subject.trim().length > 0 && value.subject.length <= 200 &&
    !Array.from(value.subject).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) && value.body.trim().length > 0 && value.body.length <= 10000;
  const { showErrors, validate } = useSaveValidation(valid, value);
  return <Card title={title}>
    <div className="config-section-body">
      <section className="config-template-notes" aria-label="Ghi chú">
        <strong>Ghi chú</strong>
        <p className="muted small">Chép nguyên cụm có dấu ngoặc vào tiêu đề hoặc nội dung. Khi gửi email, hệ thống sẽ thay cụm đó bằng thông tin tương ứng.</p>
        <ul className="small">
          {Object.keys(variables).map(name => <li key={name}>
            <code>{`{{${name}}}`}</code> = {variableLabels[name as TemplateVariable]}
          </li>)}
        </ul>
      </section>
      <div className="config-email-columns">
      <section className="config-section-body" aria-label="Bản sửa email">
      <h3>Bản sửa</h3>
      <FormField label="Tiêu đề email" required hint="Tối đa 200 ký tự.">
        <Input value={value.subject} maxLength={200} onChange={e => setValue({ ...value, subject: e.target.value })} />
      </FormField>
      <FormField label="Nội dung email" required hint={`Văn bản thuần, tối đa 10000 ký tự. Giữ biến ${requiredVariable} trong nội dung.`}>
        <TextArea rows={12} value={value.body} maxLength={10000} onChange={e => setValue({ ...value, body: e.target.value })} />
      </FormField>
      </section>
      <section className="config-email-preview" aria-label="Xem trước với dữ liệu minh họa">
        <h3>Bản xem trước</h3>
        <p><strong>{preview(value.subject)}</strong></p>
        <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{preview(value.body)}{footer && <p>{footer}</p>}</div>
      </section>
      </div>
      {showErrors && <Callout tone="danger">Nhập tiêu đề và nội dung trong giới hạn cho phép.</Callout>}
      <div className="config-actions">
        <Button variant="primary" disabled={!dirty} loading={pending} onClick={() => {
          if (!pending && validate()) onSave(value);
        }}>Lưu</Button>
      </div>
    </div>
  </Card>;
}
