import { RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError, errorMessage } from '@/shared/api/errors';
import { Button, Checkbox, FormField, Input, Modal, AdvancedFilterCard, TextArea } from '@/shared/ui';
import { WarehouseRegionFilters } from '@/features/warehouses/components/WarehouseRegionFilters';
import { stocktakesApi } from './api';
import { stocktakeAccess } from './access';
import type { Stocktake, StocktakeCreateInput, StocktakeWarehouse } from './types';

export function CreateStocktake({ open, warehouses, onClose, onCreated }: {
  open: boolean; warehouses: StocktakeWarehouse[]; onClose: () => void; onCreated: (document: Stocktake) => void;
}) {
  const { user } = useAuth();
  const access = stocktakeAccess(user);
  const [warehouseId, setWarehouseId] = useState('');
  const [regionId, setRegionId] = useState('');
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  // Keep the original body after a failed response: retry may resolve an already-created document.
  const [attempt, setAttempt] = useState<StocktakeCreateInput | null>(null);
  const [error, setError] = useState('');
  const candidates = useQuery({ queryKey: ['stocktakes', 'candidates', warehouseId],
    queryFn: () => stocktakesApi.candidates(warehouseId), enabled: open && !!warehouseId && access.candidates,
    retry: false, refetchOnWindowFocus: false });

  async function create() {
    if (inFlight.current || !access.create) return;
    if (!attempt && (!warehouseId || !batchIds.length || candidates.isFetching || candidates.isError)) return;
    const input = attempt ?? { operationId: crypto.randomUUID(), warehouseId, batchIds, note: note.trim() || null };
    setAttempt(input); inFlight.current = true; setBusy(true); setError('');
    try {
      const document = await stocktakesApi.create(input);
      setAttempt(null); setWarehouseId(''); setBatchIds([]); setNote(''); setSearch('');
      onCreated(document);
    } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) setAttempt(null);
    }
    finally { inFlight.current = false; setBusy(false); }
  }
  const frozen = busy || !!attempt;
  const visible = (candidates.data ?? []).filter(item => `${item.batchCode} ${item.sku} ${item.productName}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')));
  return <Modal open={open} title="Tạo phiếu kiểm kê" width={850} onClose={() => { if (!busy) onClose(); }} footer={<>
    <Button disabled={busy} onClick={onClose} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>
    <Button variant="primary" loading={busy} disabled={!access.create || (!attempt && (!warehouseId || !batchIds.length || candidates.isFetching || candidates.isError))}
      onClick={() => void create()}>{attempt ? 'Thử tạo lại' : 'Tạo phiếu'}</Button>
  </>}>
    <div className="stocktake-form">
      {error && <p role="alert" className="stocktake-error">{error}</p>}
      {attempt && !busy && <p className="stocktake-warning">Yêu cầu trước có thể đã tạo phiếu. Thử tạo lại sẽ dùng cùng yêu cầu để tránh tạo trùng; thông tin đang được giữ nguyên.</p>}
      <AdvancedFilterCard><WarehouseRegionFilters warehouses={warehouses} warehouseId={warehouseId} regionId={regionId}
        warehouseLabel="Kho kiểm kê *" warehouseAllLabel="Chọn kho được phân công" disabled={frozen}
        onRegionChange={setRegionId} onWarehouseChange={id => { setWarehouseId(id); setBatchIds([]); setSearch(''); }} />
        <Button type="button" disabled={frozen} onClick={() => { setWarehouseId(''); setRegionId(''); setBatchIds([]); setSearch(''); }}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
      </AdvancedFilterCard>
      <FormField label="Ghi chú"><TextArea value={note} maxLength={1000} disabled={frozen} onChange={event => setNote(event.target.value)} rows={2} /></FormField>
      <p>Chọn lô để chụp số tồn vật lý tại thời điểm tạo phiếu. Số tồn bao gồm hàng đã giữ và đang khóa. Đơn vị: thùng.</p>
      {!!warehouseId && !access.candidates && <p role="alert">Bạn chưa có quyền xem lô kiểm kê.</p>}
      {candidates.isFetching && <p role="status">Đang tải lô trong kho…</p>}
      {candidates.error && <div role="alert">{errorMessage(candidates.error)} <Button onClick={() => void candidates.refetch()}>Thử tải lô lại</Button></div>}
      {!!warehouseId && access.candidates && !candidates.isFetching && !candidates.error && <>
        <FormField label="Tìm lô"><Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Mã lô, SKU, sản phẩm" /></FormField>
        <p>Đã chọn {batchIds.length}/100 lô</p>
        <div className="stocktake-candidates">
          {!visible.length && <p>Không có lô phù hợp trong kho này.</p>}
          {visible.map(item => <div className="stocktake-candidate" key={item.batchId}>
            <Checkbox disabled={frozen || (!batchIds.includes(item.batchId) && batchIds.length >= 100)} checked={batchIds.includes(item.batchId)} onChange={checked => setBatchIds(ids => checked ? [...ids, item.batchId] : ids.filter(id => id !== item.batchId))}
              label={`${item.batchCode} · ${item.sku} · ${item.productName}`} />
            <span className="muted small">Tồn vật lý: {item.physicalQuantity} · Giữ: {item.reservedQuantity} · Khóa: {item.lockedQuantity} · {item.qrTracked ? 'Đếm theo QR' : 'Nhập số thùng'}</span>
          </div>)}
        </div>
      </>}
    </div>
  </Modal>;
}
