import { useState } from 'react';
import { Link, useLocation } from '@/shared/router/compat';
import { authApi } from '@/shared/auth/authApi';
import { errorMessage } from '@/shared/api/errors';
import { Button, FormField, Input } from '@/shared/ui';

// Mirrors the backend rule; the backend stays authoritative.
export function passwordRuleError(password: string) {
  const value = password.trim();
  return value.length < 12 || !/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)
    ? 'Mật khẩu tối thiểu 12 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.'
    : null;
}

/** Public page opened from the reset email; shared by Web Portal and Mobile users. */
export function ResetPasswordPage() {
  const token = new URLSearchParams(useLocation().search).get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const ruleError = password ? passwordRuleError(password) : null;
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async () => {
    if (busy || !token || passwordRuleError(password) || confirm !== password) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.confirmPasswordReset(token, password.trim());
      setDone(true);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="card login-card" aria-busy={busy} onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="bold" style={{ fontSize: 24, lineHeight: 1.2 }}>Đặt lại mật khẩu</div>
        {!token ? (
          <div className="callout callout-danger" role="alert">
            Liên kết đặt lại mật khẩu không hợp lệ. Vui lòng gửi lại yêu cầu quên mật khẩu.
          </div>
        ) : done ? (
          <div className="callout callout-ok" role="status">
            Mật khẩu đã được đặt lại. Hãy đăng nhập lại bằng mật khẩu mới trên Cổng quản trị hoặc ứng dụng FSCM.
          </div>
        ) : (
          <>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Nhập mật khẩu mới cho tài khoản FSCM. Liên kết chỉ dùng được một lần.
            </p>
            {error && <div className="callout callout-danger" role="alert">{error}</div>}
            <FormField label="Mật khẩu mới" required error={ruleError ?? undefined}>
              <Input type="password" name="new-password" autoComplete="new-password" value={password}
                disabled={busy} autoFocus onChange={event => setPassword(event.target.value)} />
            </FormField>
            <FormField label="Nhập lại mật khẩu mới" required error={mismatch ? 'Mật khẩu nhập lại không khớp.' : undefined}>
              <Input type="password" name="confirm-password" autoComplete="new-password" value={confirm}
                disabled={busy} onChange={event => setConfirm(event.target.value)} />
            </FormField>
            <Button type="submit" variant="primary" block loading={busy}
              disabled={busy || !password || !!ruleError || confirm !== password}>
              Đặt lại mật khẩu
            </Button>
          </>
        )}
        <Link to="/login" className="link-btn">Quay lại đăng nhập</Link>
      </form>
    </div>
  );
}
