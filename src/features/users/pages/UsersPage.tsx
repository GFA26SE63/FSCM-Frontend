import { exportPages } from '@/shared/lib/exportPages';
import { userApi } from '../api';
import { useMemo, useState } from 'react';
import { useNavigate } from '@/shared/router/compat';
import { parsePage, useQueryParams } from '@/shared/router/listState';
import {
  Button,
  Chip,
  DataTable,
  PageHeader,
  SearchSelect,
  type Column,
} from '@/shared/ui';
import { formatDateTime } from '@/shared/lib';
import { roleLabel } from '@/shared/auth/roles';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useCurrentTime } from '@/shared/hooks';
import { useUsers } from '../hooks';
import { UserDialog } from '../components/UserDialog';
import { UserStatusButton } from '../components/UserStatusButton';
import { UserLoginUnlockButton } from '../components/UserLoginUnlockButton';
import type { User, UserFilters } from '../types';

const PAGE_SIZE = 20;
const ACTIVITIES: UserFilters['activity'][] = ['active', 'inactive'];

/** Bộ lọc danh sách tài khoản lấy từ URL (giá trị lạ → mặc định). */
function useUserFilters() {
  const { params, setParams } = useQueryParams();
  const search = params.get('q') ?? '';
  const rawRole = params.get('role') ?? '';
  const rawActivity = params.get('activity') ?? '';
  const temporarilyLocked = params.get('loginLockout') === 'locked' ? true : undefined;
  const page = parsePage(params.get('page'));
  const requestedSize = Number(params.get('size'));
  const pageSize = [10, 20, 50].includes(requestedSize) ? requestedSize : PAGE_SIZE;
  const sort = params.get('sort') === 'asc' ? 'asc' : 'desc';
  const filters = useMemo<UserFilters>(
    () => ({
      search,
      role: rawRole ?? '',
      activity: (ACTIVITIES as string[]).includes(rawActivity) ? (rawActivity as UserFilters['activity']) : '',
      temporarilyLocked,
      page,
      pageSize,
      sort,
    }),
    [search, rawRole, rawActivity, temporarilyLocked, page, pageSize, sort],
  );
  return { filters, setParams };
}

export function UsersPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const now = useCurrentTime();
  const [creating, setCreating] = useState(false);
  const { filters, setParams } = useUserFilters();
  const query = useUsers(filters);

  const columns: Column<User>[] = [
    {
      key: 'fullName',
      header: 'Họ tên',
      text: (user) => user.fullName,
      render: (user) => <strong>{user.fullName}</strong>,
    },
    {
      key: 'email',
      header: 'Email',
      summaryWidth: '20%',
      text: (user) => user.email,
    },
    {
      key: 'phone',
      header: 'Số điện thoại',
      text: (user) => user.phone || '—',
    },
    {
      key: 'role',
      header: 'Vai trò',
      text: (user) => roleLabel[user.role] ?? user.role,
    },
    {
      key: 'active',
      header: 'Trạng thái hoạt động',
      text: (user) => user.isActive ? 'Hoạt động' : 'Đã vô hiệu hóa',
      render: (user) => <Chip tone={user.isActive ? 'success' : 'neutral'}>{user.isActive ? 'Hoạt động' : 'Đã vô hiệu hóa'}</Chip>,
    },
    {
      key: 'loginLockout',
      header: 'Khóa đăng nhập do sai mật khẩu',
      text: (user) => user.lockedUntil && Date.parse(user.lockedUntil) > now
        ? `Tạm khóa đến ${formatDateTime(user.lockedUntil)} · còn ${Math.ceil((Date.parse(user.lockedUntil) - now) / 60000)} phút`
        : 'Không tạm khóa',
    },
    {
      key: 'created',
      header: 'Ngày tạo',
      text: (user) => formatDateTime(user.createdAt),
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng"
        subtitle="Quản lý tài khoản và phân quyền vai trò cho nhân sự."
        actions={(auth.user?.role === 'Admin' || auth.user?.permissions?.includes('roles')) &&
          <Button variant="ghost" onClick={() => navigate('/roles')}>Vai trò & phân quyền</Button>}
      />

      <DataTable
        title="Danh sách tài khoản"
        reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
        nowrap
        columns={columns}
        summaryColumns={['fullName', 'email', 'phone', 'role', 'active', 'loginLockout', 'created']}
        rows={query.data?.items}
        loading={query.isLoading}
        error={query.error}
        rowKey={(user) => user.id}
        searchPlaceholder="Họ tên, email hoặc số điện thoại…"
        filterClassName="users-filter-card"
        onClear={() => setParams({ q: null, role: null, activity: null, loginLockout: null, sort: null, page: null })}
        loadExportRows={() => exportPages((page, pageSize) => userApi.list({ ...filters, page, pageSize }))}
        server={{
          page: filters.page,
          size: filters.pageSize,
          total: query.data?.totalCount ?? 0,
          onPageSizeChange: size => setParams({ size, page: null }),
          search: filters.search,

          onPageChange: (page) =>
            setParams({ page: page > 1 ? page : null }),

          onSearchChange: (search) =>
            setParams({ q: search, page: null }),
        }}
        filterExtra={
          <>
            <label className="lbl">
              Vai trò
              <SearchSelect searchable={false}
                value={filters.role}
                options={[
                  { value: '', label: 'Tất cả' },
                  ...Object.entries(roleLabel).map(
                    ([value, label]) => ({
                      value,
                      label,
                    }),
                  ),
                ]}
                onChange={value =>
                  setParams({ role: value, page: null })
                }
              />
            </label>

            <label className="lbl">
              Trạng thái hoạt động
              <SearchSelect searchable={false}
                value={filters.activity}
                options={[
                  { value: '', label: 'Tất cả' },
                  {
                    value: 'active',
                    label: 'Hoạt động',
                  },
                  {
                    value: 'inactive',
                    label: 'Đã vô hiệu hóa',
                  },
                ]}
                onChange={value =>
                  setParams({ activity: value, page: null })
                }
              />
            </label>
            <label className="lbl">Khóa đăng nhập
              <SearchSelect searchable={false} value={filters.temporarilyLocked ? 'locked' : ''}
                options={[{ value: '', label: 'Tất cả' }, { value: 'locked', label: 'Đang tạm khóa do sai mật khẩu' }]}
                onChange={value => setParams({ loginLockout: value || null, page: null })} />
            </label>
            <label className="lbl">Ngày tạo<SearchSelect searchable={false} value={filters.sort} options={[{ value: 'desc', label: 'Mới nhất' }, { value: 'asc', label: 'Cũ nhất' }]} onChange={value => setParams({ sort: value === 'asc' ? 'asc' : null, page: null })} /></label>

          </>
        }
        actions={can(auth.user, 'users.create') && (
          <Button variant="primary" onClick={() => setCreating(true)}>+ Tạo tài khoản</Button>
        )}
        onRowClick={(user) =>
          navigate(
            `/users/${encodeURIComponent(user.id)}`,
          )
        }
        rowActionsWidth="184px"
        rowActions={(user) => <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
          <UserStatusButton user={user} />
          <UserLoginUnlockButton user={user} />
        </div>}
      />

      {creating && (
        <UserDialog
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
