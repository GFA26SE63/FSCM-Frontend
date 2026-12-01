import { useState } from 'react';
import { Button, Callout, Card, FormField, Input, TextArea } from '@/shared/ui';
import type { EmailTemplate } from '../types';

/** Shared editor for transactional email templates; preview renders text safely. */
export function EmailTemplateEditor({ title, initial, variables, requiredVariable, pending, onSave, footer }: {
  title: string; initial: EmailTemplate; variables: Record<string, string>; requiredVariable: string;
  pending: boolean; footer?: string; onSave: (value: EmailTemplate) => void;
}) {
  const [value, setValue] = useState(initial);
  const preview = (text: string) => text.replace(/\{\{([A-Za-z][A-Za-z0-9]*)\}\}/g,
    (match, name: string) => variables[name] ?? match);
  const valid = value.subject.trim().length > 0 && value.subject.length <= 200 &&
    !Array.from(value.subject).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) && value.body.trim().length > 0 && value.body.length <= 10000;
  return <Card title={title}>
    <div className="config-section-body">
      <FormField label="Tiêu đề email" required hint="Tối đa 200 ký tự.">
        <Input value={value.subject} maxLength={200} onChange={e => setValue({ ...value, subject: e.target.value })} />
      </FormField>
      <FormField label="Nội dung email" required hint={`Văn bản thuần, tối đa 10000 ký tự. Giữ biến ${requiredVariable} trong nội dung.`}>
        <TextArea rows={12} value={value.body} maxLength={10000} onChange={e => setValue({ ...value, body: e.target.value })} />
      </FormField>
      <p className="muted small">Biến có thể sử dụng: {Object.keys(variables).map(name => `{{${name}}}`).join(', ')}.</p>
      <details>
        <summary>Xem trước với dữ liệu minh họa</summary>
        <p><strong>{preview(value.subject)}</strong></p>
        <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{preview(value.body)}{footer && <p>{footer}</p>}</div>
      </details>
      {!valid && <Callout tone="danger">Nhập tiêu đề và nội dung trong giới hạn cho phép.</Callout>}
      <div className="config-actions">
        <Button variant="primary" disabled={!valid} loading={pending} onClick={() => {
          if (valid && !pending) onSave(value);
        }}>Lưu mẫu email</Button>
      </div>
    </div>
  </Card>;
}
