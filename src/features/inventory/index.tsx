import { RotateCcw } from 'lucide-react';
import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { exportPages } from '@/shared/lib/exportPages';
import { WarehouseRegionFilters } from '@/features/warehouses/components/WarehouseRegionFilters';
import { loadQrInventory, type QrStock } from './inventoryGraphql';
import { hasScreen } from '@/shared/auth/permissions';
import './inventory.css';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { errorMessage } from '@/shared/api/errors';
import { AdvancedFilterCard, SearchSelect, Button, Card, PageHeader, Pagination, QueryState, SimpleTable } from '@/shared/ui';
import { receiptApi } from '@/features/receipts/api';
import { labelStatusText } from '@/features/qr-labels/types';
import { CartonDetailsDialog } from '@/features/factory-traceability';
import { formatDate, formatInstantDateTime } from '@/shared/lib/dates';
import { useAuth } from '@/shared/auth/AuthContext';


export function InventoryPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ warehouseId: '', regionId: '', status: '', syncStatus: '', search: '', page: 1, pageSize: 10 });
  const [search, setSearch] = useState('');
  const [selectedRow, setSelectedRow] = useState<QrStock | null>(null);
  const warehouses = useQuery({ queryKey: ['qr-inventory', 'warehouses'], queryFn: () => receiptApi.warehouses(true) });
  const traceWarehouses = (warehouses.data ?? []).filter(w => user?.role !== 'WarehouseKeeper' || user.scope?.warehouseIds.includes(w.id));
  const inventory = useQuery({
    queryKey: ['qr-inventory', filters],
    queryFn: () => loadQrInventory(filters),
    refetchInterval: 15000,
  });
  const changeFilter = (name: 'warehouseId' | 'regionId' | 'status' | 'syncStatus', value: string) =>
    setFilters(current => ({ ...current, [name]: value, page: 1 }));
  return <div className="carton-inventory">
    <PageHeader title="Danh sách thùng trong kho" subtitle="Theo dõi từng carton đã nhận vào FSCM, lô hàng / SKU và xác nhận nhập về Traceability." />
    <p className="row-wrap" style={{ gap: 12 }}><Link className="btn" to="/batches">Tồn và reservation theo batch</Link>{hasScreen(user, 'warehouse-inbound') && <Link className="btn" to="/warehouse-inbound">Nhập kho</Link>}</p>
    <Card title="Danh sách QR đã nhận" actions={<div className="row-wrap">
      <Button loading={inventory.isFetching} onClick={() => void inventory.refetch()}>Tải lại</Button>
      <ListExcelButton title="Danh sách QR đã nhận" disabled={inventory.isFetching || !inventory.data?.totalCount}
        headers={['Mã thùng', 'Lô nhà máy', 'SKU', 'Sản phẩm', 'Kho', 'Lô tồn', 'NSX', 'HSD', 'Trạng thái', 'Phiếu nhập']}
        rows={async () => (await exportPages((page, pageSize) => loadQrInventory({ ...filters, page, pageSize })))
          .map(r => [r.cartonCode, r.productionBatchCode, r.sku, r.productName, r.warehouseName, r.stockBatchCode,
            formatDate(r.productionDate), formatDate(r.expirationDate), labelStatusText(r.status), r.receiptCode])} />
    </div>}>
      <p>Mỗi dòng là một carton. Kho và trạng thái QR phản ánh vị trí hiện tại hoặc kho xuất khi đang vận chuyển.</p>
      <p className="muted">Allocation giữ số lượng theo batch; QR “Sẵn sàng” chưa được soạn nhưng có thể thuộc batch đang giữ cho đơn. Xem tồn khả dụng ở bảng batch. Trạng thái xác nhận nhà máy không làm thay đổi tồn đã nhập.</p>
      <AdvancedFilterCard as="form" onSubmit={e => { e.preventDefault(); setFilters(current => ({ ...current, search: search.trim(), page: 1 })); }}>
        <WarehouseRegionFilters warehouses={traceWarehouses}
          warehouseId={filters.warehouseId} regionId={filters.regionId}
          onWarehouseChange={id => changeFilter('warehouseId', id)} onRegionChange={id => changeFilter('regionId', id)} />
        <label className="lbl">Trạng thái QR <SearchSelect searchable={false} value={filters.status} onChange={value => changeFilter('status', value)}
          options={[{ value: '', label: 'Tất cả' }, ...['Available', 'Picked', 'InTransit', 'Delivered', 'Invalidated', 'Split'].map(value => ({ value, label: labelStatusText(value) }))]} /></label>
        <label className="lbl">Xác nhận về nhà máy <SearchSelect searchable={false} value={filters.syncStatus} onChange={value => changeFilter('syncStatus', value)}
          options={[{ value: '', label: 'Tất cả' }, { value: 'Pending', label: 'Chờ gửi / đang thử lại' }, { value: 'Synced', label: 'Đã xác nhận' }, { value: 'Legacy', label: 'Dữ liệu cũ chưa có xác nhận' }]} /></label>
        <label>Tìm QR / lô hàng / SKU <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Quét CID hoặc nhập mã lô" /></label>
        <button className="btn" type="submit">Tìm kiếm</button>
        <Button type="button" onClick={() => { setSearch(''); setFilters(current => ({ ...current, warehouseId: '', regionId: '', status: '', syncStatus: '', search: '', page: 1 })); }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
      </AdvancedFilterCard>
      {warehouses.isError && <p role="alert">Không tải được danh sách kho. Bảng QR vẫn giới hạn theo quyền của bạn. {errorMessage(warehouses.error)}</p>}
      <QueryState query={inventory}>{data => <>
        <SimpleTable paginate={false} rows={data.items} columns={[
          { header: 'Thùng / QR', width: '260px', cell: r => <button className="btn btn-sm inventory-code" aria-label={`Xem chi tiết thùng ${r.cartonCode}`} onClick={() => setSelectedRow(r)}><span>{r.cartonCode}</span></button> },
          { header: 'Lô nhà máy', width: '240px', cell: r => <>{r.productionBatchCode}</> },
          { header: 'SKU / sản phẩm', width: '200px', cell: r => <>{r.sku}<br />{r.productName}<br />{r.unitsPerCarton} sản phẩm/carton</> },
          { header: 'Kho hiện tại / mã tồn', width: '260px', cell: r => <>{r.warehouseCode} · {r.warehouseName}<br /><Link to={`/batches/${encodeURIComponent(r.stockBatchId)}`}>{r.stockBatchCode}</Link></> },
          { header: 'NSX / HSD', width: '130px', cell: r => <>{formatDate(r.productionDate)}<br />{formatDate(r.expirationDate)}</> },
          { header: 'Trạng thái QR', width: '150px', cell: r => labelStatusText(r.status) },
          { header: 'Phiếu nhập nhà máy / nhận lúc', width: '230px', cell: r => <>{r.receiptCode ?? 'Dữ liệu cũ'}<br />{r.receivedAt ? formatInstantDateTime(r.receivedAt) : '—'}</> },
          { header: 'Xác nhận về Traceability', width: '210px', cell: r => r.syncedAt ? <>Đã xác nhận<br />{formatInstantDateTime(r.syncedAt)}</> : r.hasAcknowledgement ? <>Chờ gửi · {r.syncAttempts} lần thử{r.syncError && <><br />Lỗi lần trước: {r.syncError}</>}</> : 'Dữ liệu cũ chưa có ACK' },
        ]} empty="Chưa có carton từ Traceability trong phạm vi và bộ lọc này. Tạo phiếu nhập và kiểm đếm carton theo phiếu xuất để nhận hàng." />
        <Pagination currentPage={data.page} totalPages={Math.max(1, Math.ceil(data.totalCount / data.pageSize))}
          totalCount={data.totalCount} pageSize={data.pageSize} itemCount={data.items.length} loading={inventory.isFetching}
          hasPrev={data.page > 1} hasNext={data.page * data.pageSize < data.totalCount}
          onPage={page => setFilters(current => ({ ...current, page }))}
          onPrev={() => setFilters(current => ({ ...current, page: data.page - 1 }))}
          onNext={() => setFilters(current => ({ ...current, page: data.page + 1 }))}
          onPageSizeChange={pageSize => setFilters(current => ({ ...current, pageSize, page: 1 }))} />
      </>}</QueryState>
    </Card>
    {selectedRow && <CartonDetailsDialog row={selectedRow} warehouses={traceWarehouses} onClose={() => setSelectedRow(null)} />}
  </div>;
}
