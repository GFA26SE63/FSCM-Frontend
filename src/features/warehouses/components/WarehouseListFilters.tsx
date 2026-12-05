import { AdvancedFilterCard, Button, Input, SearchSelect } from '@/shared/ui';
import { DATE_SORT_OPTIONS, type DateSortOrder } from '@/shared/lib/dateSort';
import { PAGINATION_RESETS } from '@/shared/pagination';
import { paramName, useQueryParams } from '@/shared/router/listState';
import { WarehouseRegionFilters, type WarehouseFilterOption } from './WarehouseRegionFilters';

const filterKeys = ['search', 'status', 'warehouse', 'region', 'date'] as const;
type FilterKey = typeof filterKeys[number];
type StatusOption = { value: string; label: string };

export function useWarehouseListFilters(
  stateKey: string, warehouses: readonly WarehouseFilterOption[], statusOptions: readonly StatusOption[] = [],
) {
  const { params, setParams } = useQueryParams();
  const read = (key: FilterKey) => params.get(paramName(stateKey, key)) ?? '';
  const resets = Object.fromEntries(PAGINATION_RESETS.map(key => [paramName(stateKey, key), null]));
  const update = (key: FilterKey, value: string) => setParams({ ...resets, [paramName(stateKey, key)]: value });
  const search = read('search');
  const rawStatus = read('status');
  const status = statusOptions.some(option => option.value === rawStatus) ? rawStatus : '';
  const warehouse = read('warehouse');
  const region = read('region');
  const date: DateSortOrder = read('date') === 'oldest' ? 'oldest' : 'newest';
  const warehousesById = new Map(warehouses.map(row => [row.id, row]));
  const matchesWarehouse = (id: string) => (!warehouse || id === warehouse) &&
    (!region || warehousesById.get(id)?.regionId === region);
  return {
    search, status, warehouse, region, date, update, matchesWarehouse, warehousesById,
    resetPageKey: JSON.stringify([search, status, warehouse, region, date]),
    clear: () => setParams({ ...resets, ...Object.fromEntries(filterKeys.map(key => [paramName(stateKey, key), null])) }),
  };
}

export function WarehouseListFilters({ filters, warehouses, statusOptions = [], searchPlaceholder, warehouseLabel }: {
  filters: ReturnType<typeof useWarehouseListFilters>;
  warehouses: readonly WarehouseFilterOption[];
  statusOptions?: readonly StatusOption[];
  searchPlaceholder: string;
  warehouseLabel: string;
}) {
  return <AdvancedFilterCard className="warehouse-list-filter-card">
    <label className="lbl">Tìm kiếm
      <Input value={filters.search} onChange={event => filters.update('search', event.target.value)}
        maxLength={200} placeholder={searchPlaceholder} />
    </label>
    {statusOptions.length > 0 && <label className="lbl">Trạng thái
      <SearchSelect searchable={false} ariaLabel="Trạng thái" value={filters.status}
        onChange={value => filters.update('status', value)}
        options={[{ value: '', label: 'Tất cả trạng thái' }, ...statusOptions]} />
    </label>}
    <WarehouseRegionFilters warehouses={warehouses} warehouseLabel={warehouseLabel}
      warehouseId={filters.warehouse} regionId={filters.region}
      onWarehouseChange={value => filters.update('warehouse', value)} onRegionChange={value => filters.update('region', value)} />
    <label className="lbl">Sắp xếp
      <SearchSelect searchable={false} ariaLabel="Sắp xếp" value={filters.date} options={DATE_SORT_OPTIONS}
        onChange={value => filters.update('date', value === 'oldest' ? 'oldest' : '')} />
    </label>
    {(filters.search || filters.status || filters.warehouse || filters.region || filters.date === 'oldest') &&
      <Button onClick={filters.clear}>Xóa bộ lọc</Button>}
  </AdvancedFilterCard>;
}
