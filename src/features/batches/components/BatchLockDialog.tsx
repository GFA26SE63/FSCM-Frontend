import { useState, useEffect } from 'react';
import { toApiError } from '@/shared/api/errors';
import {
  Button,
  Callout,
  FormField,
  Input,
  Modal,
  Select,
  TextArea,
  useToast,
} from '@/shared/ui';
import { useInventoryLockReasonOptions, useLockReasonLabel } from '@/shared/hooks/useInventoryReasonOptions';
import { useCreateInventoryLock, useReleaseInventoryLock } from '../hooks';
import type { BatchInventoryItem, InventoryLockItem } from '../types';

export interface InventoryLockTarget { kind: 'carton' | 'pallet' | 'batch'; code: string }

/* -------------------------------------------------------------------------- */
/*                       Khóa hàng hỏng / hết hạn                             */
/* -------------------------------------------------------------------------- */

export function LockBatchDialog({
  open,
  batch,
  target,
  onClose,
}: {
  open: boolean;
  batch: BatchInventoryItem | null;
  target: InventoryLockTarget | null;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string>('');
  const [customReason, setCustomReason] = useState('');
  const [note, setNote] = useState('');
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const createLock = useCreateInventoryLock();
  const toast = useToast();
  const batchId = batch?.batchId;
  const reasonOptions = useInventoryLockReasonOptions(open && Boolean(batchId && target));
  const activeReasons = reasonOptions.data?.filter(option => option.enabled) ?? [];

  useEffect(() => {
    if (open && batchId) {
      setReason('');
      setCustomReason('');
      setNote('');
      setGeneralError(null);
      setReasonError(null);
    }
  }, [open, batchId, target?.kind, target?.code]);

  if (!batch || !target) return null;
  const targetName = target.kind === 'batch' ? 'cả lô' : target.kind === 'pallet' ? 'pallet' : 'thùng';
  const remaining = Math.max(0, batch.onHandQuantity - batch.lockedQuantity);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setReasonError(null);

    const selectedReason = activeReasons.find(option => option.code === reason);
    if (reasonOptions.error || !selectedReason) {
      setReasonError('Vui lòng chọn lý do khóa hàng hợp lệ.');
      return;
    }
    if (reason === 'Other' && !customReason.trim()) return;

    const fullNote = [
      reason === 'Other' && customReason.trim() ? customReason.trim() : null,
      note.trim() || null,
    ]
      .filter(Boolean)
      .join(' - ') || undefined;

    try {
      await createLock.mutateAsync({
        batchId: batch.batchId,
        ...(target.kind === 'batch' ? { wholeBatch: true, quantity: remaining }
          : target.kind === 'pallet' ? { palletCode: target.code } : { cartonCode: target.code }),
        reason: selectedReason.code,
        note: fullNote,
      });

      toast.show(`Đã khóa ${targetName} ${target.code}.`);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      setGeneralError(apiErr.message || 'Không thể thực hiện thao tác. Vui lòng thử lại sau.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Khóa ${targetName} ${target.code}`}
      subtitle={`Lô hàng ${batch.batchCode} · ${batch.sku} - ${batch.productName} (${batch.warehouseName})`}
      width={560}
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {generalError && (
          <Callout tone="danger">{generalError}</Callout>
        )}

        {target.kind === 'pallet' && <p>Khóa pallet áp dụng cho toàn bộ thùng đang lưu trên pallet.</p>}
        {target.kind === 'batch' && <p>Sẽ khóa toàn bộ phần tồn chưa khóa của lô ({remaining.toLocaleString('vi-VN')} thùng).</p>}

        <div
          style={{
            padding: '10px 14px',
            background: '#F4F6F3',
            borderRadius: 8,
            border: '1px solid #E2E5E0',
            fontSize: 13,
          }}
        >
          <span className="muted">Tồn thực tế / Đã giữ / Có thể cấp: </span>
          <span style={{ fontWeight: 700 }}>
            {batch.onHandQuantity} / {batch.reservedQuantity} / {batch.availableQuantity} thùng
          </span>
        </div>

        {reasonOptions.error && <Callout tone="danger">Không tải được danh sách lý do khóa hàng.</Callout>}
        <FormField label="Lý do khóa hàng" required error={reasonError}>
          <Select
            placeholder={reasonOptions.isLoading ? 'Đang tải lý do khóa hàng…' : '-- Chọn lý do khóa hàng --'}
            disabled={reasonOptions.isLoading || Boolean(reasonOptions.error)}
            options={activeReasons.map((r) => ({
              value: r.code,
              label: r.label,
            }))}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (reasonError) setReasonError(null);
            }}
          />
        </FormField>

        {reason === 'Other' && (
          <FormField label="Nhập lý do khóa hàng" required>
            <TextArea
              rows={2}
              maxLength={500}
              disabled={createLock.isPending}
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
            />
          </FormField>
        )}

        <FormField label="Ghi chú">
          <Input
            placeholder="Ví dụ: phát hiện khi soạn hàng ca sáng"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
          <Button type="button" onClick={onClose} disabled={createLock.isPending}>
            Hủy
          </Button>
          <Button
            type="submit"
            className="btn-danger-solid"
            disabled={createLock.isPending || Boolean(reasonOptions.error) || !activeReasons.some(option => option.code === reason)
              || (reason === 'Other' && !customReason.trim())
              || (target.kind === 'batch' ? remaining === 0 : batch.onHandQuantity <= 0)}
          >
            {createLock.isPending ? 'Đang khóa…' : 'Khóa hàng'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Mở khóa hàng                                 */
/* -------------------------------------------------------------------------- */

export function ReleaseBatchLockDialog({
  open,
  lock,
  onClose,
}: {
  open: boolean;
  lock: InventoryLockItem | null;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [generalError, setGeneralError] = useState<string | null>(null);
  const lockReasonLabel = useLockReasonLabel();

  const releaseLock = useReleaseInventoryLock();
  const toast = useToast();

  useEffect(() => {
    if (open) {
      setNote('');
      setGeneralError(null);
    }
  }, [open]);

  if (!lock) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    try {
      await releaseLock.mutateAsync({
        lockId: lock.id,
        input: {
          expectedVersion: lock.version,
          note: note.trim() || undefined,
        },
      });

      toast.show(`Đã mở khóa lô hàng ${lock.batchCode}.`);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      setGeneralError(apiErr.message || 'Không thể thực hiện thao tác. Vui lòng thử lại sau.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Mở khóa hàng · ${lock.batchCode}`}
      subtitle={lock.targetCode
        ? lock.palletId ? `Mở khóa toàn bộ pallet ${lock.targetCode}` : `Mở khóa thùng ${lock.targetCode}`
        : `Mở khóa ${lock.lockedQuantity} thùng - SKU: ${lock.sku}`}
      width={520}
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {generalError && (
          <Callout tone="danger">{generalError}</Callout>
        )}

        <div style={{ fontSize: 13, color: '#5B625E', lineHeight: 1.5 }}>
          Số lượng sau khi mở khóa sẽ được chuyển về <b>hàng có thể sử dụng</b> để tiếp tục xuất kho cho các đơn hàng.
        </div>

        <div
          style={{
            padding: '10px 14px',
            background: '#F4F6F3',
            borderRadius: 8,
            border: '1px solid #E2E5E0',
            fontSize: 13,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div>
            <b>{lock.palletId ? 'Số thùng đang khóa trong lô này' : 'Số lượng đang khóa'}</b>{' '}
            <span style={{ color: '#B42318', fontWeight: 700 }}>
              {lock.lockedQuantity} thùng
            </span>
          </div>
          <div>
            <b>Lý do khóa:</b> {lockReasonLabel(lock.reason)}
          </div>
          {lock.note && (
            <div className="muted small">
              <b>Ghi chú ban đầu:</b> {lock.note}
            </div>
          )}
        </div>

        <FormField label="Ghi chú / Kết quả xử lý *" required>
          <Input
            placeholder="Ví dụ: Đã kiểm tra đạt chất lượng, biên bản số…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            autoFocus
            required
          />
        </FormField>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
          <Button type="button" onClick={onClose} disabled={releaseLock.isPending}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={releaseLock.isPending || !note.trim()}
          >
            {releaseLock.isPending ? 'Đang mở khóa…' : 'Mở khóa'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
