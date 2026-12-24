import { getWarehouseIdsInRegion, WarehouseRegionFilters } from '@/features/warehouses/components/WarehouseRegionFilters';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { useMemo, useState } from 'react';
import { Lock, Printer } from 'lucide-react';
import { useNavigate } from '@/shared/router/compat';
import { Button,
  ActionDropdown,
  DataTable,
  PageHeader,
  SearchSelect,
  ToggleSwitch,
  type ActionDropdownItem,
  type Column,
} from '@/shared/ui';
import { formatDate, vietnamDate } from '@/shared/lib';
import { daysBetween } from '@/shared/lib/dates';
import { useLockReasonLabel } from '@/shared/hooks/useInventoryReasonOptions';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useEnumParam, useQueryParams, useStringParam } from '@/shared/router/listState';
import { useCursorPagination } from '@/shared/pagination';
import { decodeSort, PAGINATION_PARAM_NAMES, PAGINATION_RESETS, parsePageSize } from '@/shared/pagination/urlSync';
import { useWarehouses } from '@/features/warehouses/hooks';
import {
  LabelPrintDialog,
  useAllQrLabels,
  type PrintTarget,
  type QrLabel,
} from '@/features/qr-labels';
import { useBatchesPage, useBatchLocks, useInventoryBalancesForPage, useProductCatalogForBatches } from '../hooks';
import { LockBatchDialog } from '../components/BatchLockDialog';
import {
  BATCHES_PAGE_SIZES,
  calculateIssuableQuantity,
  type BatchExpiryStatus,
  type BatchInventoryStatus,
  type BatchManagementStatus,
  type BatchesPageSize,
  type BatchSortField,
} from '../batchesGraphql';
import type { BatchInventoryItem, InventoryLockItem } from '../types';

const STATUS_DISPLAY = {
  Valid: { label: 'Còn hạn', tone: 'ok' },
  NearExpiry: { label: 'Cận hạn', tone: 'warn' },
  Expired: { label: 'Hết hạn', tone: 'danger' },
  Locked: { label: 'Có hàng khóa', tone: 'danger' },
  Disposed: { label: 'Đã tiêu hủy', tone: 'neutral' },
} as const satisfies Record<BatchManagementStatus, { label: string; tone: string }>;
const statuses = Object.keys(STATUS_DISPLAY) as BatchManagementStatus[];
const BATCH_STATUS_OPTIONS = ['', ...statuses.map(status => STATUS_DISPLAY[status].label)] as const;
type BatchStatusFilter = (typeof BATCH_STATUS_OPTIONS)[number];

const PAGE_RESETS = PAGINATION_RESETS;

export function BatchesPage() {
  const lockReasonLabel = useLockReasonLabel();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canPrintQr = can(user, 'qr.print');
  const canLockBatch = can(user, 'inventory.lock');

  const { params } = useQueryParams();

  const after = params.get('after') ?? undefined;
  const before = after ? undefined : (params.get('before') ?? undefined);
  const pageSize = parsePageSize(params.get('size'), BATCHES_PAGE_SIZES, 20) as BatchesPageSize;

  const [warehouseId, setWarehouseId] = useStringParam('wh', { resets: PAGE_RESETS });
  const [regionId, setRegionId] = useStringParam('region', { resets: PAGE_RESETS });
  const [productId, setProductId] = useStringParam('sku', { resets: PAGE_RESETS });
  const [issuable, setIssuable] = useStringParam('issuable', { resets: PAGE_RESETS });
  const [statusFilter, setStatusFilter] = useEnumParam<BatchStatusFilter>(
    'status', BATCH_STATUS_OPTIONS, '', { resets: PAGE_RESETS },
  );

  const rawSort = decodeSort(params.get(PAGINATION_PARAM_NAMES.SORT));
  const activeSort = rawSort?.field === 'expiry'
    ? { field: rawSort.field as BatchSortField, direction: rawSort.direction }
    : undefined;

  const { setParams } = useQueryParams();
  const activeSearch = params.get('q') ?? '';

  const clearFilters = () => {
    setParams({ status: null, wh: null, region: null, sku: null, issuable: null, [PAGINATION_PARAM_NAMES.SORT]: null, after: null, before: null, page: null });
  };

  // Reference data — unchanged from before migration: warehouses stays REST
  // (Warehouses module is out of this phase's scope); active locks stays REST
  // (InventoryLock has no entities.* resolver — confirmed Backend-only).
  const { data: warehouses = [] } = useWarehouses();
  const { data: warehouseDirectory = [] } = useWarehouseFilterOptions();
  const filterWarehouses = useMemo(() => {
    const regionNameByWarehouse = new Map(warehouseDirectory.map(w => [w.id, w.regionName]));
    return warehouses.flatMap(({ id, code, name, regionId, regionName }) => id
      ? [{ id, code, name, regionId, regionName: regionNameByWarehouse.get(id) ?? regionName }]
      : []);
  }, [warehouses, warehouseDirectory]);
  const { data: allActiveLocks = [], isSuccess: hasLockData } = useBatchLocks({ status: 'Active' });
  const qrQuery = useAllQrLabels();
  const productCatalogQuery = useProductCatalogForBatches();
  const productCatalog = useMemo(() => productCatalogQuery.data ?? [], [productCatalogQuery.data]);

  // Search-term → productId/warehouseId resolution, client-side against already-loaded
  // lists (product catalog + warehouse list) — zero extra round trips. See batchesGraphql.ts
  // header for why cross-entity search can't be pushed into a single GraphQL `where`.
  const searchProductIds = useMemo(() => {
    if (!activeSearch) return [];
    const q = activeSearch.toLowerCase();
    return productCatalog.filter((p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)).map((p) => p.id);
  }, [productCatalog, activeSearch]);
  const searchWarehouseIds = useMemo(() => {
    if (!activeSearch) return [];
    const q = activeSearch.toLowerCase();
    return warehouses.filter((w) => (w.name && w.name.toLowerCase().includes(q)) || (w.code && w.code.toLowerCase().includes(q))).map((w) => w.id).filter((id): id is string => !!id);
  }, [warehouses, activeSearch]);

  const query = useBatchesPage({
    size: pageSize,
    after,
    before,
    warehouseId: warehouseId || undefined,
    regionWarehouseIds: getWarehouseIdsInRegion(filterWarehouses, regionId),
    productId: productId || undefined,
    issuableOnly: issuable === '1',
    search: activeSearch || undefined,
    searchProductIds: activeSearch ? searchProductIds : undefined,
    searchWarehouseIds: activeSearch ? searchWarehouseIds : undefined,
    sort: activeSort,
    status: statuses.find(status => STATUS_DISPLAY[status].label === statusFilter),
  });

  const { pagingProps, sortProps } = useCursorPagination({
    pageInfo: query.data?.pageInfo,
    totalCount: query.data?.totalCount,
    loading: query.isLoading || query.isFetching,
    error: query.isPlaceholderData ? undefined : query.error,
    defaultPageSize: 20,
    pageSizeOptions: BATCHES_PAGE_SIZES,
    urlState: true,
  });

  const pageBatchIds = useMemo(() => (query.data?.rows ?? []).map((b) => b.id), [query.data?.rows]);
  const balancesQuery = useInventoryBalancesForPage(pageBatchIds);

  // Map of batchId -> real QR labels (unchanged — REST, loaded once)
  const qrLabelsByBatch = useMemo(() => {
    const map = new Map<string, QrLabel[]>();
    (qrQuery.data ?? []).forEach((label) => {
      if (label.batchId) {
        const list = map.get(label.batchId) || [];
        list.push(label);
        map.set(label.batchId, list);
      }
    });
    return map;
  }, [qrQuery.data]);

  const activeLockByBatch = useMemo(() => {
    const map = new Map<string, InventoryLockItem[]>();
    allActiveLocks.forEach((lock) => {
      const locks = map.get(lock.batchId);
      if (locks) locks.push(lock);
      else map.set(lock.batchId, [lock]);
    });
    return map;
  }, [allActiveLocks]);

  const productById = useMemo(() => new Map(productCatalog.map((p) => [p.id, p])), [productCatalog]);
  const warehouseById = useMemo(() => new Map(warehouses.map((w) => [w.id, w])), [warehouses]);
  const todayIso = vietnamDate();

  // Merge paged batches with balance, active locks, product and warehouse data.
  const enrichedRows: (BatchInventoryItem & { expiryStatus: BatchExpiryStatus; inventoryStatus: BatchInventoryStatus | null })[] = useMemo(() => {
    const balances = balancesQuery.data;
    return (query.data?.rows ?? []).map((b) => {
      const product = productById.get(b.productId);
      const warehouse = warehouseById.get(b.warehouseId);
      const balance = balances?.get(b.id);
      const locks = activeLockByBatch.get(b.id) ?? [];
      const onHandQuantity = balance?.onHandQuantity ?? 0;
      const reservedQuantity = balance?.reservedQuantity ?? 0;
      const lockedQuantity = locks.reduce((total, lock) => total + lock.lockedQuantity, 0);
      const expiryStatus = b.expiryStatus;
      const availableQuantity = calculateIssuableQuantity(onHandQuantity, reservedQuantity, lockedQuantity, expiryStatus);
      const remaining = daysBetween(todayIso, b.expirationDate);
      const shelfLifeDays = (product?.shelfLifeHours ?? 0) / 24;
      const remainingPct = shelfLifeDays > 0 ? Math.max(0, Math.min(100, Math.round((remaining / shelfLifeDays) * 100))) : undefined;

      return {
        batchId: b.id,
        batchCode: b.batchCode,
        warehouseId: b.warehouseId,
        warehouseCode: warehouse?.code ?? '',
        warehouseName: warehouse?.name ?? '',
        productId: b.productId,
        sku: product?.sku ?? '',
        productName: product?.name ?? '',
        expirationDate: b.expirationDate,
        expiryStatus,
        inventoryStatus: b.inventoryStatus,
        stockStatus: b.stockStatus,
        onHandQuantity,
        reservedQuantity,
        lockedQuantity,
        availableQuantity,
        hasLockRequiringResolution: locks.some(lock => lock.requiresResolution),
        version: b.version,
        updatedAt: b.updatedAt,
        code: b.batchCode,
        onHand: onHandQuantity,
        held: reservedQuantity,
        available: availableQuantity,
        expiry: b.expirationDate,
        remainingDays: remaining,
        remainingPct,
        shelfLifeDays,
      };
    });
  }, [query.data?.rows, balancesQuery.data, productById, warehouseById, activeLockByBatch, todayIso]);

  // Display order is the server order (default: HSD còn nhiều trước). The old per-page
  // in-stock-first regrouping was removed — it would break the HSD / user-selected order.
  const sorted = enrichedRows;

  // Dialog targets
  const [printTarget, setPrintTarget] = useState<PrintTarget | null>(null);
  const [wholeBatchTarget, setWholeBatchTarget] = useState<BatchInventoryItem | null>(null);

  const productOptions = useMemo(
    () =>
      productCatalog
        .map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true, sensitivity: 'base' })),
    [productCatalog],
  );

  const columns: Column<(typeof sorted)[number]>[] = [
    {
      key: 'wh',
      header: 'Kho',
      width: '160px',
      sortable: false,
      render: (b) => <span>{b.warehouseName}</span>,
      text: (b) => b.warehouseName,
    },
    {
      key: 'sku',
      header: 'SKU',
      width: '95px',
      render: (b) => (
        <span style={{ fontFamily: 'Arial, sans-serif', fontWeight: 600 }}>{b.sku}</span>
      ),
      text: (b) => b.sku,
    },
    {
      key: 'product',
      header: 'Tên sản phẩm',
      width: '200px',
      render: (b) => <><div>{b.productName}</div><div className="muted small">{b.sku}</div></>,
      text: (b) => b.productName,
    },
    {
      key: 'code',
      header: 'Mã lô hàng',
      width: '190px',
      sortable: true,
      render: (b) => (
        <span style={{ fontWeight: 600 }}>{b.batchCode}</span>
      ),
      text: (b) => b.batchCode,
    },
    {
      key: 'expiry',
      header: 'HSD',
      width: '110px',
      sortable: true,
      render: (b) => <span>{formatDate(b.expirationDate)}</span>,
      text: (b) => formatDate(b.expirationDate),
    },
    {
      key: 'pct',
      header: '% HSD còn',
      width: '100px',
      align: 'right',
      render: (b) => (
        <span>{b.remainingPct == null ? '—' : `${b.remainingPct}%`}</span>
      ),
      text: (b) => (b.remainingPct == null ? '—' : `${b.remainingPct}%`),
    },
    {
      key: 'onHand',
      header: 'Tồn thực tế',
      width: '100px',
      align: 'right',
      render: (b) => (
        <span>{b.onHandQuantity.toLocaleString('vi-VN')}</span>
      ),
      text: (b) => String(b.onHandQuantity),
    },
    {
      key: 'reserved',
      header: 'Đã giữ',
      width: '90px',
      align: 'right',
      render: (b) => (
        <span>{b.reservedQuantity.toLocaleString('vi-VN')}</span>
      ),
      text: (b) => String(b.reservedQuantity),
    },
    {
      key: 'locked',
      header: 'Bị khóa',
      width: '90px',
      align: 'right',
      render: (b) => {
        const locks = activeLockByBatch.get(b.batchId) ?? [];
        return b.lockedQuantity > 0 ? (
          <span
            style={{ color: '#B42318', fontWeight: 600 }}
            title={locks.map(lock => [lock.targetCode, lockReasonLabel(lock.reason)].filter(Boolean).join(' · ')).join('\n') || undefined}
          >
            {b.lockedQuantity.toLocaleString('vi-VN')}
          </span>
        ) : (
          <span>0</span>
        );
      },
      text: (b) => String(b.lockedQuantity),
    },
    {
      key: 'available',
      header: 'Có thể cấp',
      width: '100px',
      align: 'right',
      render: (b) => (
        <span style={{ fontWeight: 600 }}>
          {b.availableQuantity.toLocaleString('vi-VN')}
        </span>
      ),
      text: (b) => String(b.availableQuantity),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '185px',
      render: (b) => {
        const badges = b.inventoryStatus
          ? [STATUS_DISPLAY[b.expiryStatus], STATUS_DISPLAY[b.inventoryStatus]]
          : [STATUS_DISPLAY[b.expiryStatus]];
        return (
          <div className="row-wrap" style={{ gap: 4 }}>
            {badges.map(({ label, tone }) => <span key={label} className={`chip tone-${tone}`} style={{ whiteSpace: 'nowrap' }}>{label}</span>)}
          </div>
        );
      },
      text: (b) => [STATUS_DISPLAY[b.expiryStatus].label, b.inventoryStatus && STATUS_DISPLAY[b.inventoryStatus].label].filter(Boolean).join(' · '),
    },
    {
      key: 'qr',
      header: 'Tem QR',
      width: '105px',
      summaryWidth: '86px',
      align: 'center',
      render: (b) => {
        const labels = qrLabelsByBatch.get(b.batchId) || [];
        if (qrQuery.isLoading) {
          return <span className="muted" style={{ fontSize: 12 }}>…</span>;
        }
        if (labels.length === 0) {
          return <span className="muted" style={{ fontSize: 12 }}>Chưa có</span>;
        }
        return (
          <span
            className="chip tone-ok"
            style={{
              cursor: canPrintQr ? 'pointer' : 'default',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
            title={
              canPrintQr
                ? `Đã có ${labels.length} tem QR. Bấm để xem và in.`
                : `Đã có ${labels.length} tem QR.`
            }
            onClick={
              canPrintQr
                ? (e) => {
                    e.stopPropagation();
                    setPrintTarget({ kind: 'batch', batchId: b.batchId });
                  }
                : undefined
            }
          >
            {labels.length} tem
          </span>
        );
      },
      text: (b) => {
        const labels = qrLabelsByBatch.get(b.batchId) || [];
        return labels.length > 0 ? `${labels.length} tem` : 'Chưa có';
      },
    },
  ];

  return (
    <>
      <PageHeader title="Quản lý lô hàng" />
      <DataTable
        title="Danh sách lô hàng"
        reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
        rows={sorted}
        loading={query.isLoading || query.isPlaceholderData}
        error={query.isPlaceholderData ? undefined : query.error}
        rowKey={(b) => b.batchId || b.batchCode}
        columns={columns}
        summaryColumns={['code', 'product', 'wh', 'expiry', 'available', 'status', 'qr']}
        cursor={pagingProps}
        searchPlaceholder="Mã lô hàng, SKU, tên sản phẩm…"
        filterClassName="batches-filter-card"
        filterExtra={
          <>
        <label className="lbl">Trạng thái
          <SearchSelect searchable={false} ariaLabel="Trạng thái lô hàng"
            value={statusFilter}
            onChange={v => setStatusFilter(v as BatchStatusFilter)}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'Còn hạn', label: 'Còn hạn' },
              { value: 'Cận hạn', label: 'Cận hạn' },
              { value: 'Hết hạn', label: 'Hết hạn' },
              { value: 'Có hàng khóa', label: 'Có hàng khóa' },
              { value: 'Đã tiêu hủy', label: 'Đã tiêu hủy' },
            ]}
          />
        </label>
        <WarehouseRegionFilters warehouses={filterWarehouses}
            warehouseId={warehouseId} regionId={regionId} onWarehouseChange={setWarehouseId} onRegionChange={setRegionId} />
        <label className="lbl">Sản phẩm (SKU)
          <SearchSelect
            value={productId}
            onChange={(v) => setProductId(v)}
            options={[{ value: '', label: 'Tất cả sản phẩm' }, ...productOptions]}
          />
        </label>
          </>
        }
        onClear={clearFilters}
        sortSlot={
          <>
          <label className="lbl">Sắp xếp
            <SearchSelect searchable={false} ariaLabel="Sắp xếp hạn sử dụng"
              value={activeSort?.direction === 'asc' ? 'asc' : 'desc'}
              onChange={value => sortProps.onChange('expiry', value as 'asc' | 'desc')}
              options={[
                { value: 'asc', label: 'HSD tăng dần' },
                { value: 'desc', label: 'HSD giảm dần' },
              ]}
            />
          </label>
          <ToggleSwitch
            label="Hiển thị hàng tồn có thể cấp"
            checked={issuable === '1'}
            onChange={checked => setIssuable(checked ? '1' : '')}
          />
          </>
        }
        serverSort={{ ...sortProps, sortableFields: ['expiry'] }}
        onRowClick={(b) => navigate(`/batches/${b.batchId || b.batchCode}`)}
        rowActionsWidth="135px"
        rowActionHeader="Thao tác"
        rowActions={(b) => {
          // Build dropdown items
          const dropdownItems: ActionDropdownItem[] = [];

          const batchLabels = qrLabelsByBatch.get(b.batchId) || [];

          // 2. In tem QR (Blue)
          if (canPrintQr && batchLabels.length > 0) {
            dropdownItems.push({
              key: 'print-qr',
              label: 'In tem QR',
              icon: <Printer size={14} style={{ color: '#1D4ED8' }} />,
              color: '#1D4ED8',
              onClick: () => setPrintTarget({ kind: 'batch', batchId: b.batchId }),
              title: 'Xem và in tem QR của lô hàng',
            });
          }
          if (canLockBatch && hasLockData && b.onHandQuantity > b.lockedQuantity) {
            dropdownItems.push({
              key: 'lock-batch',
              label: 'Khóa cả lô',
              icon: <Lock size={14} />,
              onClick: () => setWholeBatchTarget(b),
            });
          }

          if (dropdownItems.length === 0) return null;

          return (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <ActionDropdown items={dropdownItems} />
            </div>
          );
        }}
      />

      {wholeBatchTarget && <LockBatchDialog
        key={wholeBatchTarget.batchId}
        open
        batch={wholeBatchTarget}
        target={{ kind: 'batch', code: wholeBatchTarget.batchCode }}
        onClose={() => setWholeBatchTarget(null)}
      />}

      {/* Print QR Dialog */}
      {printTarget && user && (
        <LabelPrintDialog
          ownerId={user.id}
          target={printTarget}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </>
  );
}
