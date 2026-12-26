import { useState } from 'react';
import { Button, Callout, FormField, Modal, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useSetUserStatus } from '../hooks';
import type { User } from '../types';

export function UserStatusButton({
  user,
  size = 'sm',
}: {
  user: Pick<User, 'id' | 'role' | 'isActive' | 'fullName' | 'email'>;
  size?: 'sm' | 'md';
}) {
  const auth = useAuth();
  const mutation = useSetUserStatus();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');

  if (
    !can(auth.user, 'users.status') ||
    user.role === 'Admin'
  ) {
    return null;
  }

  return (
    <>
      <Button
        size={size}
        variant={user.isActive ? 'danger' : 'primary'}
        onClick={() => {
          setReason('');
          setError('');
          setOpen(true);
        }}
      >
        {user.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
      </Button>

      <Modal
        open={open}
        title={
          user.isActive
            ? 'Vô hiệu hóa tài khoản'
            : 'Kích hoạt tài khoản'
        }
        onClose={() => {
          if (!mutation.isPending) setOpen(false);
        }}
        footer={
          <>
            <Button
              disabled={mutation.isPending}
              onClick={() => setOpen(false)}
            >
              Hủy
            </Button>

            <Button
              variant={
                user.isActive
                  ? 'danger-solid'
                  : 'primary'
              }
              loading={mutation.isPending}
              disabled={user.isActive && !reason.trim()}
              onClick={async () => {
                try {
                  setError('');
                  await mutation.mutateAsync({
                    id: user.id,
                    isActive: !user.isActive,
                    reason: user.isActive ? reason.trim() : undefined,
                  });

                  setOpen(false);
                } catch (failure) {
                  setError(errorMessage(failure));
                }
              }}
            >
              Xác nhận
            </Button>
          </>
        }
      >
        <p>
          {user.fullName} · {user.email}
        </p>

        {user.isActive && (
          <>
            <Callout tone="warn">Hãy đối chiếu và bàn giao công việc đang xử lý trước khi vô hiệu hóa tài khoản.</Callout>
            <FormField label="Lý do vô hiệu hóa tài khoản" required>
              <TextArea value={reason} onChange={(event) => setReason(event.target.value)}
                maxLength={2000} disabled={mutation.isPending} rows={3} />
            </FormField>
          </>
        )}

        <p>
          {user.isActive
            ? 'Vô hiệu hóa tài khoản và thu hồi refresh token đang hoạt động. Khóa tạm do sai mật khẩu được giữ nguyên.'
            : 'Kích hoạt tài khoản không gỡ khóa tạm do sai mật khẩu và không thay thế bước xác minh, đặt mật khẩu lần đầu.'}
        </p>

        {error && (
          <div className="callout callout-danger">
            {error}
          </div>
        )}
      </Modal>
    </>
  );
}
