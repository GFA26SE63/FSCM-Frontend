import { Chip, Modal, SimpleTable, Tabs } from '@/shared/ui';
import { useState } from 'react';

import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { formatDate, formatDateTime } from '@/shared/lib';
import { useEnumParam } from '@/shared/router/listState';
import { useBatchQrLabels, useQrLabelDetails } from '../hooks';

import { LabelPrintDialog } from './LabelPrintDialog';
import type { BatchForQrGeneration } from './GenerateQrDialog';
import type { InventoryLockTarget } from '@/features/batches/components/BatchLockDialog';
import type { InventoryLockItem } from '@/features/batches/types';
import {
  isPrintableLabel,
  labelStatusText,
  missingSourceText,
  QR_LABEL_STATUSES,
  type PrintTarget,
  type QrLabel,
} from '../types';

interface Props {
  batchId: string;
  batchCode?: string;
  batch?: (BatchForQrGeneration & { lockedQuantity?: number }) | null;
  locks?: InventoryLockItem[];
  onLock?: (target: InventoryLockTarget) => void;
  onUnlock?: (lock: InventoryLockItem) => void;
}

const PALLET_LABEL_STATUSES = [...QR_LABEL_STATUSES, 'Locked', 'Quarantined', 'UnassignedLock'] as const;
const STATUS_TABS = ['all', ...PALLET_LABEL_STATUSES, 'other'] as const;
const knownStatuses = new Set<string>(PALLET_LABEL_STATUSES);
type QrStatusTab = typeof STATUS_TABS[number];
type CartonSort = 'codeAsc' | 'codeDesc' | 'status';
const palletGroupKey = (label: QrLabel) => label.currentPalletCode
  ? `current:${label.currentPalletCode}`
  : label.originalPalletCode ? `original:${label.originalPalletCode}` : 'loose';
const palletGroupName = (label: QrLabel) => label.currentPalletCode ?? label.originalPalletCode ?? 'Chưa gán pallet';

function AuthorizedQrLabelsPanel({
  batchId,
  batchCode,
  batch,
  ownerId,
  locks = [],
  onLock,
  onUnlock,
}: Props & { ownerId: string }) {
  const { user } = useAuth();
  const [target, setTarget] = useState<PrintTarget | null>(null);
  const [detailLabel, setDetailLabel] = useState<QrLabel | null>(null);
  const [selectedPallet, setSelectedPallet] = useState<string | null>(null);
  const [legacyStatus, setLegacyStatus] = useEnumParam('qrStatus', STATUS_TABS, 'all');
  const [palletStatuses, setPalletStatuses] = useState<Record<string, QrStatusTab>>({});
  const [palletSorts, setPalletSorts] = useState<Record<string, CartonSort>>({});

  const query = useBatchQrLabels(ownerId, batchId);

  const labels = query.data ?? [];
  const onHand = batch?.onHandQuantity ?? 0;
  const lockedQuantity = Math.max(batch?.lockedQuantity ?? 0, locks.reduce((sum, lock) => sum + lock.lockedQuantity, 0));
  const wholeBatchLocked = onHand > 0 && lockedQuantity >= onHand;
  const unassignedQuantity = locks.filter(lock => !lock.targetCode).reduce((sum, lock) => sum + lock.lockedQuantity, 0);
  const hasUnassignedLock = !wholeBatchLocked && unassignedQuantity > 0;
  const dateTrackerLock = wholeBatchLocked && locks.some(lock =>
    !lock.targetCode && lock.reason === 'Expired' && lock.lockedByUserId === null);
  const locksByTarget = new Map(locks.flatMap(lock => lock.targetCode ? [[lock.targetCode, lock] as const] : []));
  const palletLock = (code: string) => {
    const hold = locksByTarget.get(code);
    return hold?.palletId ? hold : undefined;
  };
  const cartonLock = (code: string) => {
    const hold = locksByTarget.get(code);
    return hold && !hold.palletId ? hold : undefined;
  };
  const displayStatus = (label: QrLabel) => {
    if (label.status !== 'Available' || (batch?.warehouseId && label.warehouseId !== batch.warehouseId)) return label.status;
    if (wholeBatchLocked || cartonLock(label.qrCode) || (label.currentPalletCode && palletLock(label.currentPalletCode)))
      return 'Locked';
    return hasUnassignedLock ? 'UnassignedLock' : label.status;
  };
  const hasPallets = labels.some(label => label.currentPalletCode || label.originalPalletCode);
  const showPalletList = hasPallets && selectedPallet === null;
  const status = selectedPallet === null ? legacyStatus : palletStatuses[selectedPallet] ?? 'all';
  const setStatus = (next: QrStatusTab) => {
    if (selectedPallet === null) setLegacyStatus(next);
    else setPalletStatuses(current => ({ ...current, [selectedPallet]: next }));
  };
  const palletGroups = new Map<string, {
    key: string; code: string; type: string; current: boolean; count: number; available: number; statuses: Map<string, number>;
  }>();
  for (const label of labels) {
    const key = palletGroupKey(label);
    const group = palletGroups.get(key);
    const labelStatus = displayStatus(label);
    const available = Number(labelStatus === 'Available' || labelStatus === 'UnassignedLock');
    if (group) {
      group.count++;
      group.available += available;
      group.statuses.set(labelStatus, (group.statuses.get(labelStatus) ?? 0) + 1);
    }
    else palletGroups.set(key, {
      key,
      code: palletGroupName(label),
      type: label.currentPalletCode ? 'Pallet tại kho' : label.originalPalletCode ? 'Pallet gốc' : '—',
      current: Boolean(label.currentPalletCode),
      count: 1,
      available,
      statuses: new Map([[labelStatus, 1]]),
    });
  }
  const activeGroup = selectedPallet === null ? undefined : palletGroups.get(selectedPallet);
  const scopedLabels = selectedPallet === null ? labels : labels.filter(label => palletGroupKey(label) === selectedPallet);
  const visibleLabels = showPalletList ? labels : scopedLabels.filter(label =>
    status === 'all' || (status === 'other' ? !knownStatuses.has(displayStatus(label)) : displayStatus(label) === status));
  const sort = selectedPallet === null ? 'codeAsc' : palletSorts[selectedPallet] ?? 'codeAsc';
  const tableLabels = showPalletList ? [] : selectedPallet === null ? visibleLabels : [...visibleLabels].sort((a, b) => {
    const byCode = a.qrCode.localeCompare(b.qrCode);
    if (sort === 'status') return labelStatusText(displayStatus(a)).localeCompare(labelStatusText(displayStatus(b)), 'vi') || byCode;
    return sort === 'codeDesc' ? -byCode : byCode;
  });
  const otherCount = scopedLabels.filter(label => !knownStatuses.has(displayStatus(label))).length;
  const statusItems = [
    { key: 'all' as const, label: 'Tất cả', count: scopedLabels.length },
    ...PALLET_LABEL_STATUSES.filter(value => value !== 'UnassignedLock' || hasUnassignedLock || status === value)
      .map(value => ({ key: value, label: value === 'Split' ? 'Đã tách' : labelStatusText(value), count: scopedLabels.filter(label => displayStatus(label) === value).length })),
    ...(otherCount > 0 || status === 'other' ? [{ key: 'other' as const, label: 'Khác', count: otherCount }] : []),
  ];

  // Read the invalidation reason when the user opens an invalidated label.
  const missingCodes = tableLabels.filter(label => label.status === 'Missing').map(label => label.qrCode);
  const detailCodes = detailLabel?.status === 'Invalidated' ? [...missingCodes, detailLabel.qrCode] : missingCodes;
  const labelDetails = useQrLabelDetails(ownerId, detailCodes);
  const invalidation = detailLabel?.status === 'Invalidated'
    ? labelDetails[missingCodes.length]?.data?.events
      .filter(event => event.labelId === detailLabel.id && event.toStatus === 'Invalidated')
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0]
    : undefined;
  const missingSource = new Map(missingCodes.map((code, index) => {
    const events = labelDetails[index]?.data?.events;
    return [code, events ? missingSourceText(events) : null];
  }));
  const statusText = (label: QrLabel) => {
    if (displayStatus(label) === 'Locked' && dateTrackerLock) return 'Đã khóa · Date Tracker';
    return (label.status === 'Missing' && missingSource.get(label.qrCode)) || labelStatusText(displayStatus(label));
  };

  // Print follows the status tab in view; "Tất cả" prints the whole batch document.
  const printableCodes = visibleLabels.filter(isPrintableLabel).map(label => label.qrCode);
  const printableCount = printableCodes.length;

  // QR labels are generated automatically for every received carton when the goods receipt is
  // approved, so this panel only lists, prints and inspects them (no manual generation).
  const canPrint = can(user, 'qr.print');
  const printWholeBatch = selectedPallet === null && (showPalletList || status === 'all');
  const statusTabs = <div className="qr-label-status-tabs"><Tabs value={status} onChange={setStatus} items={statusItems} /></div>;

  return (
    <section className="card" style={{ padding: 16 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div>
          <h2 className="sec">
            Mã QR lô hàng{batchCode ? ` · ${batchCode}` : ''}
          </h2>

          <div className="muted small">
            Tem QR được tự sinh cho toàn bộ hàng khi duyệt phiếu nhập kho. In lại dùng mã tem hiện có, không tạo thêm hàng tồn.
            {' '}Tem đã tách giữ số lượng ban đầu để lưu lịch sử; chỉ dùng và in các tem con mới.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >

          {canPrint && (
            <button
              type="button"
              className="btn"
              disabled={
                !batchId ||
                query.isFetching ||
                !!query.error ||
                printableCount === 0
              }
              title={
                printableCount === 0
                  ? 'Không có tem QR có thể in ở trạng thái đã chọn'
                  : printWholeBatch ? 'Xem và in toàn bộ tem QR của lô hàng' : 'Xem và in các tem QR đang hiển thị'
              }
              onClick={() => {
                setTarget(printWholeBatch ? { kind: 'batch', batchId } : { kind: 'batch', batchId, qrCodes: printableCodes });
              }}
            >
              {printWholeBatch ? 'Xem / in cả lô hàng' : `Xem / in ${printableCount} tem đang lọc`}
            </button>
          )}

          <button
            type="button"
            className="btn"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? 'Đang tải…' : 'Tải lại'}
          </button>
        </div>
      </div>

      {hasUnassignedLock && <p role="status" className="muted">
        Có {unassignedQuantity.toLocaleString('vi-VN')} thùng bị khóa theo số lượng của cả lô. Phiếu khóa chưa chỉ định pallet hoặc mã thùng.
      </p>}
      {!query.isPending && !query.error && !hasPallets && selectedPallet === null && statusTabs}

      {query.isPending ? (
        <p role="status">Đang tải danh sách tem…</p>
      ) : query.error ? (
        <div role="alert">
          <p>{errorMessage(query.error)}</p>
          <p className="muted small">
            Thử tải lại danh sách mã QR.
          </p>
        </div>
      ) : labels.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '36px 16px',
            background: '#F8FAFC',
            borderRadius: 8,
            border: '1px dashed #CBD5E1',
          }}
        >
          <p
            className="muted"
            style={{ margin: '0 0 12px 0', fontSize: 14 }}
          >
            Chưa có mã QR cho lô hàng này. Tem QR sẽ được tự sinh khi phiếu nhập kho của lô được duyệt.
          </p>
        </div>
      ) : showPalletList ? <>
        <dl aria-label="Tổng hợp mã QR của lô" style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8, margin: '0 0 16px',
        }}>
          {[{ key: 'pallets', label: 'Pallet tại kho', count: [...palletGroups.values()].filter(group => group.current).length },
            { key: 'labels', label: 'Tổng tem QR', count: labels.length }, ...statusItems.slice(1)].map(item => (
            <div className="card" style={{ padding: '8px 10px' }} key={item.key}>
              <dt className="muted small">{item.label}</dt>
              <dd style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>{item.count.toLocaleString('vi-VN')}</dd>
            </div>
          ))}
        </dl>
        <div className="qr-carton-list">
        <SimpleTable compact paginate resetPageKey={status} rows={[...palletGroups.values()]}
          onRowClick={group => setSelectedPallet(group.key)}
          empty="Không có pallet hoặc thùng ở trạng thái đã chọn."
          columns={[
            { header: 'Mã pallet', cell: group => (
              <div className="qr-carton-actions">
                <button type="button" className="btn btn-sm" onClick={event => {
                  event.stopPropagation();
                  setSelectedPallet(group.key);
                }}>{group.code}</button>
                <small className="muted">{group.type} · {group.count} tem</small>
              </div>
            ) },
            { header: 'Trạng thái thùng', cell: group => (
              <div className="qr-carton-actions">
                <Chip tone={(group.statuses.get('Available') ?? 0) > 0 ? 'success' : 'neutral'}>
                  Sẵn sàng {group.statuses.get('Available') ?? 0}
                </Chip>
                {[...group.statuses].filter(([value]) => value !== 'Available').map(([value, count]) => (
                  <Chip key={value} tone={value === 'Locked' || value === 'Quarantined' ? 'warn' : 'neutral'}>
                    {labelStatusText(value)} {count}
                  </Chip>
                ))}
              </div>
            ) },
            { header: 'Khóa hàng', cell: group => {
              if (!group.current) return '—';
              const hold = palletLock(group.code);
              if (hold) return onUnlock
                ? <div className="qr-carton-actions"><button type="button" className="btn btn-sm" onClick={event => {
                  event.stopPropagation(); onUnlock(hold);
                }}>Mở khóa pallet</button></div>
                : 'Đã khóa';
              if (wholeBatchLocked) return 'Khóa theo lô';
              return onLock && group.available === group.count && <div className="qr-carton-actions"><button type="button" className="btn btn-sm" onClick={event => {
                event.stopPropagation(); onLock({ kind: 'pallet', code: group.code });
              }}>Khóa pallet</button></div>;
            } },
          ]} />
        </div>
      </> : (
        <div className="qr-carton-list">
          {selectedPallet !== null && <div className="row-wrap" style={{ gap: 8, marginBottom: 12 }}>
            <button type="button" className="btn btn-sm" onClick={() => setSelectedPallet(null)}>← Danh sách pallet</button>
            {activeGroup && <strong>{activeGroup.code}</strong>}
            <label className="lbl" style={{ marginLeft: 'auto' }}>Sắp xếp
              <select className="inp" value={sort} onChange={event => {
                const value = event.target.value as CartonSort;
                setPalletSorts(current => ({ ...current, [selectedPallet]: value }));
              }}>
                <option value="codeAsc">Mã tem A–Z</option>
                <option value="codeDesc">Mã tem Z–A</option>
                <option value="status">Trạng thái</option>
              </select>
            </label>
          </div>}
          {selectedPallet !== null && statusTabs}
          <SimpleTable compact paginate resetPageKey={selectedPallet === null ? status : `${selectedPallet}:${status}:${sort}`}
            rows={tableLabels.map(label => ({ label, printable: isPrintableLabel(label) }))}
            empty="Không có mã QR ở trạng thái đã chọn." columns={[
              { header: 'Mã tem / sản phẩm', cell: ({ label }) => <>
                <strong>{label.qrCode}</strong>
                <div>{label.sku} · {label.productName}</div>
                <div className="muted small">{label.batchCode}</div>
                {label.parentQrCode && <div className="muted small">Tách từ {label.parentQrCode}</div>}
              </> },
              { header: 'Số lượng / HSD', cell: ({ label }) => <>
                <div>{label.quantity.toLocaleString('vi-VN')} thùng · HSD {formatDate(label.expirationDate)}</div>
                <div className="muted small">{label.warehouseCode} · Tạo tem {formatDateTime(label.generatedAt)}</div>
              </> },
{ header: "Trạng thái", cell: ({ label }) => <>
                      <span
                        className={`chip ${
                          displayStatus(label) === 'Available'
                            ? 'tone-ok'
                            : label.status === 'Invalidated'
                              ? 'tone-danger'
                              : 'tone-warn'
                        }`}
                      >
                        {statusText(label)}
                      </span>
                    </> },
{ header: "Thao tác", width: '28%', cell: ({ label, printable }) => <>
                      <div className="qr-carton-actions">
                        {canPrint && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!printable || query.isFetching}
                            title={
                              printable
                                ? 'Xem bản in của tem hiện có'
                                : 'Tem đã hết hiệu lực; hãy in các tem con thay thế'
                            }
                            onClick={() => {
                              setTarget({
                                kind: 'label',
                                qrCode: label.qrCode,
                              });
                            }}
                          >
                            Xem / In
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setDetailLabel(label)}
                          title="Xem chi tiết mã QR"
                        >
                          Chi tiết
                        </button>
                        {(() => {
                          const hold = cartonLock(label.qrCode);
                          if (hold) return onUnlock ? <button type="button" className="btn btn-sm"
                            onClick={() => onUnlock(hold)}>Mở khóa thùng</button> : 'Đã khóa';
                          if (label.currentPalletCode && palletLock(label.currentPalletCode)) return 'Khóa theo pallet';
                          const labelStatus = displayStatus(label);
                          return onLock && (labelStatus === 'Available' || labelStatus === 'UnassignedLock') && <button type="button" className="btn btn-sm"
                            onClick={() => onLock({ kind: 'carton', code: label.qrCode })}>Khóa thùng</button>;
                        })()}
                      </div>
                    </> }]} />
        </div>
      )}

      {/* Print / Preview Dialog */}
      {target && (
        <LabelPrintDialog
          key={
            target.kind === 'label'
              ? `label:${target.qrCode}`
              : `batch:${target.batchId}`
          }
          ownerId={ownerId}
          target={target}
          onClose={() => setTarget(null)}
        />
      )}

      {/* QR Details Modal */}
      {detailLabel && (
        <Modal
          open
          title={`Chi tiết mã QR · ${detailLabel.qrCode}`}
          subtitle="Thông tin dữ liệu mã QR chính thức từ hệ thống."
          onClose={() => setDetailLabel(null)}
          width={640}
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, width: '100%' }}>
              {canPrint && isPrintableLabel(detailLabel) && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const code = detailLabel.qrCode;
                    setDetailLabel(null);
                    setTarget({ kind: 'label', qrCode: code });
                  }}
                >
                  In nhãn QR
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => setDetailLabel(null)}
              >
                Đóng
              </button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '10px 16px',
                background: '#F8FAFC',
                padding: '14px',
                borderRadius: 6,
                border: '1px solid #E2E8F0',
                fontSize: 13,
              }}
            >
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Mã tem (QR):
                </span>
                <strong style={{ fontFamily: 'Arial, sans-serif' }}>{detailLabel.qrCode}</strong>
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Trạng thái tem:
                </span>
                <strong>{statusText(detailLabel)}</strong>
                {invalidation && (invalidation.referenceCode || invalidation.note) && (
                  <div className="muted small">{[invalidation.referenceCode, invalidation.note].filter(Boolean).join(' · ')}</div>
                )}
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Lô hàng:
                </span>
                <span>{detailLabel.batchCode}</span>
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Kho lưu trữ:
                </span>
                <span>{detailLabel.warehouseCode}</span>
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Sản phẩm:
                </span>
                <span>{detailLabel.sku} · {detailLabel.productName}</span>
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Số lượng:
                </span>
                <strong>{detailLabel.quantity.toLocaleString('vi-VN')} thùng</strong>
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Hạn sử dụng:
                </span>
                <span>{formatDate(detailLabel.expirationDate)}</span>
              </div>
              <div>
                <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                  Thời điểm sinh mã:
                </span>
                <span>{formatDateTime(detailLabel.generatedAt)}</span>
              </div>
              {detailLabel.parentQrCode && (
                <div>
                  <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                    Mã tem cha:
                  </span>
                  <span style={{ fontFamily: 'Arial, sans-serif' }}>{detailLabel.parentQrCode}</span>
                </div>
              )}
              {detailLabel.rootQrCode && (
                <div>
                  <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>
                    Mã tem gốc:
                  </span>
                  <span style={{ fontFamily: 'Arial, sans-serif' }}>{detailLabel.rootQrCode}</span>
                </div>
              )}
            </div>

            <div>
              <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                Nội dung mã QR:
              </span>
              <div
                style={{
                  padding: '10px 12px',
                  background: '#F1F5F9',
                  borderRadius: 6,
                  fontFamily: 'Arial, sans-serif',
                  fontSize: 12,
                  wordBreak: 'break-all',
                  border: '1px solid #CBD5E1',
                  color: '#0F172A',
                }}
              >
                {detailLabel.qrPayload || detailLabel.qrCode}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function QrLabelsPanel(props: Props) {
  const { user } = useAuth();

  if (
    !user ||
    !can(user, 'qr.view')
  ) {
    return null;
  }

  return (
    <AuthorizedQrLabelsPanel
      key={`${user.id}:${props.batchId}`}
      {...props}
      ownerId={user.id}
    />
  );
}
