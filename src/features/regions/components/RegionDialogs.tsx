import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage, toApiError } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { assertPermission, can } from '@/shared/auth/permissions';
import {
  Button,
  Callout,
  Checkbox,
  DataTable,
  FormField,
  Input,
  Modal,
  Select,
  useToast,
} from '@/shared/ui';
import {
  useAreas,
  useCreateArea,
  useCreateGroup,
  useGroups,
  useManagers,
  useStaff,
  useTransferStaff,
  useUpdateArea,
  useUpdateGroup,
} from '../hooks';
import type { Area, AreaInput, GroupInput, SalesGroup } from '../types';
import { staffTransferDestinations, transferStaffBatch } from '../staffTransfer';

/* -------------------------------------------------------------------------- */
/*                               Area Dialog                                  */
/* -------------------------------------------------------------------------- */

export function AreaDialog({
  open,
  area,
  readOnly = false,
  onClose,
}: {
  open: boolean;
  area?: Area | null;
  readOnly?: boolean;
  onClose: () => void;
}) {
  const edit = Boolean(area);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [managerId, setManagerId] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  const { data: areas = [] } = useAreas();
  const { data: managers = [] } = useManagers();
  const create = useCreateArea();
  const update = useUpdateArea();
  const toast = useToast();

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (area) {
        setCode(area.code);
        setName(area.name);
        setDescription(area.description || '');
        setManagerId(area.managerId ?? '');
      } else {
        setCode('');
        setName('');
        setDescription('');
        setManagerId('');
      }
      setErrors({});
      setGeneralError(null);
    } else if (!open) {
      wasOpenRef.current = false;
    }
  }, [open, area]);

  const validate = () => {
    const err: Record<string, string[]> = {};
    const c = code.trim().toUpperCase();
    const n = name.trim();
    if (!edit) {
      if (!c) err.code = ['Bắt buộc nhập mã vùng.'];
      else if (areas.some((a) => a.code.toUpperCase() === c)) {
        err.code = ['Mã vùng đã tồn tại.'];
      }
    }
    if (!n) err.name = ['Bắt buộc nhập tên vùng.'];
    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const busy = create.isPending || update.isPending;

  const submit = async () => {
    if (busy) return;
    if (!validate()) return;
    setGeneralError(null);
    try {
      if (edit && area) {
        await update.mutateAsync({
          idOrCode: area.code,
          data: {
            name: name.trim(),
            description: description.trim() || undefined,
            managerId: managerId || null,
          },
        });
        toast.show(`Đã cập nhật vùng ${name.trim()} (${area.code}).`);
      } else {
        const payload: AreaInput = {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          description: description.trim() || undefined,
          managerId: managerId || null,
        };
        await create.mutateAsync(payload);
        toast.show(`Đã tạo vùng ${payload.name} (${payload.code}).`);
      }
      onClose();
    } catch (e) {
      const err = toApiError(e);
      if (Object.keys(err.fieldErrors).length > 0) {
        setErrors(err.fieldErrors);
      } else {
        setGeneralError(err.detail ?? err.title);
      }
    }
  };

  const managerOptions = useMemo(() => {
    const list = managers.map((m) => ({ value: m.id, label: m.name }));
    if (area?.managerId && !list.some((m) => m.value === area.managerId)) {
      list.unshift({ value: area.managerId, label: area.managerName || area.managerId });
    }
    return list;
  }, [managers, area]);

  return (
    <Modal
      open={open}
      title={readOnly ? `Chi tiết vùng ${area?.code}` : edit ? `Sửa vùng ${area?.code}` : 'Thêm vùng'}
      subtitle={readOnly ? 'Thông tin chi tiết vùng hoạt động' : undefined}
      width={580}
      onClose={onClose}
      footer={
        readOnly ? (
          <Button variant="primary" onClick={onClose}>
            Đóng
          </Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>
              Hủy
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              disabled={busy}
            >
              {busy ? 'Đang lưu…' : edit ? 'Lưu thay đổi' : 'Tạo vùng'}
            </Button>
          </>
        )
      }
    >
      {generalError && <Callout tone="danger">{generalError}</Callout>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 8 }}>
        <FormField label="Mã vùng" required={!edit && !readOnly} error={errors.code?.[0]} hint={edit || readOnly ? undefined : "Ví dụ: Q12, HM, GV, TD, CC"}>
          {edit || readOnly ? (
            <div className="inp readonly" style={{ display: 'flex', alignItems: 'center' }}>{code}</div>
          ) : (
            <Input
              invalid={!!errors.code?.[0]}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Q12"
            />
          )}
        </FormField>

        <FormField label="Tên vùng" required={!readOnly} error={errors.name?.[0]} hint={readOnly ? undefined : "Ví dụ: Quận 12, Hóc Môn, Gò Vấp"}>
          {readOnly ? (
            <div className="inp readonly" style={{ display: 'flex', alignItems: 'center' }}>{name}</div>
          ) : (
            <Input
              invalid={!!errors.name?.[0]}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Quận 12"
            />
          )}
        </FormField>

        <FormField label="Quản lý bán hàng phụ trách">
          {readOnly ? (
            <div className="inp readonly" style={{ display: 'flex', alignItems: 'center' }}>
              {managerOptions.find((m) => m.value === managerId)?.label || (managerId ? managerId : '— Chưa phân công —')}
            </div>
          ) : (
            <Select
              placeholder="Chọn quản lý bán hàng..."
              value={managerId}
              options={managerOptions}
              onChange={(e) => setManagerId(e.target.value)}
            />
          )}
        </FormField>

        <FormField
          label="Mô tả / Phạm vi địa lý"
          hint={readOnly ? undefined : "Mô tả các phường, xã hoặc đặc thù khu vực này"}
        >
          {readOnly ? (
            <div className="inp readonly" style={{ display: 'flex', alignItems: 'center' }}>{description || '—'}</div>
          ) : (
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Khu vực Quận 12 bao gồm Thới An, Tân Chánh Hiệp..."
            />
          )}
        </FormField>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Group Dialog                                 */
/* -------------------------------------------------------------------------- */

export function GroupDialog({
  open,
  group,
  initialAreaCode,
  onClose,
}: {
  open: boolean;
  group?: SalesGroup | null;
  initialAreaCode?: string;
  onClose: () => void;
}) {
  const edit = !!group;
  const { data: areas = [] } = useAreas();
  const { data: groups = [] } = useGroups();
  const { data: staff = [], isLoading: staffLoading, error: staffError } = useStaff();
  const { data: managers = [] } = useManagers();

  const create = useCreateGroup();
  const update = useUpdateGroup();
  const toast = useToast();

  const [code, setCode] = useState('');
  const [areaCode, setAreaCode] = useState('');
  const [managerId, setManagerId] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (group) {
        setCode(group.code);
        setAreaCode(group.areaCode);
        setManagerId(group.managerId ?? '');
        setSelectedMembers(group.members ?? []);
      } else {
        setCode('');
        // A valid region explicitly supplied by navigation context may be preselected if active
        const validContextArea =
          initialAreaCode &&
          areas.some(
            (a) =>
              a.code.toUpperCase() === initialAreaCode.toUpperCase() &&
              a.isActive !== false,
          )
            ? initialAreaCode.toUpperCase()
            : '';
        setAreaCode(validContextArea);
        setManagerId('');
        setSelectedMembers([]);
      }
      setStaffSearch('');
      setErrors({});
      setGeneralError(null);
    } else if (!open) {
      wasOpenRef.current = false;
    }
  }, [open, group, initialAreaCode, areas]);

  // Only active regions are eligible for assignment. In edit mode, preserve current area even if inactive.
  const selectableAreas = useMemo(() => {
    const active = areas.filter((a) => a.isActive !== false);
    if (edit && group?.areaCode) {
      const currentArea = areas.find(
        (a) => a.code.toUpperCase() === group.areaCode.toUpperCase(),
      );
      if (currentArea && currentArea.isActive === false) {
        return [currentArea, ...active];
      }
    }
    return active;
  }, [areas, edit, group]);

  const handleAreaChange = (nextAreaCode: string) => {
    setAreaCode(nextAreaCode);
    if (!nextAreaCode) {
      setManagerId('');
      return;
    }
    // Changing the parent clears dependent selections that are no longer valid
    if (managerId) {
      const targetArea = areas.find((a) => a.code.toUpperCase() === nextAreaCode.toUpperCase());
      if (targetArea?.managerId && targetArea.managerId !== managerId) {
        setManagerId('');
      }
    }
  };

  const toggleMember = (name: string) => {
    setSelectedMembers((prev) =>
      prev.includes(name) ? prev.filter((m) => m !== name) : [...prev, name],
    );
  };

  interface GroupMemberItem {
    name: string;
    email?: string;
    phone?: string;
    userId?: string;
  }

  // 1. Staff currently assigned to this group (when editing)
  // Rule 3: Keep them visible in the current group's assigned Sales list.
  const currentGroupStaff = useMemo(() => {
    if (!edit || !group) return [];
    return staff.filter((s) => {
      const matchId = group.id && s.groupId && group.id.toLowerCase() === s.groupId.toLowerCase();
      const matchCode = group.code && s.groupCode && group.code.toUpperCase() === s.groupCode.toUpperCase();
      const matchName = group.members && group.members.includes(s.name);
      return matchId || matchCode || matchName;
    });
  }, [edit, group, staff]);

  const currentGroupMembersList = useMemo<GroupMemberItem[]>(() => {
    if (!edit || !group) return [];
    const fromStaffNames = new Set(currentGroupStaff.map((s) => s.name));
    const extraNames = (group.members ?? []).filter((m) => !fromStaffNames.has(m));
    const list: GroupMemberItem[] = currentGroupStaff.map((s) => ({
      name: s.name,
      email: s.email,
      phone: s.phone,
      userId: s.userId,
    }));
    extraNames.forEach((name) => {
      list.push({ name });
    });
    return list;
  }, [edit, group, currentGroupStaff]);

  // 2. Available unassigned Sales staff candidates
  // Rule 1: Sales not assigned to any group -> Display in available selection list
  // Rule 2: Sales already assigned to another group -> Do NOT display in available selection list
  // Rule 3: Sales already assigned to current group -> Do NOT display as new assignment candidates
  const availableStaff = useMemo(() => {
    return staff.filter((s) => {
      // Exclude if assigned to ANY group
      if (s.groupId || s.groupCode) return false;
      // Also exclude if already in current group's members
      if (edit && group?.members && group.members.includes(s.name)) return false;
      return true;
    });
  }, [staff, edit, group]);

  // 3. Search filtering applies ONLY to available unassigned staff
  // Rule 6: Previously assigned Sales must not reappear upon searching
  const filteredAvailableStaff = useMemo(() => {
    if (!staffSearch.trim()) return availableStaff;
    const q = staffSearch.trim().toLowerCase();
    return availableStaff.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.email && s.email.toLowerCase().includes(q)),
    );
  }, [availableStaff, staffSearch]);

  const managerOptions = useMemo(() => {
    const list = managers.map((m) => ({ value: m.id, label: m.name }));
    if (edit && group?.managerId && !list.some((m) => m.value === group.managerId)) {
      list.unshift({ value: group.managerId, label: group.managerName || group.managerId });
    }
    return list;
  }, [managers, edit, group]);

  const validate = () => {
    const err: Record<string, string[]> = {};
    const c = code.trim().toUpperCase();
    if (!edit) {
      if (!c) {
        err.code = ['Bắt buộc nhập mã nhóm.'];
      } else if (groups.some((g) => g.code.toUpperCase() === c)) {
        err.code = ['Mã nhóm đã tồn tại.'];
      }
    }
    if (!areaCode) {
      err.areaCode = ['Vui lòng chọn vùng hoạt động.'];
    } else {
      const targetArea = areas.find((a) => a.code.toUpperCase() === areaCode.toUpperCase());
      if (!targetArea || (targetArea.isActive === false && (!edit || targetArea.code !== group?.areaCode))) {
        err.areaCode = ['Vùng hoạt động đã chọn không còn phù hợp.'];
      }
    }
    if (!selectedMembers.length) {
      err.members = ['Vui lòng chọn ít nhất 1 nhân viên cho nhóm.'];
    } else {
      const invalidMembers = selectedMembers.filter((name) => {
        const s = staff.find((st) => st.name === name);
        if (!s) return false;
        if (edit && group) {
          const isCurrentGroup =
            (group.id && s.groupId && group.id.toLowerCase() === s.groupId.toLowerCase()) ||
            (group.code && s.groupCode && group.code.toUpperCase() === s.groupCode.toUpperCase()) ||
            (group.members && group.members.includes(name));
          if (isCurrentGroup) return false;
        }
        return Boolean(s.groupId || s.groupCode);
      });
      if (invalidMembers.length > 0) {
        err.members = ['Nhân viên này đã thuộc một nhóm bán hàng khác.'];
      }
    }
    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const busy = create.isPending || update.isPending;

  const submit = async () => {
    if (busy) return;
    if (!validate()) return;
    setGeneralError(null);
    try {
      const selectedManagerObj = managers.find((m) => m.id === managerId);
      const uniqueMembers = [...new Set(selectedMembers)];
      const payload: GroupInput = {
        code: code.trim().toUpperCase(),
        areaCode,
        managerId: managerId || null,
        managerName: selectedManagerObj?.name ?? undefined,
        members: uniqueMembers,
      };
      if (edit) {
        await update.mutateAsync(payload);
        toast.show(`Đã cập nhật nhóm bán hàng ${payload.code}.`);
      } else {
        await create.mutateAsync(payload);
        toast.show(`Đã tạo nhóm bán hàng ${payload.code}.`);
      }
      onClose();
    } catch (e) {
      const err = toApiError(e);
      if (Object.keys(err.fieldErrors).length > 0) {
        setErrors(err.fieldErrors);
      } else {
        setGeneralError(err.detail ?? err.title);
      }
    }
  };

  return (
    <Modal
      open={open}
      title={edit ? `Sửa nhóm bán hàng ${group!.code}` : 'Thêm nhóm bán hàng'}
      subtitle="Phân công khu vực & nhân sự bán hàng trực thuộc"
      width={680}
      onClose={onClose}
      footer={
        <>
          <span className="muted small spacer">
            Đã chọn <b>{selectedMembers.length}</b> Nhân viên bán hàng
          </span>
          <Button onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy}>
            {busy ? 'Đang lưu…' : edit ? 'Lưu thay đổi' : 'Tạo nhóm'}
          </Button>
        </>
      }
    >
      <div className="callout" style={{ marginBottom: 12 }}>
        Mỗi nhân viên bán hàng thuộc đúng một nhóm. Hệ thống chỉ hiển thị các nhân viên chưa được phân công vào nhóm nào để gán.
      </div>

      {edit && group?.isActive === false && (
        <div style={{ marginBottom: 12 }}>
          <Callout tone="warn">
            Nhóm bán hàng này đang tạm ngừng hoạt động. Không thể phân công thêm nhân viên mới vào nhóm đang ngừng hoạt động.
          </Callout>
        </div>
      )}

      {generalError && <Callout tone="danger">{generalError}</Callout>}
      {staffError && (
        <div style={{ marginBottom: 12 }}>
          <Callout tone="danger">
            Không thể kiểm tra thông tin phân công nhân sự. Vui lòng thử lại sau.
          </Callout>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <FormField label="Mã nhóm" required={!edit} error={errors.code?.[0]} hint="Ví dụ: Q12-C, HM-A, GV-B">
            {edit ? (
              <div className="inp readonly" style={{ display: 'flex', alignItems: 'center' }}>{code}</div>
            ) : (
              <Input
                invalid={!!errors.code?.[0]}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Q12-C"
              />
            )}
          </FormField>

          <FormField label="Khu vực" required error={errors.areaCode?.[0]}>
            <Select
              placeholder="Chọn vùng hoạt động..."
              value={areaCode}
              options={selectableAreas.map((a) => ({
                value: a.code,
                label: a.isActive === false ? `${a.name} (${a.code}) - Tạm ngừng` : `${a.name} (${a.code})`,
                disabled: a.isActive === false,
              }))}
              onChange={(e) => handleAreaChange(e.target.value)}
            />
          </FormField>
        </div>

        <FormField label="Quản lý bán hàng phụ trách">
          <Select
            placeholder="Chọn quản lý bán hàng..."
            disabled={!areaCode}
            value={managerId}
            options={managerOptions}
            onChange={(e) => setManagerId(e.target.value)}
          />
        </FormField>

        {/* If editing, display the currently assigned sales list */}
        {edit && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>
                Nhân viên đang thuộc nhóm{' '}
                <span className="muted">({currentGroupMembersList.length})</span>
              </span>
              <span className="muted" style={{ fontSize: 12 }}>
                Bỏ chọn để xóa khỏi nhóm
              </span>
            </div>

            <div
              style={{
                maxHeight: 140,
                overflowY: 'auto',
                border: '1px solid #CBD5E1',
                borderRadius: 8,
                padding: '6px 10px',
                background: '#FAFAFA',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {currentGroupMembersList.length === 0 ? (
                <div className="muted" style={{ padding: 10, textAlign: 'center', fontSize: 13 }}>
                  Nhóm hiện chưa có nhân viên bán hàng nào.
                </div>
              ) : (
                currentGroupMembersList.map((m) => {
                  const isSelected = selectedMembers.includes(m.name);
                  return (
                    <div
                      key={m.userId || m.name}
                      onClick={() => toggleMember(m.name)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 10px',
                        borderRadius: 6,
                        background: isSelected ? 'var(--c-primary-soft)' : '#FFFFFF',
                        border: isSelected ? '1px solid var(--c-primary)' : '1px solid #E2E8F0',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ pointerEvents: 'none' }}>
                          <Checkbox label="" checked={isSelected} onChange={() => {}} />
                        </div>
                        <div>
                          <span style={{ fontWeight: isSelected ? 600 : 400, fontSize: 13.5 }}>
                            {m.name}
                          </span>
                          {m.email && (
                            <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
                              {m.email}
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ fontSize: 12 }}>
                        {isSelected ? (
                          <span style={{ color: 'var(--c-primary)', fontWeight: 600 }}>Trong nhóm</span>
                        ) : (
                          <span style={{ color: '#B42318' }}>Sẽ bỏ khỏi nhóm</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Available unassigned sales selection list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>
              {edit ? 'Chọn thêm nhân viên' : 'Phân công nhân viên trong nhóm'}{' '}
              <span className="muted">
                ({availableStaff.length} chưa phân nhóm) *
              </span>
            </span>
            <div style={{ width: 220 }}>
              <Input
                style={{ height: 32, fontSize: 12 }}
                placeholder="Tìm nhân viên…"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
              />
            </div>
          </div>

          {errors.members?.[0] && (
            <div className="field-err" style={{ marginBottom: 4 }}>
              {errors.members[0]}
            </div>
          )}

          <div
            style={{
              maxHeight: edit ? 160 : 220,
              overflowY: 'auto',
              border: '1px solid #CBD5E1',
              borderRadius: 8,
              padding: '6px 10px',
              background: '#FAFAFA',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {staffLoading ? (
              <div className="muted" style={{ padding: 12, textAlign: 'center', fontSize: 13 }}>
                Đang tải danh sách nhân viên…
              </div>
            ) : edit && group?.isActive === false ? (
              <div className="muted" style={{ padding: 12, textAlign: 'center', fontSize: 13 }}>
                Nhóm bán hàng đang ngừng hoạt động nên không thể phân công thêm nhân viên mới.
              </div>
            ) : filteredAvailableStaff.length === 0 ? (
              <div className="muted" style={{ padding: 12, textAlign: 'center', fontSize: 13 }}>
                {staffSearch.trim()
                  ? `Không tìm thấy nhân viên phù hợp với từ khóa "${staffSearch.trim()}".`
                  : 'Không có nhân viên nào chưa phân nhóm khả dụng.'}
              </div>
            ) : (
              filteredAvailableStaff.map((s) => {
                const isSelected = selectedMembers.includes(s.name);
                return (
                  <div
                    key={s.userId || s.name}
                    onClick={() => toggleMember(s.name)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: isSelected ? 'var(--c-primary-soft)' : '#FFFFFF',
                      border: isSelected ? '1px solid var(--c-primary)' : '1px solid #E2E8F0',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ pointerEvents: 'none' }}>
                        <Checkbox label="" checked={isSelected} onChange={() => {}} />
                      </div>
                      <div>
                        <span style={{ fontWeight: isSelected ? 600 : 400, fontSize: 13.5 }}>
                          {s.name}
                        </span>
                        {s.email && (
                          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
                            {s.email}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ fontSize: 12 }}>
                      {isSelected ? (
                        <span style={{ color: 'var(--c-primary)', fontWeight: 600 }}>Đã chọn</span>
                      ) : (
                        <span className="muted">Chưa có nhóm</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*                          Transfer Staff Dialog                             */
/* -------------------------------------------------------------------------- */

export function TransferStaffDialog({
  open,
  initialStaffName,
  onClose,
}: {
  open: boolean;
  initialStaffName?: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const staffQuery = useStaff(open);
  const groupsQuery = useGroups();
  const transfer = useTransferStaff();
  const toast = useToast();
  const saving = useRef(false);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [processing, setProcessing] = useState(false);
  const initialized = useRef(false);
  const [groupId, setGroupId] = useState('');
  const [error, setError] = useState('');

  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);

  useEffect(() => {
    if (!open) { initialized.current = false; return; }
    if (initialized.current || (initialStaffName && staffQuery.isLoading)) return;
    initialized.current = true;
    setError('');
    setGroupId('');
    const found = initialStaffName ? staff.find(member => member.name === initialStaffName) : undefined;
    setUserIds(found ? [found.userId] : []);
  }, [open, initialStaffName, staff, staffQuery.isLoading]);

  const selectedStaff = useMemo(() => staff.filter(member => userIds.includes(member.userId)), [staff, userIds]);
  const destinations = useMemo(() => staffTransferDestinations(groupsQuery.data ?? [], selectedStaff), [groupsQuery.data, selectedStaff]);

  // Destination group (strictly based on explicit groupId; never auto-selects first destination)
  const destination = useMemo(() => {
    if (!groupId) return undefined;
    return destinations.find((g) => g.id === groupId);
  }, [destinations, groupId]);

  const loading = staffQuery.isLoading || groupsQuery.isLoading;
  const loadError = staffQuery.error || groupsQuery.error;
  const mayAssign = can(user, 'territory.assign');
  const close = () => { if (!saving.current) onClose(); };

  const submit = async () => {
    if (saving.current || loading || loadError) return;
    setError('');

    if (!selectedStaff.length || selectedStaff.length !== userIds.length) {
      setError('Vui lòng chọn nhân viên bán hàng.');
      return;
    }
    if (!destination?.id) {
      setError('Vui lòng chọn nhóm bán hàng.');
      return;
    }

    try {
      assertPermission(user, 'territory.assign');
      saving.current = true;
      setProcessing(true);
      const result = await transferStaffBatch(selectedStaff, destination, input => transfer.mutateAsync(input));
      if (result.succeeded.length) toast.show('Đã chuyển ' + result.succeeded.length + '/' + selectedStaff.length + ' nhân viên sang nhóm ' + destination.code + '.');
      if (result.failed.length) {
        setUserIds(result.failed.map(item => item.member.userId));
        setError('Chưa chuyển được ' + result.failed.length + ' nhân viên. Các nhân viên này vẫn được chọn để thử lại. ' +
          result.failed.map(item => item.member.name + ': ' + errorMessage(item.error)).join('; '));
        return;
      }
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      saving.current = false;
      setProcessing(false);
    }
  };

  if (!mayAssign) return null;
  return (
    <Modal open={open} title="Điều chuyển nhân viên bán hàng" width={1100} onClose={close}
      footer={<>
        <Button onClick={close} disabled={processing}>Hủy</Button>
        <Button variant="primary" loading={processing}
          disabled={loading || Boolean(loadError) || !selectedStaff.length || !destination || processing}
          onClick={() => void submit()}>Xác nhận chuyển</Button>
      </>}
    >
      {loading && <p>Đang tải thông tin nhân viên và nhóm bán hàng…</p>}
      {loadError && <Callout tone="danger">{errorMessage(loadError)}</Callout>}
      {error && <Callout tone="danger">{error}</Callout>}
      {!loading && !loadError && staff.length === 0 && <Callout tone="info">
        Chưa có nhân viên bán hàng trong phạm vi được phân công.
      </Callout>}
      {!loading && !loadError && selectedStaff.length > 0 && destinations.length === 0 && <Callout tone="info">
        Chưa có nhóm đích khác được phép điều chuyển. Liên hệ quản trị viên để kiểm tra phân công.
      </Callout>}
      <fieldset disabled={loading || Boolean(loadError) || processing}
        style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 14, minWidth: 0 }}>
        <DataTable title="Nhân viên bán hàng" rows={staff} rowKey={row => row.userId} urlState={false}
          pageSize={5} searchPlaceholder="Tìm tên, email, số điện thoại nhân viên…"
          onRowClick={row => { if (!saving.current) { setUserIds(ids => ids.includes(row.userId) ? ids.filter(id => id !== row.userId) : [...ids, row.userId]); setGroupId(''); setError(''); } }}
          actions={<><span className="muted">Đã chọn {userIds.length} nhân viên</span><Button disabled={processing || !userIds.length}
            onClick={() => { setUserIds([]); setGroupId(''); setError(''); }}>Bỏ chọn tất cả</Button></>}
          filters={[{ label: 'Nhóm hiện tại', value: row => row.groupCode ?? 'Chưa phân nhóm',
            options: [...new Set(staff.map(row => row.groupCode ?? 'Chưa phân nhóm'))] }]}
          columns={[
            { key: 'selected', header: 'Chọn', width: '64px', render: row => <input type="checkbox" aria-label={`Chọn nhân viên ${row.name}`} checked={userIds.includes(row.userId)}
              onChange={event => { setUserIds(ids => event.target.checked ? [...ids, row.userId] : ids.filter(id => id !== row.userId)); setGroupId(''); setError(''); }} /> },
            { key: 'name', header: 'Nhân viên', text: row => row.name, sortable: true },
            { key: 'email', header: 'Email', text: row => row.email ?? '—' },
            { key: 'phone', header: 'Số điện thoại', text: row => row.phone ?? '—' },
            { key: 'groupCode', header: 'Nhóm', text: row => row.groupCode ?? 'Chưa phân nhóm' },
          ]} />
        <DataTable key={userIds.join(',')} title="Nhóm đích" rows={destinations} rowKey={row => row.id!} urlState={false}
          pageSize={5} selectedKey={groupId} searchPlaceholder="Tìm mã, tên nhóm hoặc khu vực…"
          onRowClick={row => { if (!saving.current) { setGroupId(row.id!); setError(''); } }}
          filters={[{ label: 'Khu vực', value: row => row.areaName, options: [...new Set(destinations.map(row => row.areaName))] }]}
          emptyText={selectedStaff.length ? 'Chưa có nhóm đích phù hợp.' : 'Chọn nhân viên bán hàng trước.'}
          columns={[
            { key: 'selected', header: 'Chọn', width: '64px', render: row => <input type="radio" aria-label={`Chọn nhóm ${row.code}`} checked={groupId === row.id}
              onChange={() => { setGroupId(row.id!); setError(''); }} /> },
            { key: 'code', header: 'Mã nhóm', text: row => row.code, sortable: true },
            { key: 'name', header: 'Tên nhóm', text: row => row.name ?? row.code },
            { key: 'areaName', header: 'Khu vực', text: row => row.areaName },
            { key: 'managerName', header: 'Quản lý', text: row => row.managerName },
          ]} />
      </fieldset>
    </Modal>
  );
}
