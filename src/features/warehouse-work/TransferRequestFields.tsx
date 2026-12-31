import { useState } from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import type { BatchInventoryItem } from '@/features/batches/types';
import { WarehouseRegionFilters, type WarehouseFilterOption } from '@/features/warehouses/components/WarehouseRegionFilters';
import { FormField, Input, SimpleTable } from '@/shared/ui';
import { formatDate } from '@/shared/lib/dates';

export function TransferRequestRoute({ sourceWarehouses, destinationWarehouses, sourceId, destinationId, onSourceChange, onDestinationChange }: {
  sourceWarehouses: readonly WarehouseFilterOption[];
  destinationWarehouses: readonly WarehouseFilterOption[];
  sourceId: string;
  destinationId: string;
  onSourceChange: (id: string) => void;
  onDestinationChange: (id: string) => void;
}) {
  const [sourceRegionId, setSourceRegionId] = useState('');
  const [destinationRegionId, setDestinationRegionId] = useState('');
  return <div className="transfer-request-route">
    <div className="stack">
      <WarehouseRegionFilters warehouses={sourceWarehouses} warehouseId={sourceId} regionId={sourceRegionId}
        warehouseLabel="Kho gửi" regionLabel="Vùng gửi" warehouseAllLabel="Chọn kho gửi"
        onWarehouseChange={onSourceChange} onRegionChange={setSourceRegionId} />
    </div>
    <div className="transfer-request-arrow" aria-hidden="true">
      <div className="transfer-request-arrow-line" />
      <Truck className="transfer-request-truck" size={24} />
      <ArrowRight className="transfer-request-arrow-tip" size={18} />
    </div>
    <div className="stack">
      <WarehouseRegionFilters warehouses={destinationWarehouses} excludeWarehouseId={sourceId}
        warehouseId={destinationId} regionId={destinationRegionId}
        warehouseLabel="Kho nhận" regionLabel="Vùng nhận" warehouseAllLabel="Chọn kho nhận"
        onWarehouseChange={onDestinationChange} onRegionChange={setDestinationRegionId} />
    </div>
  </div>;
}

interface TransferLineSelection { batchId: string; quantity: number }

export function transferQuantityError(value: string, available: number): string | undefined {
  if (!value.trim()) return undefined;
  const quantity = Number(value);
  if (!Number.isInteger(quantity) || quantity <= 0) return 'Nhập số thùng nguyên lớn hơn 0.';
  if (quantity > available) return `Số thùng chuyển không được vượt quá ${available} thùng khả dụng.`;
}

export function TransferRequestBatches({ batches, lines, onChange, emptyText, onValidityChange }: {
  batches: readonly BatchInventoryItem[];
  lines: TransferLineSelection[];
  onChange: (lines: TransferLineSelection[]) => void;
  emptyText: string;
  onValidityChange?: (valid: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const terms = search.trim().toLocaleLowerCase('vi').split(/\s+/).filter(Boolean);
  const rows = batches.filter(batch => {
    if (batch.availableQuantity <= 0 || batch.expiryStatus === 'Expired') return false;
    const text = [batch.sku, batch.productName, batch.batchCode, batch.expirationDate, formatDate(batch.expirationDate)].join(' ').toLocaleLowerCase('vi');
    return terms.every(term => text.includes(term));
  });
  const setQuantity = (batchId: string, quantity: number) => {
    const remaining = lines.filter(line => line.batchId !== batchId);
    onChange(quantity > 0 ? [...remaining, { batchId, quantity }] : remaining);
  };
  return <div className="stack">
    <div className="transfer-request-search">
      <FormField label="Tìm SKU, lô hàng hoặc hạn sử dụng">
        <Input type="search" value={search} onChange={event => setSearch(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
          placeholder="Mã SKU, mã lô hoặc HSD (dd/MM/yyyy)" />
      </FormField>
    </div>
    <SimpleTable paginate resetPageKey={search} rows={rows} empty={terms.length ? 'Không có lô hàng khớp với tìm kiếm.' : emptyText} columns={[
      { header: 'SKU / lô hàng / HSD', cell: batch => `${batch.sku} · ${batch.batchCode} · ${formatDate(batch.expirationDate)}` },
      { header: 'Khả dụng', cell: batch => batch.availableQuantity },
      { header: 'Thùng chuyển', cell: batch => {
        const value = drafts[batch.batchId] ?? String(lines.find(line => line.batchId === batch.batchId)?.quantity ?? '');
        const error = transferQuantityError(value, batch.availableQuantity);
        return <FormField label="" error={error}><Input aria-label={`Số thùng ${batch.batchCode}`} inputMode="numeric" invalid={!!error}
          placeholder="0" value={value} onChange={event => {
            const raw = event.target.value;
            const next = { ...drafts, [batch.batchId]: raw };
            setDrafts(next);
            const valid = Object.entries(next).every(([id, amount]) => !transferQuantityError(amount, batches.find(item => item.batchId === id)?.availableQuantity ?? 0));
            onValidityChange?.(valid);
            setQuantity(batch.batchId, transferQuantityError(raw, batch.availableQuantity) ? 0 : Number(raw));
          }} /></FormField>;
      } },
    ]} />
  </div>;
}
