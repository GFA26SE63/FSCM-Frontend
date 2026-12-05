import { Button, Checkbox, DataTable, type Column } from '@/shared/ui';
import { useAudienceTable } from './programTables';
import type { ProgramRetailerOption } from '../types';

interface Props {
  value: string[];
  onChange: (ids: string[]) => void;
  options: ProgramRetailerOption[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  validationError?: string;
}

export function ProgramRetailerPicker({ value, onChange, options, loading, error, onRetry, validationError }: Props) {
  const selected = new Set(value);
  const inactiveSelected = (options ?? []).filter(r => r.status !== 'Active' && selected.has(r.id));
  const table = useAudienceTable(options?.filter(r => r.status === 'Active'), false);
  const unknown = value.filter(id => options && !options.some(r => r.id === id));
  const columns: Column<ProgramRetailerOption>[] = [
    { key: 'select', header: 'Chọn', summaryWidth: '64px', render: row => <Checkbox
        ariaLabel={`Chọn ${row.code} · ${row.name}`} checked={selected.has(row.id)}
        onChange={checked => onChange(checked
          ? [...new Set([...value, row.id])] : value.filter(id => id !== row.id))} /> },
    ...table.columns,
  ];
  return (
    <div>
      <p className="bold">Nhà bán lẻ áp dụng * · Đã chọn {value.length}</p>
      <DataTable {...table} urlState={false} columns={columns} rowKey={row => row.id}
        loading={loading} error={error} excelFileName={null}
        searchPlaceholder="Tìm mã hoặc tên nhà bán lẻ…"
        actions={error != null && <Button size="sm" onClick={onRetry}>Tải lại nhà bán lẻ</Button>}
        emptyText="Không có nhà bán lẻ phù hợp." />
      {inactiveSelected.length > 0 && <p className="muted small">
        {inactiveSelected.length} nhà bán lẻ đã chọn không còn hoạt động; liên kết hiện có được giữ nguyên khi lưu.
      </p>}
      {unknown.length > 0 && <div className="callout callout-info">
        <p>Một số nhà bán lẻ đã chọn không còn trong danh sách hiện tại. Lựa chọn được giữ để bạn kiểm tra.</p>
        {unknown.map((id) => <Checkbox key={id} label={id} checked
          onChange={() => onChange(value.filter((item) => item !== id))} />)}
      </div>}
      {validationError && <p className="field-err">{validationError}</p>}
    </div>
  );
}
