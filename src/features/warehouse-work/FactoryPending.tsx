import { Download, RotateCcw } from 'lucide-react';
import { WarehouseRegionFilters, type WarehouseFilterOption } from '@/features/warehouses/components/WarehouseRegionFilters';
import { useState } from 'react';
import { receiptCartonColumns } from './receiptCartons';
import { AdvancedFilterCard, Button, Card, ConfirmDialog, QueryState, SearchSelect, SimpleTable } from '@/shared/ui';
import { downloadExcel } from '@/shared/lib/excel';
import { errorMessage } from '@/shared/api/errors';
import { formatDate, formatInstantDateTime } from '@/shared/lib/dates';
import { useStringParam } from '@/shared/router/listState';

export interface FactoryInboundPallet {
  palletId: string; palletCode: string; destinationWarehouseId: string; dispatchedAt: string | null;
  batchCode: string; sku: string; productName: string; cartonCount: number; expirationDate: string;
  receiptDocumentId: string | null;
  dispatchNoteId?: string | null; dispatchCode?: string | null; vehicleNumber?: string | null; driverName?: string | null;
}

/**
 * One factory dispatch note (PXN) waiting at the warehouse, with every pallet on it; GET factory-pending-dispatches.
 * Pallets dispatched before dispatch notes existed come as a group of one with `dispatchNoteId` null.
 */
export interface FactoryInboundDispatch {
  key: string; dispatchNoteId: string | null; dispatchCode: string; destinationWarehouseId: string;
  dispatchedAt: string | null; vehicleNumber: string | null; driverName: string | null;
  pallets: FactoryInboundPallet[]; receiptDocumentId: string | null;
}

const cartons = (d: FactoryInboundDispatch) => d.pallets.reduce((sum, p) => sum + (p.cartonCount || 0), 0);

export function FactoryPending({ query, warehouses, admin, busy, onOpen, refresh }: {
  query: { data: FactoryInboundDispatch[] | undefined; isLoading: boolean; error: unknown };
  warehouses: WarehouseFilterOption[];
  admin: boolean; busy: boolean; onOpen: (dispatch: FactoryInboundDispatch) => void; refresh: () => void;
}) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState<FactoryInboundDispatch | null>(null);
  const [warehouseFilter, setWarehouseFilter] = useStringParam('incomingWarehouse');
  const [regionFilter, setRegionFilter] = useStringParam('incomingRegion');
  const [search, setSearch] = useStringParam('incomingQuery');
  const [sort, setSort] = useStringParam('incomingSort');
  const effectiveWarehouse = warehouses.length === 1 ? warehouses[0].id : warehouses.some(w => w.id === warehouseFilter) ? warehouseFilter : '';
  const term = search.trim().toLocaleLowerCase('vi');
  const visible = (query.data ?? []).filter(d => !d.receiptDocumentId
    && warehouses.some(w => w.id === d.destinationWarehouseId && (!regionFilter || w.regionId === regionFilter))
    && (!effectiveWarehouse || d.destinationWarehouseId === effectiveWarehouse)
    && [d.dispatchCode, d.vehicleNumber, d.driverName, ...d.pallets.flatMap(p => [p.palletCode, p.batchCode, p.sku, p.productName])]
      .join(' ').toLocaleLowerCase('vi').includes(term));
  const dispatchedAt = (dispatch: FactoryInboundDispatch) => Date.parse(dispatch.dispatchedAt ?? '') || 0;
  const sorted = visible.sort((a, b) => sort === 'oldest' ? dispatchedAt(a) - dispatchedAt(b) : dispatchedAt(b) - dispatchedAt(a));
  const warehouseName = (id: string) => warehouses.find(w => w.id === id)?.name ?? id;
  const title = 'Danh sách hàng chờ nhận từ nhà máy';
  async function exportExcel() {
    setExportError(null);
    setExporting(true);
    try {
      await downloadExcel('hang-cho-nhan-tu-nha-may.xlsx', [{
        name: 'Phiếu xuất nhà máy', title,
        blocks: [{
          columns: ['Phiếu xuất', 'Ngày xuất', 'Xe', 'Tài xế', 'Số thùng', 'Kho nhận'].map(header => ({ header })),
          rows: sorted.map(dispatch => [dispatch.dispatchCode, formatInstantDateTime(dispatch.dispatchedAt),
            dispatch.vehicleNumber, dispatch.driverName, cartons(dispatch), warehouseName(dispatch.destinationWarehouseId)]),
        }],
      }]);
    } catch (error) {
      setExportError(error);
    } finally {
      setExporting(false);
    }
  }
  return <div className="stack">
    <AdvancedFilterCard className="factory-pending-filters">
      <label className="lbl factory-pending-search">Tìm kiếm<input className="inp" value={search} onChange={e => setSearch(e.target.value)} placeholder="Mã phiếu xuất, lô hàng, SKU hoặc biển số xe" /></label>
      <WarehouseRegionFilters warehouses={warehouses} warehouseLabel="Kho nhận" warehouseId={effectiveWarehouse}
        regionId={regionFilter} onWarehouseChange={setWarehouseFilter} onRegionChange={setRegionFilter} />
      <label className="lbl">Sắp xếp<SearchSelect searchable={false} ariaLabel="Sắp xếp" value={sort === 'oldest' ? 'oldest' : ''} onChange={setSort}
        options={[{ value: '', label: 'Mới nhất' }, { value: 'oldest', label: 'Cũ nhất' }]} /></label>
      <Button type="button" onClick={() => { setSearch(''); setWarehouseFilter(''); setRegionFilter(''); setSort(''); }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
    </AdvancedFilterCard>
  <Card title={title} actions={<div className="row-wrap">
    <Button disabled={busy || query.isLoading} onClick={refresh}>Tải lại</Button>
    <Button loading={exporting} disabled={query.isLoading || sorted.length === 0}
      onClick={() => void exportExcel()}><Download size={16} aria-hidden /> Xuất Excel</Button>
  </div>}>
    {!!exportError && <p role="alert">{errorMessage(exportError)}</p>}
    <QueryState query={query}>{() => <SimpleTable paginate resetPageKey={[search, warehouseFilter, regionFilter, sort].join('|')} rows={sorted} columns={[
      { header: 'Phiếu xuất / ngày xuất', width: '260px', cell: d => <><b className="warehouse-pallet-code">{d.dispatchCode}</b><div className="muted">{d.dispatchedAt ? formatInstantDateTime(d.dispatchedAt) : '—'}</div></> },
      { header: 'Xe / tài xế', width: '180px', cell: d => [d.vehicleNumber, d.driverName].filter(Boolean).join(' · ') || '—' },
      { header: 'Hàng cần nhận', width: '300px', cell: d =>
        d.pallets.map(p => <div key={p.palletId}><span className="warehouse-pallet-code">{p.batchCode}</span> · {p.sku} · {p.cartonCount} thùng · HSD {formatDate(p.expirationDate)}</div>) },
      ...receiptCartonColumns<FactoryInboundDispatch>(d => ({ expected: cartons(d), received: 0, missing: 0, damaged: 0 })),
      { header: 'Kho nhận cố định', width: '180px', cell: d => warehouseName(d.destinationWarehouseId) },
      { header: 'Thao tác', width: '210px', cell: d => admin ? 'Chờ thủ kho kiểm đếm'
        : <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => setConfirming(d)}>Bắt đầu kiểm đếm</button> },
    ]} empty="Không có phiếu xuất nhà máy chờ nhận tại các kho được phân công." />}</QueryState>
    {confirming && <ConfirmDialog
      open={true}
      title="Xác nhận mở phiếu nhập kho"
      confirmLabel="Bắt đầu kiểm đếm"
      onClose={() => setConfirming(null)}
      onConfirm={() => {
        const target = confirming;
        setConfirming(null);
        onOpen(target);
      }}
      message={<div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p>Bạn sắp mở một phiếu nhập kho (PNK) cho phiếu xuất xưởng sau.</p>
        <div style={{ background: 'var(--c-bg-subtle, #f8f9fa)', padding: 12, borderRadius: 8, fontSize: 14 }}>
          <div><b>Phiếu xuất:</b> <span className="warehouse-pallet-code">{confirming.dispatchCode}</span></div>
          <div><b>Xe / tài xế:</b> {[confirming.vehicleNumber, confirming.driverName].filter(Boolean).join(' · ') || '—'}</div>
          <div><b>Số lượng dự kiến:</b> {cartons(confirming)} thùng carton</div>
          <div><b>{'Lô hàng'}:</b> {confirming.pallets.map(p => p.batchCode).join(', ')}</div>
          <div><b>Kho nhận cố định:</b> {warehouseName(confirming.destinationWarehouseId)}</div>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--c-text-muted, #666)' }}>
          Xác nhận kết quả kiểm đếm từng dòng trước khi hoàn tất phiếu nhập kho.
        </p>
      </div>}
    />}
  </Card></div>;
}
