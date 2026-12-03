import { WarehouseRegionFilters, type WarehouseFilterOption } from '@/features/warehouses/components/WarehouseRegionFilters';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { Card, ConfirmDialog, QueryState, SimpleTable } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { PalletScanInput } from './PalletScanInput';
import { PalletContents } from './PalletContents';
import { warehousePalletApi } from './warehousePalletApi';
import { addCartonScan, buildPalletMove, type PalletMovePayload, type WarehousePalletDetail } from './warehousePalletModel';
import { usePalletMutation } from './usePalletMutation';

type Operation = { kind: 'create'; warehouseId: string } | { kind: 'move'; payload: PalletMovePayload };

export function WarehousePalletManager({ warehouses }: { warehouses: WarehouseFilterOption[] }) {
  const { user } = useAuth();
  const allowed = warehouses.filter(w => user?.role === 'Admin' || user?.role === 'Operator' || user?.scope?.warehouseIds.includes(w.id));
  const [selected, setSelected] = useState('');
  const [regionId, setRegionId] = useState('');
  const [locked, setLocked] = useState(false);
  const regionalWarehouses = allowed.filter(w => !regionId || w.regionId === regionId);
  const warehouseId = regionalWarehouses.some(w => w.id === selected) ? selected : allowed.length === 1 && regionalWarehouses.length === 1 ? regionalWarehouses[0].id : '';
  if (!hasOperation(user, 'api:WarehousePallets.List')) return null;
  return <Card title="Pallet đang lưu kho · tách / gộp">
    <p>Chuyển tối đa 1000 thùng còn khả dụng mỗi lần giữa pallet trong cùng kho. Lô, SKU và hạn sử dụng của từng thùng được giữ nguyên.</p>
    <div className="row-wrap">
      <WarehouseRegionFilters warehouses={allowed} warehouseLabel="Kho thao tác pallet" warehouseAllLabel="Chọn kho được phân quyền"
        warehouseId={warehouseId} regionId={regionId} onWarehouseChange={setSelected} onRegionChange={setRegionId} disabled={locked} />
    </div>
    {warehouseId ? <PalletWorkspace key={warehouseId} warehouseId={warehouseId} onLockedChange={setLocked} /> : <p role="status">Chọn một kho để xem và sắp xếp pallet.</p>}
  </Card>;
}

function PalletWorkspace({ warehouseId, onLockedChange }: { warehouseId: string; onLockedChange: (locked: boolean) => void }) {
  const { user } = useAuth();
  const mayMove = hasOperation(user, 'api:WarehousePallets.Detail') && hasOperation(user, 'api:WarehousePallets.Move');
  const mayCreate = hasOperation(user, 'api:WarehousePallets.Create');
  const mayPrint = hasOperation(user, 'api:WarehousePallets.Label');
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['warehouse-pallets', warehouseId], queryFn: () => warehousePalletApi.list(warehouseId) });
  const [source, setSource] = useState<WarehousePalletDetail>();
  const [destination, setDestination] = useState<WarehousePalletDetail>();
  const [unassigned, setUnassigned] = useState(false);
  const [moveAll, setMoveAll] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [created, setCreated] = useState<WarehousePalletDetail>();
  const [loading, setLoading] = useState(false);
  const scanning = useRef(false);
  const [confirmation, setConfirmation] = useState<Operation | null>(null);
  const [notice, setNotice] = useState('');
  function reset() { setSource(undefined); setDestination(undefined); setCodes([]); setMoveAll(false); setConfirmation(null); }
  const mutation = usePalletMutation<Operation>(`warehouse:${warehouseId}`, (operation, id) => operation.kind === 'create' ? warehousePalletApi.create(operation.warehouseId, id) : warehousePalletApi.move(operation.payload, id), (result, operation) => {
    if (operation.kind === 'create') { setCreated(result as WarehousePalletDetail); setNotice('Đã tạo pallet trống. In nhãn, dán lên pallet rồi quét mã đích.'); }
    else { reset(); setNotice('Đã chuyển thùng. Quét lại cả hai pallet để thực hiện thao tác tiếp theo.'); }
    void Promise.all(['warehouse-pallets', 'qr-inventory'].map(key => client.invalidateQueries({ queryKey: [key] })));
  }, () => { reset(); setNotice('Yêu cầu chưa được chấp nhận. Quét lại nguồn, đích và các thùng cần chuyển.'); });
  const locked = loading || mutation.locked;
  useEffect(() => { onLockedChange(locked); return () => onLockedChange(false); }, [locked, onLockedChange]);
  async function scanPallet(code: string, target: 'source' | 'destination') {
    if (scanning.current || locked) return;
    scanning.current = true; setLoading(true); mutation.setError(''); setNotice('');
    if (target === 'source') { setSource(undefined); setCodes([]); setMoveAll(false); }
    else setDestination(undefined);
    try {
      const pallet = await warehousePalletApi.detail(warehouseId, code);
      if (pallet.code === (target === 'source' ? destination?.code : source?.code)) throw new Error('Pallet nguồn và đích phải khác nhau.');
      if (target === 'source') setSource(pallet); else setDestination(pallet);
    } catch (e) { mutation.setError(errorMessage(e)); }
    finally { scanning.current = false; setLoading(false); }
  }
  function preview() {
    if (!destination || locked) return;
    try { setConfirmation({ kind: 'move', payload: buildPalletMove(warehouseId, source, destination, codes, moveAll) }); }
    catch (e) { mutation.setError(e instanceof Error ? e.message : String(e)); }
  }
  async function print(id: string) {
    try { await warehousePalletApi.print(id); } catch (e) { mutation.setError(errorMessage(e)); }
  }
  return <div className="warehouse-pallet-workspace stack">
    <div className="row-wrap">{mayCreate && <button type="button" className="btn" disabled={locked} onClick={() => setConfirmation({ kind: 'create', warehouseId })}>Tạo pallet trống &amp; in nhãn</button>}<button type="button" className="btn" disabled={locked || list.isFetching} onClick={() => void list.refetch()}>Làm mới danh sách</button></div>
    {created && <p>Pallet mới: <b>{created.code}</b> {mayPrint && <button type="button" className="btn" onClick={() => void print(created.id)}>Mở nhãn QR để in</button>}</p>}
    {mutation.error && <p role="alert">{mutation.error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Đang đối chiếu pallet…</p>}
    <QueryState query={list}>{rows => <SimpleTable paginate rows={rows} columns={[
      { header: 'Pallet', cell: row => row.code }, { header: 'Số thùng', cell: row => row.cartonCount },
      { header: 'Nhãn', cell: row => mayPrint ? <button type="button" className="btn" onClick={() => void print(row.id)}>In QR</button> : '—' },
    ]} empty="Kho chưa có pallet. Tạo pallet trống để bắt đầu." />}</QueryState>
    {mayMove && <><label className="warehouse-pallet-option"><input type="checkbox" checked={unassigned} disabled={locked} onChange={e => { setUnassigned(e.target.checked); setSource(undefined); setCodes([]); setMoveAll(false); }} /> Gom thùng chưa thuộc pallet lưu kho</label>
    <div className="warehouse-pallet-grid">
      <div>{!unassigned && <PalletScanInput label="Quét pallet nguồn" disabled={locked} onScan={code => scanPallet(code, 'source')} />}{source && <PalletContents pallet={source} />}</div>
      <div><PalletScanInput label="Quét pallet đích" disabled={locked} onScan={code => scanPallet(code, 'destination')} />{destination && <PalletContents pallet={destination} />}</div>
    </div>
    {destination && (source || unassigned) && <>
      {source && <label className="warehouse-pallet-option"><input type="checkbox" checked={moveAll} disabled={locked} onChange={e => { setMoveAll(e.target.checked); setCodes([]); }} /> Chuyển toàn bộ {source.cartons.length} thùng nguồn sang đích</label>}
      {!moveAll && <PalletScanInput label="Quét từng thùng cần chuyển" target="thùng" disabled={locked} onScan={async code => {
        try {
          if (destination.cartons.some(c => c.code === code)) throw new Error('Thùng đã thuộc pallet đích.');
          setCodes(addCartonScan(codes, code, source)); mutation.setError('');
        } catch (e) { mutation.setError(e instanceof Error ? e.message : String(e)); }
      }} />}
      <p role="status">Sẽ chuyển {moveAll ? source?.cartons.length : codes.length} thùng từ {source?.code ?? 'các thùng chưa có pallet'} sang <b>{destination.code}</b>.</p>
      <ul className="warehouse-pallet-codes">{codes.map(code => <li key={code}>{code} <button type="button" className="btn" disabled={locked} aria-label={`Bỏ thùng chuyển ${code}`} onClick={() => setCodes(current => current.filter(c => c !== code))}>Bỏ quét</button></li>)}</ul>
      <button type="button" className="btn btn-primary" disabled={locked || !(moveAll ? source?.cartons.length : codes.length)} onClick={preview}>Kiểm tra &amp; xác nhận chuyển thùng</button>
    </>}</>}
    {mutation.retry && <div role="status"><p>Chưa xác định được kết quả. Thử lại cùng yêu cầu để tránh tạo hoặc chuyển trùng.</p><button type="button" className="btn btn-primary" disabled={mutation.busy} onClick={() => void mutation.submit(mutation.retry!)}>Thử lại yêu cầu pallet</button></div>}
    <ConfirmDialog open={!!confirmation} title={confirmation?.kind === 'create' ? 'Tạo pallet lưu kho' : 'Xác nhận chuyển thùng'} message={confirmation?.kind === 'create' ? 'Tạo mã pallet trống mới trong kho đang chọn, sau đó in và dán nhãn QR.' : confirmation && <p>Chuyển <b>{confirmation.payload.moveAll ? source?.cartons.length : confirmation.payload.cartonCodes.length}</b> thùng từ <b>{confirmation.payload.sourceCode ?? 'thùng chưa có pallet'}</b> sang <b>{confirmation.payload.destinationCode}</b>. Số dư tồn kho giữ nguyên.</p>} onClose={() => { if (!mutation.busy) setConfirmation(null); }} onConfirm={async () => { if (confirmation) { const payload = confirmation; setConfirmation(null); await mutation.submit(payload); } }} />
  </div>;
}
