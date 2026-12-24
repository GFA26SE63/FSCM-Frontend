import { hasOperation } from '@/shared/auth/permissions';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button, Card, Checkbox, DataTable, type Column } from '@/shared/ui';
import { useAudienceTable } from './programTables';
import { errorMessage } from '@/shared/api/errors';
import { loyaltyApi } from '../api';
import type { ProgramRetailerOption } from '../types';

export function ProgramRetailerTable({ value, onChange, error, disabled, onBusyChange }: {
  value: ProgramRetailerOption[]; onChange: (rows: ProgramRetailerOption[]) => void; error?: string; disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { user } = useAuth();
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function selectAll() {
    if (disabled || busy.current || !hasOperation(user, 'api:Loyalty.List')) return;
    busy.current = true; setSelecting(true); setSelectionError(''); onBusyChange?.(true);
    try {
      const rows = await loyaltyApi.activeProgramRetailers();
      if (mounted.current) onChange([...new Map([...value, ...rows].map(row => [row.id, row])).values()]);
    } catch (cause) {
      if (mounted.current) setSelectionError(errorMessage(cause));
    } finally {
      busy.current = false;
      if (mounted.current) { setSelecting(false); onBusyChange?.(false); }
    }
  }
  const query = useQuery({ queryKey: ['loyalty', 'program-retailers', user?.id],
    queryFn: loyaltyApi.programRetailers, enabled: hasOperation(user, 'api:Loyalty.List') && !selectedOnly });
  const table = useAudienceTable(selectedOnly ? value : query.data);
  const selectionColumns: Column<ProgramRetailerOption>[] = [{
    key: 'select', header: 'Chọn', summaryWidth: '65px', render: row => <input type="checkbox"
      aria-label={`Chọn ${row.code} · ${row.name}`} checked={value.some(item => item.id === row.id)}
      disabled={disabled || selecting || row.status !== 'Active' || (!selectedOnly && (query.isFetching || !!query.error))}
      onChange={event => {
        if (disabled || busy.current || row.status !== 'Active' || (!selectedOnly && (query.isFetching || query.error))) return;
        onChange(event.target.checked
          ? [...value.filter(item => item.id !== row.id), row]
          : value.filter(item => item.id !== row.id));
      }} />,
  }, ...table.columns,
    { key: 'contactName', header: 'Người liên hệ', text: row => row.contactName || '—' },
    { key: 'phone', header: 'Số điện thoại', text: row => row.phone || '—' },
    { key: 'email', header: 'Email', text: row => row.email || '—' },
    { key: 'address', header: 'Địa chỉ', text: row => row.address || '—' },
  ];
  const selectionControls = <>
    <div className="row-wrap" style={{ gap: 16, marginBottom: 12 }}>
      <strong>Đã chọn {value.length} nhà bán lẻ</strong>
      <Button size="sm" loading={selecting} disabled={disabled || selecting} onClick={() => void selectAll()}>Chọn tất cả</Button>
      <Button size="sm" disabled={disabled || selecting || value.length === 0}
        onClick={() => { if (!busy.current) { setSelectionError(''); onChange([]); } }}>Bỏ chọn tất cả</Button>
      <Checkbox label="Chỉ hiện đã chọn" checked={selectedOnly} onChange={setSelectedOnly} />
    </div>
    <p className="muted small">Chọn tất cả nhà bán lẻ đang hoạt động, gồm mọi trang và ngoài kết quả tìm kiếm.</p>
    {selectionError && <p className="field-err" role="alert">{selectionError}</p>}
    {error && <p className="field-err" role="alert">{error}</p>}
  </>;
  return <Card title="Nhà bán lẻ áp dụng">
    <p>Chọn ít nhất một nhà bán lẻ đang hoạt động. Lựa chọn được lưu cùng chương trình khi nhấn Tạo chương trình.</p>
    <DataTable key={selectedOnly ? 'selected' : 'all'} {...table} urlState={false}
      title={selectedOnly ? 'Nhà bán lẻ đã chọn' : 'Danh sách nhà bán lẻ'}
      loading={!selectedOnly && query.isFetching} error={selectedOnly ? undefined : query.error}
      beforeTable={selectionControls} columns={selectionColumns} rowKey={r => r.id}
      searchPlaceholder="Tìm mã, tên hoặc địa chỉ cửa hàng…"
      emptyText={selectedOnly ? 'Không tìm thấy nhà bán lẻ đã chọn phù hợp.' : 'Không tìm thấy nhà bán lẻ phù hợp.'}
      reloadAction={!selectedOnly && <Button size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>} />
  </Card>;
}
