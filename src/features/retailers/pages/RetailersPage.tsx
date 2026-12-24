import { useState } from 'react';
import { useNavigate } from '@/shared/router/compat';
import { useEnumParam, useQueryParams, useStringParam } from '@/shared/router/listState';
import { useCursorPagination } from '@/shared/pagination';
import { decodeSort, PAGINATION_PARAM_NAMES, PAGINATION_RESETS, parsePageSize } from '@/shared/pagination/urlSync';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useRetailerModelTypes } from '@/shared/hooks/useRetailerModelTypes';
import {
  Button,
  DataTable,
  PageHeader,
  SearchSelect,
  StatusChip,
  type Column,
} from '@/shared/ui';
import { useRetailersPage } from '../hooks';
import {
  RETAILERS_PAGE_SIZES,
  RETAILERS_DEFAULT_SORT,
  RETAILERS_SORTABLE_FIELDS,
  isRetailerSortField,
  type RetailerListRow,
  type RetailersPageSize,
} from '../retailersGraphql';
import { RetailerFormDialog } from '../components/RetailerFormDialog';

const statusLabel: Record<string, string> = {
  Draft: 'Bản nháp',
  PendingApproval: 'Chờ duyệt',
  Active: 'Hoạt động',
  Rejected: 'Từ chối',
  Inactive: 'Ngưng hoạt động',
  Locked: 'Đã khóa',
};

const STATUS_VALUES = ['', 'Draft', 'PendingApproval', 'Active', 'Rejected', 'Inactive', 'Locked'] as const;
type StatusValue = (typeof STATUS_VALUES)[number];

const STATUS_FILTER_OPTIONS = [
  { label: 'Tất cả', value: '' },
  ...Object.entries(statusLabel).map(([value, label]) => ({ label, value })),
];

const PAGE_RESETS = PAGINATION_RESETS;

export function RetailersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { params } = useQueryParams();
  const [createOpen, setCreateOpen] = useState(false);
  const models = useRetailerModelTypes();
  const [modelFilter, setModelFilter] = useStringParam('retailerType', { resets: PAGE_RESETS });
  const modelLabels = new Map(models.data?.map(model => [model.code, model.label]));
  const modelOptions = [
    { value: '', label: 'Tất cả' },
    ...(models.data ?? []).map(model => ({
      value: model.code,
      label: model.enabled ? model.label : `${model.label} (ngừng sử dụng)`,
    })),
  ];
  if (modelFilter && !modelLabels.has(modelFilter)) modelOptions.push({ value: modelFilter, label: modelFilter });

  const after = params.get('after') ?? undefined;
  const before = after ? undefined : (params.get('before') ?? undefined);
  const pageSize = parsePageSize(params.get('size'), RETAILERS_PAGE_SIZES, 20) as RetailersPageSize;
  const search = params.get('q') ?? undefined;

  const [statusFilter, setStatusFilter] = useEnumParam<StatusValue>(
    'status',
    STATUS_VALUES,
    '',
    { resets: PAGE_RESETS },
  );

  const rawSort = decodeSort(params.get(PAGINATION_PARAM_NAMES.SORT));
  const activeSort = rawSort && isRetailerSortField(rawSort.field)
    ? { field: rawSort.field, direction: rawSort.direction }
    : RETAILERS_DEFAULT_SORT;

  const query = useRetailersPage({
    size: pageSize,
    after,
    before,
    status: statusFilter || undefined,
    retailerType: modelFilter || undefined,
    search: search || undefined,
    sort: activeSort,
  });

  const { pagingProps, sortProps } = useCursorPagination({
    pageInfo: query.data?.pageInfo,
    totalCount: query.data?.totalCount,
    loading: query.isLoading || query.isFetching,
    error: query.isPlaceholderData ? undefined : query.error,
    defaultPageSize: 20,
    pageSizeOptions: RETAILERS_PAGE_SIZES,
    urlState: true,
  });

  const rows = query.data?.rows ?? [];

  const columns: Column<RetailerListRow>[] = [
    { key: 'code', header: 'Mã', width: '120px', sortable: true, text: (row) => row.code },
    { key: 'name', header: 'Điểm bán', sortable: true, text: (row) => row.name },
    { key: 'phone', header: 'Số điện thoại', width: '140px', text: (row) => row.phone ?? '—' },
    { key: 'address', header: 'Địa chỉ', text: (row) => row.address ?? '—' },
    { key: 'type', header: 'Loại hình', text: (row) => modelLabels.get(row.retailerType) ?? row.retailerType },
    { key: 'declaredBy', header: 'Người khai báo', text: (row) => row.declaredByName ?? 'Chưa có thông tin' },
    { key: 'salesOwner', header: 'Sales quản lý', text: (row) => row.responsibleSalesName ?? 'Chưa phân công' },
    {
      key: 'credit',
      header: 'Công nợ',
      width: '110px',
      text: (row) => (row.creditTermDays ? `${row.creditTermDays} ngày` : 'Không'),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '140px',
      render: (row) => <StatusChip value={statusLabel[row.status] || row.status} />,
    },
  ];

  return (
    <>
      <PageHeader
        title="Nhà bán lẻ"
        subtitle="Theo dõi khai báo từ nhân viên bán hàng, duyệt nhà bán lẻ và quản lý hồ sơ nhà bán lẻ."
      />
      <DataTable
        title="Danh sách điểm bán"
        reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
        actions={
          can(user, 'retailers.create') ? (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              + Tạo nhà bán lẻ
            </Button>
          ) : undefined
        }
        rows={rows}
        loading={query.isLoading || query.isPlaceholderData}
        error={query.isPlaceholderData ? undefined : query.error}
        rowKey={(row) => row.id}
        columns={columns}
        summaryColumns={['code', 'name', 'phone', 'address', 'type', 'declaredBy', 'salesOwner', 'status']}
        onRowClick={(row) => navigate(`/retailers/${row.id}`)}
        searchPlaceholder="Mã, tên điểm bán, địa chỉ, số điện thoại..."
        cursor={pagingProps}
        serverSort={{ ...sortProps, ...activeSort, sortableFields: RETAILERS_SORTABLE_FIELDS }}
        hideDefaultSortOption
        onClear={() => { setStatusFilter(''); setModelFilter(''); }}
        filterExtra={
          <>
            <label className="lbl">
              Trạng thái
              <SearchSelect searchable={false} ariaLabel="Trạng thái"
                value={statusFilter}
                options={STATUS_FILTER_OPTIONS}
                onChange={value => setStatusFilter(value as StatusValue)}
              />
            </label>
            <label className="lbl">
              Loại mô hình
              <SearchSelect searchable={false} ariaLabel="Loại mô hình" value={modelFilter} options={modelOptions} onChange={setModelFilter} />
              {models.error && <span className="field-hint">Không tải được danh sách loại mô hình.</span>}
            </label>
          </>
        }
      />
      {createOpen && <RetailerFormDialog open retailer={null} onClose={() => setCreateOpen(false)} />}
    </>
  );
}
