import { useState } from 'react';
import type { SortDirection } from '@/shared/pagination/types';
import { Button, DataTable, Modal, type Column, type FilterDef } from '@/shared/ui';

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

function columnValue<T>(column: Column<T>, row: T) {
  return String(column.text?.(row) ?? row[column.key as keyof T] ?? '');
}

interface Props<T extends { id: string }> {
  title: string;
  rows: T[] | undefined;
  columns: Column<T>[];
  selectedIds: string[];
  rowLabel: (row: T) => string;
  searchPlaceholder: string;
  filterColumn?: { key: string; value: (row: T) => string };
  loading?: boolean;
  error?: unknown;
  bulkSelection?: boolean;
  onApply: (ids: string[]) => void;
  onCancel: () => void;
}

/** Mounted afresh for each Add action; Cancel/Escape/backdrop never commit the draft. */
export function PromoSelectionModal<T extends { id: string }>({
  title, rows, columns, selectedIds, rowLabel, searchPlaceholder, filterColumn, loading, error, bulkSelection, onApply, onCancel,
}: Props<T>) {
  const [draft, setDraft] = useState(() => [...new Set(selectedIds)]);
  const defaultField = columns.find(column => column.sortable)?.key;
  const [sort, setSort] = useState<{ field: string; direction: SortDirection }>();
  const sortField = sort?.field ?? defaultField;
  const sortColumn = columns.find(column => column.key === sortField);
  const direction = sort?.direction ?? 'asc';
  const sortedRows = rows && sortColumn ? [...rows].sort((a, b) =>
    collator.compare(columnValue(sortColumn, a), columnValue(sortColumn, b)) * (direction === 'asc' ? 1 : -1)
      || collator.compare(a.id, b.id)) : rows;

  const filters: FilterDef<T>[] = [];
  const column = columns.find(column => column.key === filterColumn?.key);
  if (column && filterColumn) {
    const values = new Map(rows?.map(row => [filterColumn.value(row), columnValue(column, row)]));
    filters.push({ label: column.header, value: filterColumn.value,
      options: [...values].map(([value, label]) => ({ value, label }))
        .sort((a, b) => collator.compare(a.label, b.label)) });
  }

  return <Modal open title={title} width={1100} onClose={onCancel}
    subtitle={`Đã chọn ${draft.length}. Chỉ cập nhật danh sách sau khi nhấn Áp dụng.`}
    footer={<><Button onClick={onCancel}>Hủy</Button>
      <Button variant="primary" disabled={loading || !!error || rows === undefined} onClick={() => onApply(draft)}>Áp dụng</Button></>}>
    <DataTable urlState={false} title="Tìm kiếm và chọn" rows={sortedRows} loading={loading} error={error}
      filterClassName="promo-selection-filter" filters={filters}
      showSortDropdown hideDefaultSortOption
      serverSort={defaultField ? { field: sortField, direction, onChange: (field, next) =>
        setSort(next ? { field, direction: next } : undefined) } : undefined}
      onClear={() => setSort(undefined)}
      beforeTable={bulkSelection && <div className="row-wrap" style={{ marginBottom: 12 }}>
      <Button disabled={loading || !!error || !rows?.length || rows.every(row => draft.includes(row.id))}
        onClick={() => setDraft(ids => [...new Set([...ids, ...(rows ?? []).map(row => row.id)])])}>Chọn tất cả</Button>
      <Button disabled={draft.length === 0} onClick={() => setDraft([])}>Bỏ chọn tất cả</Button>
      <span className="muted small">Chọn tất cả nhà bán lẻ trong danh sách, gồm các trang khác và ngoài kết quả tìm kiếm.</span>
      </div>}
      rowKey={row => row.id} pageSize={5} searchPlaceholder={searchPlaceholder}
      emptyText="Không tìm thấy mục phù hợp."
      columns={[{ key: 'select', header: 'Chọn', width: '80px',
        render: row => <label className="check"><input type="checkbox" aria-label={`Chọn ${rowLabel(row)}`}
          checked={draft.includes(row.id)} onChange={event => setDraft(ids => event.target.checked
            ? ids.includes(row.id) ? ids : [...ids, row.id]
            : ids.filter(id => id !== row.id))} /></label> }, ...columns]} />
  </Modal>;
}
