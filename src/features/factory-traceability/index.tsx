import { useState } from 'react';
import { ExternalLink, ScanLine, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { graphql } from '@/shared/api/graphql';
import type { QrStock } from '@/features/inventory/inventoryGraphql';
import { qrLabelApi } from '@/features/qr-labels/api';
import { labelStatusText, missingSourceText } from '@/features/qr-labels/types';
import { receiptApi } from '@/features/receipts/api';
import type { WarehouseFilterOption } from '@/features/warehouses/components/WarehouseRegionFilters';
import { Button, Card, Fields, Input, Modal, PageHeader, QueryState, SimpleTable } from '@/shared/ui';
import { formatDate, formatInstantDateTime } from '@/shared/lib/dates';
import { statusLabel } from '@/shared/lib/status';

interface Batch { id: string; code: string; factoryCode: string; productionLine: string; productionDate: string; expirationDate: string; unitsPerCarton: number }
interface Pallet { id: string; code: string; status: string; destinationWarehouseId: string | null; receivedAt: string | null }
interface Carton { id: string; code: string; sequence: number }
interface Unit { id: string; code: string; sequence: number }
interface Trace { currentStock: { cartonId: string; warehouseId: string; status: string; stockBatchId: string }[]; batch: Batch; sku: string; pallet: Pallet | null; carton: Carton | null; unit: Unit | null; units: Unit[]; history: { cartonId: string; code: string; kind: string; reason: string; status: string; warehouseId: string; scannedAt: string | null }[] }
const status: Record<string, string> = { Packed: 'Đã đóng thùng', Dispatched: 'Đã xuất nhà máy', Received: 'Kho đã nhận' };

export function CartonDetailsDialog({ row, warehouses, onClose }: {
  row: QrStock;
  warehouses: WarehouseFilterOption[];
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ['qr-inventory', 'detail', row.cartonCode],
    queryFn: () => qrLabelApi.detail(row.cartonCode),
  });
  return <Modal open width={980} title={`Chi tiết thùng · ${row.cartonCode}`} onClose={onClose}>
    <Fields cols={2} items={[
      { label: 'Sản phẩm', value: `${row.sku} · ${row.productName}` },
      { label: 'Kho hiện tại / kho xuất', value: `${row.warehouseCode} · ${row.warehouseName}` },
      { label: 'Lô sản xuất nhà máy (BID)', value: row.productionBatchCode },
      { label: 'Lô kho', value: <Link to={`/batches/${encodeURIComponent(row.stockBatchId)}`}>{row.stockBatchCode}</Link> },
      { label: 'Ngày sản xuất', value: formatDate(row.productionDate) },
      { label: 'Phiếu nhập', value: row.receiptCode ? <Link to={`/warehouse-inbound/${encodeURIComponent(row.receiptCode)}`}>{row.receiptCode}</Link> : 'Dữ liệu cũ' },
      { label: 'Xác nhận về nhà máy', value: row.syncedAt ? formatInstantDateTime(row.syncedAt) : row.hasAcknowledgement ? 'Chờ gửi xác nhận' : 'Chưa có xác nhận' },
      { label: 'Số lần gửi xác nhận', value: row.syncAttempts },
      { label: 'Lỗi đồng bộ gần nhất', value: row.syncError || '—' },
    ]} />
    <strong>Lịch sử QR</strong>
    <QueryState query={detail}>{data => <>
      <div>{data.label.sku} · {data.label.warehouseCode} · {(data.label.status === 'Missing' && missingSourceText(data.events)) || labelStatusText(data.label.status)}</div>
      <SimpleTable paginate={data.events.length > 10} rows={data.events} columns={[
        { header: 'Thời gian', cell: e => formatInstantDateTime(e.occurredAt) },
        { header: 'Kho / sự kiện', cell: e => `${e.warehouseCode} · ${statusLabel('qrEvent', e.eventType)}` },
        { header: 'Trạng thái', cell: e => `${labelStatusText(e.fromStatus)} → ${labelStatusText(e.toStatus)}` },
        { header: 'Chứng từ', cell: e => e.referenceCode ? (e.referenceCode.startsWith('PNK-') || e.referenceCode.startsWith('WH-REC-') ? <Link to={`/warehouse-inbound/${encodeURIComponent(e.referenceCode)}`}>{e.referenceCode}</Link> : e.referenceCode) : '—' },
      ]} />
    </>}</QueryState>
    <TraceLookup warehouses={warehouses} initialCode={row.cartonCode} />
  </Modal>;
}

export const isExcludedTraceCode = (code: string) => /^(?:PID|UID)(?:[-\s]|$)/i.test(code.trim());

export function TraceLookup({ warehouses, initialCode = '', title = 'Truy xuất nguồn gốc nhà máy' }: {
  warehouses?: WarehouseFilterOption[];
  initialCode?: string;
  title?: string;
}) {
  const [input, setInput] = useState(initialCode);
  const [code, setCode] = useState(initialCode);
  const [invalidCode, setInvalidCode] = useState(false);
  const trace = useQuery({ queryKey: ['factory-trace', code], queryFn: () => graphql<{ factoryTrace: Trace }>(`query FactoryTrace($code: String!) { factoryTrace(code: $code) { sku batch { id code factoryCode productionLine productionDate expirationDate unitsPerCarton } pallet { id code status destinationWarehouseId receivedAt } carton { id code sequence } unit { id code sequence } units { id code sequence } history { cartonId code kind reason status warehouseId scannedAt } currentStock { cartonId warehouseId status stockBatchId } } }`, { code }).then(data => data.factoryTrace), enabled: !!code, retry: false });
  const directory = useQuery({
    queryKey: ['qr-inventory', 'warehouses'],
    queryFn: () => receiptApi.warehouses(true),
    enabled: warehouses === undefined && !!code,
  });
  const warehouseName = (id: string) => {
    const match = (warehouses ?? directory.data)?.find(w => w.id === id);
    return match ? [match.code, match.name].filter(Boolean).join(' · ') : 'Chưa xác định kho';
  };
  return <Card title={title}>
    <form className="row-wrap" style={{ alignItems: 'flex-end' }} onSubmit={e => {
      e.preventDefault();
      const excluded = isExcludedTraceCode(input);
      setInvalidCode(excluded);
      setCode(excluded ? '' : input.trim());
    }}>
      <label className="lbl" style={{ flex: '1 1 260px', minWidth: 0 }}>
        Mã lô hàng / mã thùng
        <span className="search-input">
          <ScanLine size={18} aria-hidden />
          <Input required value={input} onChange={e => { setInput(e.target.value); setInvalidCode(false); }} placeholder="BID / CID" />
        </span>
      </label>
      <Button type="submit" variant="primary" loading={trace.isFetching}>
        {!trace.isFetching && <Search size={16} aria-hidden />} Tra cứu
      </Button>
    </form>
    {invalidCode && <p role="alert" className="danger">Vui lòng nhập mã lô (BID) hoặc mã thùng (CID).</p>}
    {code && <QueryState query={trace}>{t => <div className="stack" style={{ marginTop: 20 }}>
      <Fields cols={3} items={[
        { label: 'SKU', value: t.sku },
        { label: 'Lô hàng gốc', value: t.batch.code },
        { label: 'Nhà máy · Dây chuyền', value: `${t.batch.factoryCode} · ${t.batch.productionLine}` },
        { label: 'Ngày sản xuất', value: formatDate(t.batch.productionDate) },
        { label: 'Hạn sử dụng', value: formatDate(t.batch.expirationDate) },
        { label: 'Sản phẩm / Thùng', value: t.batch.unitsPerCarton },
        { label: 'Pallet gốc', value: t.pallet?.code },
        { label: 'Thùng', value: t.carton?.code },
        { label: 'Số sê-ri', value: t.unit?.code },
      ]} />
      {t.pallet && <div>Trạng thái chuyến nhà máy · <strong>{status[t.pallet.status] ?? t.pallet.status}</strong>{t.pallet.receivedAt && ` · Nhận ${formatInstantDateTime(t.pallet.receivedAt)}`}</div>}
      {t.units.length > 0 && <details><summary>{t.units.length} số sê-ri sản phẩm trong thùng</summary><SimpleTable rows={t.units} columns={[
        { header: 'Số thứ tự', cell: u => u.sequence }, { header: 'Số sê-ri sản phẩm', cell: u => u.code },
      ]} /></details>}
      <h3 className="sec">Vị trí hiện tại</h3>
      <SimpleTable rows={t.currentStock} columns={[
        { header: 'Thùng', cell: c => c.cartonId }, { header: 'Kho hiện tại / kho xuất khi đang chuyển', cell: c => warehouseName(c.warehouseId) }, { header: 'Trạng thái hiện tại', cell: c => statusLabel('stock', c.status) },
      ]} />
      <h3 className="sec">Lịch sử giao dịch kho</h3>
      <SimpleTable rows={t.history} columns={[
        { header: 'Thùng', cell: h => h.cartonId }, { header: 'Phiếu', cell: h => h.code },
        { header: 'Nghiệp vụ', cell: h => `${statusLabel('documentKind', h.kind)} · ${statusLabel('documentReason', h.reason)} · ${statusLabel('warehouseDocument', h.status)}` },
        { header: 'Thời gian quét', cell: h => h.scannedAt ? formatInstantDateTime(h.scannedAt) : 'Chờ quét' },
      ]} empty="Chưa có giao dịch kho trong phạm vi truy cập." />
    </div>}</QueryState>}
  </Card>;
}

export function FactoryTraceabilityPage() {
  const application = useQuery({ queryKey: ['factory-application'], queryFn: () => graphql<{ factoryApplicationUrl: string }>('query FactoryApplication { factoryApplicationUrl }').then(data => ({ url: data.factoryApplicationUrl })) });
  return <>
    <PageHeader title="Hệ thống nhà máy · truy xuất nguồn gốc" subtitle="Nhà máy vận hành trong ứng dụng riêng. FSCM nhận danh sách đóng gói và gửi xác nhận nhập hàng qua API." />
    <Card title="Mở ứng dụng truy xuất nguồn gốc"><QueryState query={application}>{data => <>
      <p>Tạo lô hàng theo số carton, in QR từng thùng và xuất đến kho trên ứng dụng nhà máy.</p>
      <div className="row-wrap">
        <a className="btn btn-primary" href={data.url} target="_blank" rel="noopener noreferrer">Mở ứng dụng nhà máy <ExternalLink size={16} aria-hidden /></a>
        <Link className="btn" to="/warehouse-inbound">Nhập kho FSCM</Link>
      </div>
    </>}</QueryState></Card>
    <TraceLookup />
  </>;
}
