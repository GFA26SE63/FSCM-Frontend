import { useEffect, useState } from 'react';
import { Pause, Pencil, Play } from 'lucide-react';
import { useAuth } from '@/shared/auth/AuthContext';
import { useNavigate } from '@/shared/router/compat';
import { can } from '@/shared/auth/permissions';
import { errorMessage } from '@/shared/api/errors';
import { ActionDropdown, Button, Card, Chip, DataTable, Fields, Modal, type Column } from '@/shared/ui';
import { formatInstantDateTime, formatMoney } from '@/shared/lib';
import { usePrograms, useProgramRetailers, useSetProgramActive } from '../hooks';
import { programStatus } from '../programForm';
import type { LoyaltyProgram } from '../types';
import { matchesText, useAudienceTable, useProgramTableSort } from './programTables';
import { ProgramDialog } from './ProgramDialog';

export function LoyaltyProgramsPanel() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { user } = useAuth();
  const navigate = useNavigate();
  const mayManage = can(user, 'loyalty.manage');
  const query = usePrograms();
  const change = useSetProgramActive();
  const [editing, setEditing] = useState<{ program?: LoyaltyProgram } | null>(null);
  const [detail, setDetail] = useState<LoyaltyProgram | null>(null);
  const [confirm, setConfirm] = useState<LoyaltyProgram | null>(null);
  const sort = useProgramTableSort(query.data, {
    code: p => p.code, name: p => p.name, rate: p => p.spendAmountPerPoint, period: p => Date.parse(p.startAt),
  }, 'code', 'desc');
  const columns: Column<LoyaltyProgram>[] = [
    { key: 'code', header: 'Mã', text: (p) => p.code, width: '110px' },
    { key: 'name', header: 'Tên chương trình', text: (p) => p.name },
    { key: 'rate', header: 'Quy đổi', text: (p) => `${formatMoney(p.spendAmountPerPoint)} = 1 điểm` },
    { key: 'retailers', header: 'Nhà bán lẻ áp dụng', text: (p) => `${p.retailerIds.length} nhà bán lẻ` },
    { key: 'period', header: 'Hiệu lực (VN)', text: (p) => `${formatInstantDateTime(p.startAt)} – ${formatInstantDateTime(p.endAt)}` },
    { key: 'status', header: 'Trạng thái', text: (p) => programStatus(p, now),
      render: (p) => <Chip tone={p.isActive && Date.parse(p.endAt) >= now ? 'ok' : 'warn'}>{programStatus(p, now)}</Chip> },
  ];

  return <>
    <DataTable stateKey="programs" title="Chương trình khách hàng thân thiết" {...sort} showSortDropdown hideDefaultSortOption
      matchesSearch={(program, search) => matchesText(search, program.code, program.name)}
      filters={[{ label: 'Trạng thái', value: program => programStatus(program, now),
        options: ['Đang hiệu lực', 'Đã bật · chờ hiệu lực', 'Chưa kích hoạt / tạm dừng', 'Đã hết hạn'] }]}
      loading={query.isLoading} error={query.error} columns={columns}
      summaryColumns={['code', 'name', 'rate', 'period', 'status']}
      rowKey={(p) => p.id} searchPlaceholder="Mã hoặc tên chương trình…"
      emptyText="Chưa có chương trình tích điểm phù hợp."
      actions={<>
        <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại chương trình</Button>
        {mayManage && <Button variant="primary" onClick={() => navigate('/loyalty/new')}>+ Tạo chương trình</Button>}
      </>}
      onRowClick={setDetail}
      rowActionsWidth={mayManage ? '60px' : undefined}
      rowActions={mayManage ? (p) => (
        <ActionDropdown showDisabledItems triggerTitle={`Thao tác chương trình ${p.code}`} items={[
          { key: 'edit', label: 'Sửa', icon: <Pencil size={16} />, onClick: () => setEditing({ program: p }) },
          { key: 'status', label: p.isActive ? 'Tạm dừng' : 'Kích hoạt',
            icon: p.isActive ? <Pause size={16} /> : <Play size={16} />,
            disabled: change.isPending || (!p.isActive && Date.parse(p.endAt) < now),
            onClick: () => { change.reset(); setConfirm(p); } },
        ]} />
      ) : undefined} />
    {detail && <Modal open width={980} title={`${detail.code} · ${detail.name}`} onClose={() => setDetail(null)}>
      <Card><Fields cols={2} items={[
        { label: 'Trạng thái', value: programStatus(detail, now) },
        { label: 'Quy đổi', value: `${formatMoney(detail.spendAmountPerPoint)} = 1 điểm` },
        { label: 'Hiệu lực từ (VN)', value: formatInstantDateTime(detail.startAt) },
        { label: 'Hiệu lực đến (VN)', value: formatInstantDateTime(detail.endAt) },
        { label: 'Hạn điểm', value: 'Không hết hạn' },
        { label: 'Nhà bán lẻ áp dụng', value: `${detail.retailerIds.length} nhà bán lẻ` },
        { label: 'Mô tả', value: detail.description || '—' },
      ]} /></Card>
      <ProgramAudience ids={detail.retailerIds} />
    </Modal>}
    {mayManage && editing && <ProgramDialog program={editing.program} onClose={() => setEditing(null)} />}
    {mayManage && confirm && <Modal open title={confirm.isActive ? 'Tạm dừng chương trình' : 'Kích hoạt chương trình'}
      onClose={() => { if (!change.isPending) setConfirm(null); }}
      footer={<>
        <Button disabled={change.isPending} onClick={() => setConfirm(null)}>Hủy</Button>
        <Button variant="primary" loading={change.isPending} onClick={() => {
          change.mutate({ id: confirm.id, active: !confirm.isActive }, {
            onSuccess: () => { setConfirm(null); setDetail(null); },
          });
        }}>Xác nhận</Button>
      </>}>
      <p>{confirm.code} · {confirm.name}</p>
      <p>{confirm.isActive ? 'Ngừng áp dụng chương trình cho các lần đánh giá tiếp theo.'
        : 'Chương trình chỉ có hiệu lực trong khoảng thời gian đã cấu hình.'}</p>
      {change.error && <div className="callout callout-danger">{errorMessage(change.error)}</div>}
    </Modal>}
  </>;
}

function ProgramAudience({ ids }: { ids: string[] }) {
  const query = useProgramRetailers();
  const retailers = query.data;
  const byId = new Map(retailers?.map(retailer => [retailer.id, retailer]));
  const table = useAudienceTable(retailers && ids.map(id => byId.get(id) ?? {
    id, code: id, name: 'Không tìm thấy thông tin nhà bán lẻ', status: '',
  }));
  return <Card className="loyalty-audience" title="Nhà bán lẻ áp dụng">
    <DataTable {...table} urlState={false} rowKey={row => row.id} loading={query.isLoading}
      error={query.error} searchPlaceholder="Tìm mã, tên hoặc loại nhà bán lẻ…"
      actions={query.error && <Button size="sm" onClick={() => void query.refetch()}>Tải lại nhà bán lẻ</Button>}
      emptyText="Không có nhà bán lẻ phù hợp." />
  </Card>;
}
