import { RotateCcw } from 'lucide-react';
import { exportPages } from '@/shared/lib/exportPages';
import { WarehouseRegionFilters } from '@/features/warehouses/components/WarehouseRegionFilters';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { errorMessage } from '@/shared/api/errors';
import { AdvancedFilterCard, Button, DataTable, FormField, Input, PageHeader, SearchSelect, type Column } from '@/shared/ui';
import { stocktakeAccess } from './access';
import { stocktakesApi } from './api';
import { CreateStocktake } from './CreateStocktake';
import { StocktakeDetail } from './StocktakeDetail';
import { stocktakeStatusLabels } from './model';
import type { Stocktake, StocktakeStatus } from './types';
import './stocktakes.css';

export function StocktakesPage() {
  const { user } = useAuth();
  const access = stocktakeAccess(user);
  const client = useQueryClient();
  const [warehouseId, setWarehouseId] = useState('');
  const [regionId, setRegionId] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StocktakeStatus | ''>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const warehouses = useQuery({ queryKey: ['stocktakes', 'warehouses'], queryFn: stocktakesApi.warehouses,
    enabled: access.warehouses, retry: false });
  const loadPage = (page: number, pageSize: number) => stocktakesApi.list({ warehouseId: warehouseId || undefined, regionId: regionId || undefined, search: search.trim() || undefined, status: status || undefined, page, pageSize });
  const documents = useQuery({ queryKey: ['stocktakes', 'list', warehouseId, regionId, search.trim(), status, page, pageSize],
    queryFn: () => loadPage(page, pageSize),
    enabled: access.list, retry: false });
  const changed = () => { void client.invalidateQueries({ queryKey: ['stocktakes', 'list'] }); };
  const columns: Column<Stocktake>[] = [
    { key: 'code', header: 'Mã phiếu', summaryWidth: '24%', render: row => access.get ? <Button size="sm" variant="ghost" aria-label={`Xem ${row.code}`} onClick={() => setSelected(row.id)}>{row.code}</Button> : row.code },
    { key: 'warehouseName', header: 'Kho', text: row => row.warehouseName },
    { key: 'status', header: 'Trạng thái', text: row => stocktakeStatusLabels[row.status] },
    { key: 'lineCount', header: 'Số lô', text: row => row.lineCount, align: 'center' },
    { key: 'differenceCount', header: 'Lô chênh lệch', text: row => row.differenceCount, align: 'center' },
    { key: 'createdByName', header: 'Người tạo', text: row => row.createdByName },
    { key: 'createdAt', header: 'Ngày tạo', text: row => new Date(row.createdAt).toLocaleString('vi-VN') },
  ];
  const createAction = access.create && <Button variant="primary"
      disabled={!access.warehouses || !access.candidates || warehouses.isPending || !!warehouses.error || !warehouses.data?.length}
      onClick={() => setCreating(true)}>Tạo phiếu kiểm kê</Button>;
  return <div className="stocktakes-page">
    <PageHeader title="Kiểm kê & đối soát kho" />
    {warehouses.error && <div role="alert" className="stocktake-error">{errorMessage(warehouses.error)} <Button onClick={() => void warehouses.refetch()}>Thử tải kho lại</Button></div>}
    {access.warehouses && warehouses.isPending && <p role="status">Đang tải kho được phân công…</p>}
    {access.warehouses && warehouses.data?.length === 0 && <p>Chưa có kho được phân công để kiểm kê.</p>}
    {!access.list ? <>
      <p role="alert">Bạn chưa được cấp quyền xem danh sách kiểm kê.</p>
      {createAction}
    </> : <>
      <AdvancedFilterCard className="stocktake-filters">
        <FormField label="Tìm kiếm"><Input placeholder="Mã phiếu, tên hoặc mã kho" value={search}
          onChange={event => { setSearch(event.target.value); setPage(1); }} /></FormField>
        {access.warehouses && <WarehouseRegionFilters warehouses={warehouses.data ?? []}
          warehouseId={warehouseId} regionId={regionId}
          onWarehouseChange={id => { setWarehouseId(id); setPage(1); }}
          onRegionChange={id => { setRegionId(id); setPage(1); }} />}
        <FormField label="Trạng thái"><SearchSelect ariaLabel="Lọc theo trạng thái" placeholder="Gõ để tìm trạng thái…" value={status}
          options={[{ value: '', label: 'Tất cả trạng thái' }, ...Object.entries(stocktakeStatusLabels).map(([value, label]) => ({ value, label }))]}
          onChange={value => { setStatus(value as StocktakeStatus | ''); setPage(1); }} /></FormField>
        <Button type="button" onClick={() => { setSearch(''); setWarehouseId(''); setRegionId(''); setStatus(''); setPage(1); }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
      </AdvancedFilterCard>
      <DataTable title="Danh sách phiếu kiểm kê" actions={createAction}
        reloadAction={<Button disabled={documents.isFetching} onClick={() => void documents.refetch()}>Tải lại</Button>} columns={columns} summaryColumns={columns.map(column => column.key)} rows={documents.data?.items}
        rowKey={row => row.id} loading={documents.isFetching} error={documents.error} searchable={false} loadExportRows={() => exportPages(loadPage)}
        emptyText="Chưa có phiếu kiểm kê phù hợp." onRowClick={access.get ? row => setSelected(row.id) : undefined}
        server={{ page, size: pageSize, total: documents.data?.totalCount ?? 0, onPageChange: setPage,
          onPageSizeChange: size => { setPageSize(size); setPage(1); } }} />
    </>}
    <CreateStocktake open={creating} warehouses={warehouses.data ?? []} onClose={() => setCreating(false)}
      onCreated={document => { setCreating(false); setSelected(document.id); changed(); }} />
    {selected && access.get && <StocktakeDetail key={selected} id={selected} onClose={() => setSelected(null)} onChanged={changed} />}
  </div>;
}
