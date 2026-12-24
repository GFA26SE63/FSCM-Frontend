import type { GroupMember } from '../types';
import { useState } from 'react';
import { useNavigate, useParams } from '@/shared/router/compat';
import { useEnumParam, useReturnToList } from '@/shared/router/listState';
import { useAuth } from '@/shared/auth/AuthContext';
import { useOpenUserProfile } from '@/features/users/useOpenUserProfile';
import { can, hasOperation } from '@/shared/auth/permissions';
import {
  Button,
  Card,
  ConfirmDialog,
  Fields,
  Modal,
  PageHeader,
  QueryState,
  DataTable,
  SearchSelect,
  StatusChip,
  useToast,
} from '@/shared/ui';
import { formatMoney, statusLabel } from '@/shared/lib';
import { RetailerSalesHandover, RetailerSalesOwnerName } from '@/features/retailers/components/RetailerSalesHandover';
import {
  useAreas,
  useDeleteGroup,
  useGroup,
  useGroupRetailers,
  useUpdateGroupStatus,
} from '../hooks';
import { GroupDialog, TransferStaffDialog } from '../components/RegionDialogs';

export function GroupDetailPage() {
  const { code = '' } = useParams();
  const [memberSort, setMemberSort] = useEnumParam('group-members.sort', ['nameAsc', 'nameDesc', 'revenueDesc', 'revenueAsc'] as const, 'nameAsc', { resets: ['group-members.page'] });
  const [retailerSort, setRetailerSort] = useEnumParam('group-retailers.sort', ['codeAsc', 'codeDesc', 'nameAsc', 'nameDesc'] as const, 'codeAsc', { resets: ['group-retailers.page'] });
  const navigate = useNavigate();
  const returnToList = useReturnToList();
  const toast = useToast();
  const { user } = useAuth();
  const openUserProfile = useOpenUserProfile();

  const query = useGroup(code);
  const areasQuery = useAreas();
  const retailersQuery = useGroupRetailers(code);

  const updateGroupStatusMutation = useUpdateGroupStatus();
  const deleteGroupMutation = useDeleteGroup();

  const [edit, setEdit] = useState(false);
  const [transferTarget, setTransferTarget] = useState<string | null>(null);
  const [handover, setHandover] = useState<{ id: string; name: string } | null>(null);

  // Dialog states
  const [deactivateConfirm, setDeactivateConfirm] = useState(false);
  const [reactivateConfirm, setReactivateConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [warningModal, setWarningModal] = useState<{
    open: boolean;
    title: string;
    message: string;
  }>({ open: false, title: '', message: '' });

  const manageGroups = can(user, 'salesGroups.manage');
  const assignTerritory = can(user, 'territory.assign');
  const mayOpenRetailers = hasOperation(user, 'api:Retailers.List');
  const mayAssignRetailerSales = hasOperation(user, 'api:TerritoryAssignments.GetRetailerSalesOwner');

  const handleOpenReactivate = () => {
    const g = query.data;
    if (!g) return;

    const parentArea = areasQuery.data?.find(
      (a) =>
        (g.regionId && a.id && a.id.toLowerCase() === g.regionId.toLowerCase()) ||
        (a.code && g.areaCode && a.code.toUpperCase() === g.areaCode.toUpperCase()),
    );

    if (parentArea && parentArea.isActive === false) {
      setWarningModal({
        open: true,
        title: 'Không thể kích hoạt lại nhóm bán hàng',
        message: 'Vùng trực thuộc hiện đang ngừng hoạt động. Vui lòng kích hoạt lại vùng trước khi kích hoạt lại nhóm bán hàng này.',
      });
      return;
    }

    setReactivateConfirm(true);
  };

  const handleConfirmReactivate = async () => {
    const g = query.data;
    if (!g) return;
    try {
      await updateGroupStatusMutation.mutateAsync({
        idOrCode: g.id || g.code,
        isActive: true,
      });
      toast.show('Đã kích hoạt lại nhóm bán hàng.');
      setReactivateConfirm(false);
    } catch {
      toast.show('Không thể hoàn tất thao tác. Vui lòng thử lại.');
      setReactivateConfirm(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    const g = query.data;
    if (!g) return;
    try {
      await updateGroupStatusMutation.mutateAsync({
        idOrCode: g.id || g.code,
        isActive: false,
      });
      toast.show('Đã ngừng hoạt động nhóm bán hàng.');
      setDeactivateConfirm(false);
    } catch {
      toast.show('Không thể hoàn tất thao tác. Vui lòng thử lại.');
      setDeactivateConfirm(false);
    }
  };

  const handleConfirmDelete = async () => {
    const g = query.data;
    if (!g) return;
    try {
      if (g.members && g.members.length > 0) {
        toast.show('Không thể xóa nhóm bán hàng vì vẫn còn nhân viên đang được phân công.');
        setDeleteConfirm(false);
        return;
      }
      await deleteGroupMutation.mutateAsync(g.id || g.code);
      toast.show('Đã xóa nhóm bán hàng.');
      setDeleteConfirm(false);
      returnToList('/regions');
    } catch {
      toast.show('Không thể xóa nhóm bán hàng vì vẫn còn nhân viên đang được phân công.');
      setDeleteConfirm(false);
    }
  };

  return (
    <QueryState query={query}>
      {(g) => {
        const members: GroupMember[] = g.memberRows?.length ? g.memberRows : g.members.map(name => ({ name, groupCode: g.code }));
        const memberKey = (member: GroupMember) => member.userId ?? member.name;
        const memberRows = [...members].sort((a, b) => {
          if (memberSort === 'revenueAsc') return (a.revenueAfterPromo ?? 0) - (b.revenueAfterPromo ?? 0);
          if (memberSort === 'revenueDesc') return (b.revenueAfterPromo ?? 0) - (a.revenueAfterPromo ?? 0);
          return (memberSort === 'nameDesc' ? -1 : 1) * a.name.localeCompare(b.name, 'vi');
        });
        const retailerRows = [...(retailersQuery.data ?? [])].sort((a, b) => {
          const field = retailerSort.startsWith('name') ? 'name' : 'code';
          return (retailerSort.endsWith('Desc') ? -1 : 1) * a[field].localeCompare(b[field], 'vi', { numeric: true });
        });
        return <>

          <PageHeader
            back="/regions"
            title={`Nhóm ${g.code}`}
            subtitle={`Khu vực ${g.areaName} · Giám sát bởi ${g.managerName}`}
            actions={
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <StatusChip
                  value={g.isActive !== false ? 'Hoạt động' : 'Tạm ngừng'}
                />
                {assignTerritory && (
                  <Button onClick={() => setTransferTarget('')}>
                    Chuyển nhân sự
                  </Button>
                )}
                {manageGroups && (
                  <Button onClick={() => setEdit(true)}>
                    Sửa nhóm
                  </Button>
                )}
                {manageGroups && (
                  g.isActive !== false ? (
                    <Button
                      variant="deactivate"
                      onClick={() => setDeactivateConfirm(true)}
                    >
                      Ngừng hoạt động
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      onClick={handleOpenReactivate}
                    >
                      Kích hoạt lại nhóm bán hàng
                    </Button>
                  )
                )}
                {manageGroups && (
                  <Button
                    variant="danger"
                    onClick={() => setDeleteConfirm(true)}
                  >
                    Xóa nhóm
                  </Button>
                )}
              </div>
            }
          />

          <Card>
            <Fields
              cols={3}
              items={[
                { label: 'Mã nhóm', value: g.code },
                { label: 'Khu vực', value: `${g.areaName} (${g.areaCode})` },
                { label: 'Quản lý bán hàng', value: g.managerName },
                {
                  label: 'Trạng thái',
                  value: (
                    <StatusChip
                      value={g.isActive !== false ? 'Hoạt động' : 'Tạm ngừng'}
                    />
                  ),
                },
                { label: 'Số nhân viên phụ trách', value: `${g.members.length} nhân viên` },
                { label: 'Số nhà bán lẻ phụ trách', value: `${g.retailerCount} nhà bán lẻ` },
              ]}
            />
          </Card>

          <DataTable stateKey="group-members" excelFileName={null} title={'Thành viên & Doanh số tháng (' + members.length + ' nhân viên)'}
        reloadAction={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>}
            rows={memberRows} rowKey={memberKey} searchPlaceholder="Tên hoặc email thành viên…"
            onRowClick={memberRows.some(member => member.userId) ? openUserProfile : undefined}
            filters={[{ label: 'Thành viên', searchable: true, value: memberKey,
              options: memberRows.map(member => ({ value: memberKey(member), label: member.name })) }]}
            sortSlot={<label className="lbl">Sắp xếp
              <SearchSelect searchable={false} value={memberSort} onChange={value => setMemberSort(value as typeof memberSort)}
                options={[{ value: 'nameAsc', label: 'Tên A–Z' }, { value: 'nameDesc', label: 'Tên Z–A' },
                  { value: 'revenueDesc', label: 'Doanh thu cao nhất' }, { value: 'revenueAsc', label: 'Doanh thu thấp nhất' }]} />
            </label>}
            onClear={() => setMemberSort('nameAsc')}
            emptyText="Chưa có nhân viên phù hợp."
            columns={[
              { key: 'name', header: 'Nhân viên', text: member => [member.name, member.email].filter(Boolean).join(' '),
                render: member => <strong>{member.name}</strong> },
              { key: 'group', header: 'Nhóm phụ trách', text: () => g.code },
              { key: 'net', header: 'Doanh thu sau KM', align: 'right', text: member => formatMoney(member.revenueAfterPromo ?? 0) },
              { key: 'gross', header: 'Doanh thu trước KM', align: 'right', text: member => formatMoney(member.revenueBeforePromo ?? 0) },
            ]}
            rowActions={assignTerritory ? member => <Button size="sm" onClick={() => setTransferTarget(member.name)}>Chuyển nhóm</Button> : undefined}
          />

          <DataTable stateKey="group-retailers" excelFileName={null} title={'Danh sách nhà bán lẻ do nhóm ' + g.code + ' phụ trách (' + (retailersQuery.data?.length ?? g.retailerCount) + ' nhà bán lẻ)'}
        reloadAction={<Button loading={retailersQuery.isFetching} onClick={() => void retailersQuery.refetch()}>Tải lại</Button>}
            rows={retailerRows} rowKey={retailer => retailer.id ?? retailer.code}
            loading={retailersQuery.isLoading} error={retailersQuery.error}
            searchPlaceholder="Mã, tên, địa chỉ hoặc liên hệ…"
            onRowClick={mayOpenRetailers ? retailer => navigate('/retailers/' + retailer.code) : undefined}
            filters={[{ label: 'Trạng thái', value: retailer => retailer.status,
              options: [...new Set(retailerRows.map(retailer => retailer.status))].map(value => ({ value, label: statusLabel('retailer', value) })) }]}
            sortSlot={<label className="lbl">Sắp xếp
              <SearchSelect searchable={false} value={retailerSort} onChange={value => setRetailerSort(value as typeof retailerSort)}
                options={[{ value: 'codeAsc', label: 'Mã tăng dần' }, { value: 'codeDesc', label: 'Mã giảm dần' },
                  { value: 'nameAsc', label: 'Tên A–Z' }, { value: 'nameDesc', label: 'Tên Z–A' }]} />
            </label>}
            onClear={() => setRetailerSort('codeAsc')}
            emptyText="Chưa có nhà bán lẻ phù hợp."
            columns={[
              { key: 'code', header: 'Mã nhà bán lẻ', text: retailer => retailer.code, render: retailer => mayOpenRetailers
                ? <a href={'/retailers/' + retailer.code} onClick={event => { event.preventDefault(); event.stopPropagation(); navigate('/retailers/' + retailer.code); }}>{retailer.code}</a>
                : <strong>{retailer.code}</strong> },
              { key: 'name', header: 'Tên nhà bán lẻ', text: retailer => retailer.name },
              { key: 'address', header: 'Địa chỉ', text: retailer => retailer.address },
              { key: 'contact', header: 'Liên hệ', text: retailer => [retailer.contact, retailer.phone].filter(Boolean).join(' · ') },
              { key: 'salesOwner', header: 'Sales phụ trách', render: retailer => retailer.id ? <RetailerSalesOwnerName retailerId={retailer.id} /> : 'Không thể tải' },
              { key: 'status', header: 'Trạng thái', align: 'center', render: retailer => <StatusChip domain="retailer" value={retailer.status} /> },
            ]}
            rowActions={mayAssignRetailerSales ? retailer => {
              const id = retailer.id;
              if (!id) return null;
              return (
                <Button size="sm" onClick={event => {
                  event.stopPropagation();
                  setHandover({ id, name: retailer.name });
                }}>Phân công Sales</Button>
              );
            } : undefined}
          />

          {handover && (
            <Modal open title={handover.name} width={500} onClose={() => setHandover(null)}>
              <RetailerSalesHandover key={handover.id} retailerId={handover.id} />
            </Modal>
          )}

          {manageGroups && (
            <GroupDialog open={edit} group={g} onClose={() => setEdit(false)} />
          )}

          {assignTerritory && (
            <TransferStaffDialog
              open={transferTarget !== null}
              initialStaffName={transferTarget || undefined}
              onClose={() => setTransferTarget(null)}
            />
          )}

          {/* Warning Modal for Blocked Group Reactivation */}
          <Modal
            open={warningModal.open}
            title={warningModal.title}
            width={480}
            onClose={() => setWarningModal((prev) => ({ ...prev, open: false }))}
            footer={
              <Button
                variant="primary"
                onClick={() => setWarningModal((prev) => ({ ...prev, open: false }))}
              >
                Đã hiểu
              </Button>
            }
          >
            <div style={{ lineHeight: 1.6, fontSize: 13.5 }}>{warningModal.message}</div>
          </Modal>

          {/* Confirm Sales Group Deactivation */}
          <ConfirmDialog
            open={deactivateConfirm}
            title="Ngừng hoạt động nhóm bán hàng"
            message="Bạn có chắc chắn muốn ngừng hoạt động nhóm bán hàng này không? Các nhân viên đang thuộc nhóm vẫn được giữ nguyên, nhưng nhóm sẽ không nhận thêm phân công mới."
            confirmLabel="Ngừng hoạt động"
            confirmVariant="deactivate"
            onClose={() => setDeactivateConfirm(false)}
            onConfirm={handleConfirmDeactivate}
          />

          {/* Confirm Sales Group Reactivation */}
          <ConfirmDialog
            open={reactivateConfirm}
            title="Kích hoạt lại nhóm bán hàng"
            message="Bạn có chắc chắn muốn kích hoạt lại nhóm bán hàng này không? Nhóm sẽ sẵn sàng để sử dụng lại và tiếp nhận các phân công mới."
            confirmLabel="Kích hoạt lại nhóm bán hàng"
            confirmVariant="primary"
            onClose={() => setReactivateConfirm(false)}
            onConfirm={handleConfirmReactivate}
          />

          {/* Confirm Sales Group Deletion */}
          <ConfirmDialog
            open={deleteConfirm}
            title="Xóa nhóm bán hàng"
            message="Bạn có chắc chắn muốn xóa nhóm bán hàng này không? Hãy kiểm tra các nhân viên đang thuộc nhóm trước khi tiếp tục."
            confirmLabel="Xóa nhóm"
            danger
            onClose={() => setDeleteConfirm(false)}
            onConfirm={handleConfirmDelete}
          />
        </>
      }}
    </QueryState>
  );
}
