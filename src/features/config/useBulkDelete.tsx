import { useState } from 'react';
import { Button, ConfirmDialog, type SimpleColumn } from '@/shared/ui';

export function useBulkDelete<Row>(
  rows: Row[],
  removeRows: (indexes: ReadonlySet<number>) => void,
  { pending = false, canDelete = () => true, minRows = 0, inHeader = false, visible }: {
    pending?: boolean;
    canDelete?: (row: Row) => boolean;
    minRows?: number;
    inHeader?: boolean;
    visible?: ReadonlySet<number>;
  } = {},
) {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [confirmIndexes, setConfirmIndexes] = useState<number[]>([]);
  const eligible = rows.flatMap((row, index) => canDelete(row) && (!visible || visible.has(index)) ? [index] : []);
  const checked = eligible.filter(index => selected.has(index));
  const allChecked = eligible.length > 0 && eligible.length === checked.length;
  const clear = () => setSelected(new Set());
  function remove(indexes: number[]) {
    if (pending || rows.length - indexes.length < minRows || indexes.some(index => !eligible.includes(index))) return;
    setConfirmIndexes(indexes);
  }
  const selectAll = <input type="checkbox" aria-label="Chọn tất cả" checked={allChecked}
    disabled={pending || !eligible.length}
    onChange={() => setSelected(new Set(allChecked ? [] : eligible))} />;
  const deleteSelected = checked.length > 0 && <Button size="sm" variant="danger"
    disabled={pending || rows.length - checked.length < minRows} onClick={() => remove(checked)}
    aria-label={`Xóa đã chọn (${checked.length})`}>Xóa ({checked.length})</Button>;
  const column: SimpleColumn<Row> = {
    header: 'Chọn',
    ...(inHeader && { width: '48px', headerContent: selectAll }),
    cell: (row, index) => <input type="checkbox" aria-label={`Chọn dòng ${index + 1}`}
      disabled={pending || !canDelete(row)} checked={canDelete(row) && selected.has(index)}
      onChange={event => {
        const next = new Set(selected);
        if (event.target.checked) next.add(index);
        else next.delete(index);
        setSelected(next);
      }} />,
  };
  const actions = <>
    {!inHeader && eligible.length > 0 && <div className="config-select-column">{selectAll}{deleteSelected}<span>Chọn tất cả</span></div>}
    <ConfirmDialog open={confirmIndexes.length > 0} title="Xác nhận xóa" danger confirmLabel="Xóa"
      message={`Bạn có muốn xóa ${confirmIndexes.length} dòng khỏi danh sách đang chỉnh sửa?`}
      onClose={() => setConfirmIndexes([])}
      onConfirm={() => {
        if (!pending && rows.length - confirmIndexes.length >= minRows && confirmIndexes.every(index => eligible.includes(index))) {
          removeRows(new Set(confirmIndexes));
          clear();
        }
        setConfirmIndexes([]);
      }} />
  </>;
  const footerDelete = inHeader && deleteSelected && <div className="config-selection-delete">{deleteSelected}</div>;
  return { column, actions, clear, remove, footerDelete };
}
