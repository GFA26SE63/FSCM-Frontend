import { useId, useState, type ComponentProps, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff } from 'lucide-react';
import { toApiError } from '@/shared/api/errors';
import { authApi } from '@/shared/auth/authApi';
import { Button, Callout, FormField, Input, Modal } from '@/shared/ui';

const passwordRules = [
  { label: 'Tối thiểu 12 ký tự', test: (value: string) => value.length >= 12 },
  { label: 'Ít nhất 1 chữ hoa (A-Z)', test: (value: string) => /\p{Lu}/u.test(value) },
  { label: 'Ít nhất 1 chữ thường (a-z)', test: (value: string) => /\p{Ll}/u.test(value) },
  { label: 'Ít nhất 1 chữ số (0-9)', test: (value: string) => /\p{Nd}/u.test(value) },
  { label: 'Ít nhất 1 ký tự đặc biệt (! @ # $ % ...)', test: (value: string) => /[^\p{L}\p{Nd}]/u.test(value) },
];

function PasswordField({ label, ...input }: Omit<ComponentProps<typeof Input>, 'type'> & { label: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu';
  const Icon = visible ? EyeOff : Eye;

  return (
    <FormField label={label}>
      <div className="password-input">
        <Input {...input} id={id} aria-label={label} type={visible ? 'text' : 'password'} />
        <button type="button" className="password-toggle" aria-label={toggleLabel}
          aria-controls={id} aria-pressed={visible} disabled={input.disabled}
          onClick={() => setVisible((shown) => !shown)}>
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
    </FormField>
  );
}

export function ChangePasswordDialog({ onClose, onLogout }: { onClose: () => void; onLogout: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [verified, setVerified] = useState(false);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checks = passwordRules.map(({ label, test }) => ({ label, met: test(password.trim()) }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (verified) {
      if (checks.some(({ met }) => !met)) {
        setError('Mật khẩu mới chưa đáp ứng các yêu cầu.');
        return;
      }
      if (password.trim() !== confirm.trim()) {
        setError('Mật khẩu xác nhận không khớp.');
        return;
      }
    }
    setBusy(true);
    setError('');
    try {
      if (verified) {
        await authApi.changePassword(current.trim(), password.trim(), confirm.trim());
        setCurrent('');
        setPassword('');
        setConfirm('');
        setChanged(true);
      } else {
        await authApi.verifyCurrentPassword(current.trim());
        setVerified(true);
      }
    } catch (cause) {
      const failure = toApiError(cause);
      setError(failure.detail ?? failure.title);
    } finally {
      setBusy(false);
    }
  }

  if (changed) {
    return createPortal(
      <Modal open title="Đã đổi mật khẩu" onClose={onClose} footer={
        <>
          <Button onClick={onLogout}>Đăng xuất</Button>
          <Button variant="primary" onClick={onClose}>Tiếp tục sử dụng</Button>
        </>
      }>
        <p>Bạn muốn đăng xuất hay tiếp tục sử dụng phiên hiện tại?</p>
      </Modal>,
      document.body,
    );
  }

  return createPortal(
    <Modal open title="Đổi mật khẩu" onClose={() => { if (!busy) onClose(); }}>
      <form className="change-password-form" onSubmit={(event) => void submit(event)}>
        {verified ? (
          <>
            <PasswordField label="Mật khẩu mới" autoFocus autoComplete="new-password"
              required disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} />
            <PasswordField label="Xác nhận mật khẩu" autoComplete="new-password"
              required disabled={busy} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <div className="password-checklist">
              <strong>Yêu cầu mật khẩu</strong>
              <ul>
                {checks.map(({ label, met }) => (
                  <li key={label} className={met ? 'password-rule-met' : undefined}>
                    <span aria-hidden="true">{met ? '✓' : '○'}</span> {label} ({met ? 'đã đạt' : 'chưa đạt'})
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <PasswordField label="Mật khẩu hiện tại" autoFocus autoComplete="current-password"
            required disabled={busy} value={current} onChange={(e) => setCurrent(e.target.value)} />
        )}
        {error && <div role="alert"><Callout tone="danger">{error}</Callout></div>}
        <div className="row-wrap">
          {verified && <Button disabled={busy} onClick={() => { setVerified(false); setError(''); }}>Quay lại</Button>}
          <Button type="submit" variant="primary" loading={busy}>{verified ? 'Xác nhận' : 'Tiếp tục'}</Button>
        </div>
      </form>
    </Modal>,
    document.body,
  );
}
