import { useState } from 'react';
import { useRetailerModelTypes } from '@/shared/hooks/useRetailerModelTypes';
import { statusLabel } from '@/shared/lib/status';
import type { Column, FilterDef } from '@/shared/ui';
import type { SortDirection } from '@/shared/pagination/types';
import type { ProgramRetailerOption } from '../types';

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
export const matchesText = (search: string, ...values: (string | null | undefined)[]) =>
  values.some(value => value && normalize(value).includes(normalize(search)));

export function useProgramTableSort<T extends { id: string }>(
  rows: T[] | undefined, fields: Record<string, (row: T) => string | number>, initialField: string,
  initialDirection: SortDirection = 'asc',
) {
  const [sort, setSort] = useState({ field: initialField, direction: initialDirection });
  const select = fields[sort.field];
  const sortedRows = rows && select ? [...rows].sort((a, b) => {
    const left = select(a), right = select(b);
    const order = typeof left === 'number' && typeof right === 'number'
      ? left - right : collator.compare(String(left), String(right));
    return order * (sort.direction === 'asc' ? 1 : -1) || collator.compare(a.id, b.id);
  }) : rows;
  return {
    rows: sortedRows,
    serverSort: { ...sort, sortableFields: Object.keys(fields), onChange: (field: string, direction?: SortDirection) =>
      setSort(direction && Object.prototype.hasOwnProperty.call(fields, field)
        ? { field, direction } : { field: initialField, direction: initialDirection }) },
    onClear: () => setSort({ field: initialField, direction: initialDirection }),
  };
}

function makeFilter(label: string, rows: ProgramRetailerOption[] | undefined,
  value: (row: ProgramRetailerOption) => string, display: (row: ProgramRetailerOption) => string,
): FilterDef<ProgramRetailerOption> {
  const options = new Map(rows?.map(row => [value(row), display(row)]));
  return { label, value, options: [...options].map(([value, label]) => ({ value, label }))
    .sort((a, b) => collator.compare(a.label, b.label)) };
}

export function useAudienceTable(rows: ProgramRetailerOption[] | undefined, filterStatus = true) {
  const models = useRetailerModelTypes();
  const labels = new Map(models.data?.map(model => [model.code, model.label]));
  const typeLabel = (row: ProgramRetailerOption) => row.retailerType ? labels.get(row.retailerType) ?? row.retailerType : 'Chưa xác định';
  const stateLabel = (row: ProgramRetailerOption) => row.status ? statusLabel('retailer', row.status) : 'Chưa xác định';
  const columns: Column<ProgramRetailerOption>[] = [
    { key: 'code', header: 'Mã cửa hàng', summaryWidth: '120px' },
    { key: 'name', header: 'Tên cửa hàng' },
    { key: 'retailerType', header: 'Loại nhà bán lẻ', text: typeLabel },
    { key: 'status', header: 'Trạng thái', text: stateLabel },
  ];
  const filters = [makeFilter('Loại nhà bán lẻ', rows, row => row.retailerType || '—', typeLabel)];
  if (filterStatus) filters.push(makeFilter('Trạng thái nhà bán lẻ', rows, row => row.status || '—', stateLabel));
  return {
    ...useProgramTableSort(rows, { code: row => row.code, name: row => row.name, retailerType: typeLabel }, 'code'),
    columns, filters, showSortDropdown: true, hideDefaultSortOption: true,
    matchesSearch: (row: ProgramRetailerOption, search: string) =>
      matchesText(search, row.code, row.name, row.address, typeLabel(row)),
  };
}
