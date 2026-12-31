import { RotateCcw } from 'lucide-react';
import { useWarehouseFilterOptions } from '@/features/warehouses/hooks';
import { WarehouseRegionFilters } from '@/features/warehouses/components/WarehouseRegionFilters';
import { useState } from 'react';
import { useLocation, useNavigate } from '@/shared/router/compat';
import { ApiError } from '@/shared/api/errors';
import { AdvancedFilterCard, SearchSelect, Button, Callout, Card, Checkbox, ConfirmDialog, FormField, Input, PageHeader, QueryState, Select, SimpleTable, TextArea } from '@/shared/ui';
import { formatCases, formatDate, formatMoney } from '@/shared/lib';
import { useDisposalReasonOptions } from '@/shared/hooks/useInventoryReasonOptions';
import { useCreateDisposal, useDisposalCandidates, useLockedDisposalTargets } from '../hooks';
import { disposalTargetNames, type Disposal, type DisposalCandidate, type LockedDisposalTarget } from '../types';

type DisposalRow =
  | (DisposalCandidate & { source: 'expired'; key: string; code: string })
  | (LockedDisposalTarget & { source: 'locked'; key: string });

const rowLineStyle = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;
const maxSelection = 100;

export function DisposalFormPage() {
  const navigate = useNavigate();
  const { search: locationSearch } = useLocation();
  const expired = useDisposalCandidates();
  const locked = useLockedDisposalTargets();
  const create = useCreateDisposal();
  const { data: warehouseDirectory = [] } = useWarehouseFilterOptions();

  const [source, setSource] = useState(() => new URLSearchParams(locationSearch).get('scope') === 'locked' ? 'locked' : '');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [overdue, setOverdue] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [region, setRegion] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [method, setMethod] = useState<Disposal['method']>('Tiêu hủy tại kho');
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [reviewing, setReviewing] = useState(false);
  const [reasonChoice, setReasonChoice] = useState('');
  const [otherReason, setOtherReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const reasonOptions = useDisposalReasonOptions(reviewing);
  const disposalReasons = reasonOptions.data ?? [];

  const rows: DisposalRow[] = [
    ...(expired.data ?? []).map((row): DisposalRow => ({ ...row, source: 'expired', key: `expired:${row.batchCode}`, code: row.batchCode })),
    ...(locked.data ?? []).map((row): DisposalRow => ({ ...row, source: 'locked', key: `locked:${row.id}` })),
  ];
  const directoryByCode = new Map(warehouseDirectory.map(warehouse => [warehouse.code, warehouse]));
  const warehousesByCode = new Map(rows.map(row => [row.warehouseCode, {
    ...directoryByCode.get(row.warehouseCode), id: row.warehouseCode, code: row.warehouseCode,
    name: row.warehouseName || row.warehouseCode,
  }]));
  const term = search.trim().toLowerCase();
  const filtered = rows.filter(row => {
    if ((source && row.source !== source) || (warehouse && row.warehouseCode !== warehouse)
      || (region && warehousesByCode.get(row.warehouseCode)?.regionId !== region)) return false;
    if (source === 'expired' && row.source === 'expired' && overdue && row.daysOverdue <= Number(overdue)) return false;
    if (source === 'locked' && row.source === 'locked' && kind && row.kind !== kind) return false;
    const extra = row.source === 'expired' ? [row.sku, row.productName] : row.batchCodes;
    return [row.code, row.warehouseCode, row.warehouseName, ...extra].some(value => value.toLowerCase().includes(term));
  });

  const selected = rows.filter(row => picked.includes(row.key));
  const batchCodes = selected.flatMap(row => row.source === 'expired' ? [row.batchCode] : []);
  const selectedLocks = selected.filter(row => row.source === 'locked');
  const lockedBatchCodes = new Set(selectedLocks.flatMap(row => row.batchCodes));
  const overlapsSelection = (row: DisposalRow) => row.source === 'expired'
    ? lockedBatchCodes.has(row.batchCode)
    : row.batchCodes.some(code => batchCodes.includes(code));
  const selectionChanged = selected.length !== picked.length;
  const selectionOverlaps = batchCodes.some(code => lockedBatchCodes.has(code));
  const total = selected.reduce((sum, row) => sum + row.qty, 0);
  const visibleExpired = filtered.filter(row => row.source === 'expired' && !overlapsSelection(row));
  const allVisibleExpiredSelected = visibleExpired.every(row => picked.includes(row.key));
  const unselectedVisible = visibleExpired.filter(row => !picked.includes(row.key));
  const busy = create.isPending || confirming;
  const invalidSelection = !selected.length || selectionChanged || selectionOverlaps;
  const reason = reasonChoice === 'other' ? otherReason.trim()
    : disposalReasons.includes(reasonChoice) ? reasonChoice : '';
  const reasonUnavailable = !reasonOptions.data || Boolean(reasonOptions.error);

  const updateSelection = (keys: string[]) => {
    setPicked(keys);
    setOperationId(crypto.randomUUID());
  };

  return (
    <>
      {reviewing ? (
        <PageHeader title="Kiểm tra phiếu hủy" actions={<Button disabled={busy} onClick={() => setReviewing(false)}>Quay lại chọn hàng</Button>} />
      ) : (
        <PageHeader back="/disposal" title="Lập phiếu hủy hàng hết hạn" />
      )}
      {!reviewing && <AdvancedFilterCard>
              <FormField label="Tìm kiếm">
                <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Mã lô, thùng, SKU hoặc kho" />
              </FormField>
              <FormField label="Tình trạng">
                <SearchSelect searchable={false} value={source} onChange={setSource}
                  options={[{ value: '', label: 'Tất cả' }, { value: 'expired', label: 'Hết hạn' }, { value: 'locked', label: 'Đang khóa' }]} />
              </FormField>
              {source === 'expired' && <FormField label="Thời gian quá hạn">
                <SearchSelect searchable={false} value={overdue} onChange={setOverdue}
                  options={[{ value: '', label: 'Tất cả' }, ...[30, 60, 90].map(days => ({ value: String(days), label: `Trên ${days} ngày` }))]} />
              </FormField>}
              {source === 'locked' && <FormField label="Đối tượng">
                <SearchSelect searchable={false} value={kind} onChange={setKind}
                  options={[{ value: '', label: 'Tất cả' }, ...Object.entries(disposalTargetNames).map(([value, label]) => ({ value, label }))]} />
              </FormField>}
              <WarehouseRegionFilters warehouses={[...warehousesByCode.values()]}
                warehouseId={warehouse} regionId={region} onWarehouseChange={setWarehouse} onRegionChange={setRegion} />
              <FormField label="Hình thức xử lý">
                <SearchSelect searchable={false} value={method} disabled={busy} options={['Tiêu hủy tại kho', 'Trả nhà cung cấp']}
                  onChange={value => {
                    if (busy) return;
                    setMethod(value as Disposal['method']);
                    setOperationId(crypto.randomUUID());
                  }} />
              </FormField>
            <Button onClick={() => { setSearch(''); setSource(''); setOverdue(''); setKind(''); setWarehouse(''); setRegion(''); }}><RotateCcw size={16} aria-hidden />Xóa lọc</Button></AdvancedFilterCard>}
      <QueryState query={{ isLoading: expired.isLoading || locked.isLoading, error: expired.error ?? locked.error, data: rows }}>
        {() => (
          <Card title={reviewing ? 'Danh sách hàng đã chọn' : 'Chọn hàng cần hủy'}
            actions={!reviewing && <Button loading={expired.isFetching || locked.isFetching} onClick={() => {
              void expired.refetch();
              void locked.refetch();
            }}>Tải lại</Button>}>
            {selectionChanged && <Callout tone="warn">
              Một số mục đã thay đổi.
              <Button size="sm" disabled={busy} onClick={() => updateSelection(selected.map(row => row.key))}>Cập nhật lựa chọn</Button>
            </Callout>}
            {selectionOverlaps && <Callout tone="warn">Bỏ chọn phần hàng đang khóa đã nằm trong lô hết hạn được chọn.</Callout>}
            {reviewing ? (
              <div className="form-grid cols-2" style={{ marginBottom: 16 }}>
                <FormField label="Lý do hủy" required error={reasonOptions.error ? 'Không tải được danh sách lý do hủy.' : undefined}>
                  <Select value={reasonChoice} disabled={busy || reasonUnavailable}
                    options={[{ value: '', label: reasonOptions.isLoading ? 'Đang tải lý do hủy…' : 'Chọn lý do hủy' }, ...disposalReasons, { value: 'other', label: 'Khác' }]}
                    onChange={event => {
                      if (busy) return;
                      setReasonChoice(event.target.value);
                      setOperationId(crypto.randomUUID());
                    }} />
                </FormField>
                {reasonChoice === 'other' && <FormField label="Nhập lý do hủy" required>
                  <TextArea rows={2} maxLength={500} value={otherReason} disabled={busy}
                    onChange={event => {
                      if (busy) return;
                      setOtherReason(event.target.value);
                      setOperationId(crypto.randomUUID());
                    }} />
                </FormField>}
                <FormField label="Hình thức xử lý"><span>{method}</span></FormField>
              </div>
            ) : null}

            {!reviewing && source === 'expired' && visibleExpired.length > 0 && <div className="row-wrap" style={{ marginBottom: 12 }}>
              <Button size="sm" disabled={busy || picked.length + unselectedVisible.length > maxSelection}
                onClick={() => updateSelection(allVisibleExpiredSelected
                  ? picked.filter(key => !visibleExpired.some(row => row.key === key))
                  : [...picked, ...unselectedVisible.map(row => row.key)])}>
                {allVisibleExpiredSelected ? 'Bỏ chọn các lô đang hiển thị' : 'Chọn các lô đang hiển thị'}
              </Button>
            </div>}

            <SimpleTable<DisposalRow> paginate resetPageKey={reviewing ? 'review' : JSON.stringify([source, warehouse, source === 'locked' ? kind : overdue, term])}
              rows={reviewing ? selected : filtered}
              empty="Không tìm thấy hàng đủ điều kiện hủy theo bộ lọc."
              columns={[
                ...(reviewing ? [] : [{ header: 'Chọn', width: '65px', cell: (row: DisposalRow) => {
                  const checked = picked.includes(row.key);
                  const overlaps = overlapsSelection(row);
                  const reason = !checked && overlaps ? 'Đã chọn lô hoặc hàng đang khóa có phần tồn trùng nhau.' : undefined;
                  return <span title={reason}>
                    <Checkbox ariaLabel={`Chọn ${row.code}`} checked={checked}
                      disabled={busy || (!checked && (picked.length >= maxSelection || overlaps))}
                      onChange={on => {
                        if (busy || (on && (checked || overlaps || picked.length >= maxSelection))) return;
                        updateSelection(on ? [...picked, row.key] : picked.filter(key => key !== row.key));
                      }} />
                  </span>;
                } }]),
                { header: 'Đối tượng', cell: row => {
                  const description = row.source === 'expired'
                    ? [row.sku, row.productName].join(' · ')
                    : [disposalTargetNames[row.kind], ...row.batchCodes.filter(code => code !== row.code)].join(' · ');
                  return <>
                    <strong style={rowLineStyle} title={row.code}>{row.code}</strong>
                    <span className="muted small" style={rowLineStyle} title={description}>{description}</span>
                  </>;
                } },
                { header: 'Tình trạng', width: '140px', cell: row => row.source === 'expired' ? <>
                  <span>Quá hạn {row.daysOverdue} ngày</span>
                  <span className="muted small" style={rowLineStyle}>HSD {formatDate(row.expiry)}</span>
                </> : 'Đang khóa' },
                { header: 'Kho', cell: row => <span style={rowLineStyle} title={`${row.warehouseCode} · ${row.warehouseName}`}>{row.warehouseName}</span> },
                { header: 'Số lượng', width: '110px', align: 'right', cell: row => <>
                  <span style={{ whiteSpace: 'nowrap' }}>{formatCases(row.qty)}</span>
                  {row.source === 'expired' && row.value != null && <span className="muted small" style={rowLineStyle}>{formatMoney(row.value)}</span>}
                </> },
              ]} />

            <div className="row-wrap" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <span>Đã chọn {selected.length}/{maxSelection} đối tượng · {formatCases(total)}</span>
              {reviewing ? (
                <Button variant="danger" disabled={invalidSelection || reasonUnavailable || !reason || busy} onClick={() => setConfirming(true)}>Tạo phiếu hủy</Button>
              ) : (
                <Button variant="primary" disabled={invalidSelection || busy} onClick={() => setReviewing(true)}>Tiếp tục</Button>
              )}
            </div>
            <ConfirmDialog open={confirming} danger title="Xác nhận lập phiếu hủy" confirmLabel="Ghi sổ phiếu hủy"
              message={<>
                <p>{selected.length} đối tượng · {formatCases(total)}. Hệ thống sẽ ghi giảm tồn và lưu phiếu theo từng kho.</p>
                <p><strong>Lý do hủy</strong> · {reason}</p>
              </>}
              onClose={() => { if (!create.isPending) setConfirming(false); }}
              onConfirm={async () => {
                if (!reviewing || !confirming || create.isPending || invalidSelection || reasonUnavailable || !reason) return;
                try {
                  const result = await create.mutateAsync({ batchCodes, method, reason, operationId, lockedTargetIds: selectedLocks.map(row => row.id) });
                  setConfirming(false);
                  if (result.items.length === 1) navigate(`/disposal/${result.items[0].code}`);
                  else if (result.items.length > 1) navigate('/disposal');
                } catch (error) {
                  setConfirming(false);
                  if (error instanceof ApiError && error.status === 409) {
                    void expired.refetch();
                    void locked.refetch();
                  }
                }
              }} />
          </Card>
        )}
      </QueryState>
    </>
  );
}
