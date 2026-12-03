import { useQuery } from '@tanstack/react-query';
import { useApiMutation } from '@/shared/hooks';
import { userApi } from './api';
import type { UserFilters } from './types';

export const useUsers = (filters: UserFilters) =>
  useQuery({
    queryKey: ['users', 'list', filters],
    queryFn: () => userApi.list(filters),
    refetchInterval: filters.temporarilyLocked === true ? 15000 : false,
  });

export const useUser = (id: string) =>
  useQuery({
    queryKey: ['users', 'detail', id],
    queryFn: () => userApi.get(id),
    enabled: !!id,
  });

export const useUserAudit = (id: string, after: string | null, enabled: boolean, pageSize = 20) =>
  useQuery({
    queryKey: ['users', 'audit', id, after, pageSize],
    queryFn: () => userApi.audit(id, after, pageSize),
    enabled: enabled && !!id,
  });

export const useSetUserStatus = () =>
  useApiMutation(userApi.setStatus, {
    permission: 'users.status',
    success: (_, input) =>
      input.isActive
        ? 'Đã kích hoạt tài khoản.'
        : 'Đã vô hiệu hóa tài khoản.',
  });

export const useUnlockUserLogin = () => useApiMutation(userApi.unlockLogin, {
  permission: 'users.unlockLogin',
  success: 'Đã gỡ khóa đăng nhập. Trạng thái hoạt động của tài khoản được giữ nguyên.',
});
