import { SearchSelect } from '@/shared/ui';

export interface WarehouseFilterOption {
  id: string;
  name: string;
  code?: string;
  regionId?: string | null;
  regionName?: string | null;
}

export function getRegionOptions(warehouses: readonly WarehouseFilterOption[]) {
  const regions = new Map<string, string>();
  for (const warehouse of warehouses) {
    if (warehouse.regionId && warehouse.regionName) regions.set(warehouse.regionId, warehouse.regionName);
  }
  return Array.from(regions, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
}

export function getWarehouseIdsInRegion(warehouses: readonly WarehouseFilterOption[], regionId: string) {
  return regionId ? warehouses.filter(warehouse => warehouse.regionId === regionId).map(warehouse => warehouse.id) : undefined;
}

export function WarehouseRegionFilters({ warehouses, warehouseId, regionId, onWarehouseChange, onRegionChange, warehouseLabel = 'Kho', regionLabel = 'Vùng', warehouseAllLabel = 'Tất cả kho', disabled, excludeWarehouseId }: {
  warehouses: readonly WarehouseFilterOption[];
  warehouseId: string;
  regionId: string;
  onWarehouseChange: (id: string) => void;
  onRegionChange: (id: string) => void;
  warehouseLabel?: string;
  regionLabel?: string;
  warehouseAllLabel?: string;
  disabled?: boolean;
  excludeWarehouseId?: string;
}) {
  const warehouseOptions = warehouses.filter(warehouse => warehouse.id !== excludeWarehouseId && (!regionId || warehouse.regionId === regionId))
    .map(warehouse => ({ value: warehouse.id, label: warehouse.code ? `${warehouse.name} · ${warehouse.code}` : warehouse.name }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  return <>
    <label className="lbl">{regionLabel}
      <SearchSelect ariaLabel={regionLabel} placeholder="Gõ để tìm vùng…" value={regionId} retainSelection disabled={disabled}
        onChange={id => {
          onRegionChange(id);
          if (id && warehouseId && !warehouses.some(warehouse => warehouse.id === warehouseId && warehouse.regionId === id)) onWarehouseChange('');
        }}
        options={[{ value: '', label: 'Tất cả vùng' }, ...getRegionOptions(warehouses)]} />
    </label>
    <label className="lbl">{warehouseLabel}
      <SearchSelect ariaLabel={warehouseLabel} placeholder="Gõ để tìm kho…" value={warehouseId} retainSelection disabled={disabled}
        onChange={onWarehouseChange} options={[{ value: '', label: warehouseAllLabel }, ...warehouseOptions]} />
    </label>
  </>;
}
