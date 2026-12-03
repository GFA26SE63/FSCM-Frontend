import { useRef, useState } from 'react';
import { Button, Callout, FormField, Modal, TextArea } from '@/shared/ui';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { errorMessage } from '@/shared/api/errors';
import { useCurrentTime } from '@/shared/hooks';
import { formatDateTime } from '@/shared/lib';
import { useUnlockUserLogin } from '../hooks';
import type { User } from '../types';

export function UserLoginUnlockButton({ user }: { user: Pick<User, 'id' | 'fullName' | 'email' | 'isActive' | 'lockedUntil'> }) {
  const auth = useAuth();
  const now = useCurrentTime();
  const mutation = useUnlockUserLogin();
  const submitting = useRef(false);
  const [expectedLockedUntil, setExpectedLockedUntil] = useState<string>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  if (!can(auth.user, 'users.unlockLogin') || !user.lockedUntil || Date.parse(user.lockedUntil) <= now) return null;
  const validReason = reason.trim().length > 0 && reason.trim().length <= 2000;
  return <>
    <Button size="sm" variant="primary" onClick={() => {
      setReason(''); setError(''); setExpectedLockedUntil(user.lockedUntil!);
    }}>Gỡ khóa đăng nhập</Button>
    <Modal open={!!expectedLockedUntil} title="Gỡ khóa đăng nhập" onClose={() => {
      if (!submitting.current) setExpectedLockedUntil(undefined);
    }} footer={<>
      <Button disabled={mutation.isPending} onClick={() => setExpectedLockedUntil(undefined)}>Hủy</Button>
      <Button variant="primary" disabled={!validReason} loading={mutation.isPending} onClick={async () => {
        if (!validReason || !expectedLockedUntil || mutation.isPending || submitting.current) return;
        submitting.current = true; setError('');
        try {
          await mutation.mutateAsync({ id: user.id, reason: reason.trim(), expectedLockedUntil });
          setExpectedLockedUntil(undefined);
        } catch (failure) { setError(errorMessage(failure)); }
        finally { submitting.current = false; }
      }}>Xác nhận gỡ khóa</Button>
    </>}>
      <p>{user.fullName} · {user.email}</p>
      <p>Tạm khóa đến {formatDateTime(expectedLockedUntil ?? user.lockedUntil)} do nhập sai mật khẩu.</p>
      <p>Gỡ khóa và đặt số lần sai về 0 để người dùng thử lại. Mật khẩu được giữ nguyên.</p>
      {!user.isActive && <Callout tone="warn">Tài khoản đang bị vô hiệu hóa. Gỡ khóa đăng nhập không kích hoạt tài khoản; người dùng vẫn chưa thể đăng nhập.</Callout>}
      <FormField label="Lý do gỡ khóa đăng nhập" required>
        <TextArea value={reason} onChange={event => setReason(event.target.value)} maxLength={2000} disabled={mutation.isPending} rows={3} />
      </FormField>
      {error && <Callout tone="danger">{error}</Callout>}
    </Modal>
  </>;
}
