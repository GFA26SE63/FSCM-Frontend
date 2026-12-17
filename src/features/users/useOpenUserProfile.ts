import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation, hasScreen } from '@/shared/auth/permissions';
import { useNavigate } from '@/shared/router/compat';

export function useOpenUserProfile() {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (!hasScreen(user, 'users') || !hasOperation(user, 'api:Users.Get')) return undefined;

  return ({ userId }: { userId?: string | null }) => {
    if (userId) {
      navigate(`/users/${encodeURIComponent(userId)}`, { state: { fromStaffTable: true } });
    }
  };
}
