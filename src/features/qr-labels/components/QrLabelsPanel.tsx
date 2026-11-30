import { Modal, SimpleTable, Tabs } from '@/shared/ui';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';

import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { formatDate, formatDateTime } from '@/shared/lib';
import { useEnumParam } from '@/shared/router/listState';
import { qrLabelApi } from '../api';
import { useBatchQrLabels } from '../hooks';

import { LabelPrintDialog } from './LabelPrintDialog';
import type { BatchForQrGeneration } from './GenerateQrDialog';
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
  /** Kept for API compatibility with callers; not needed now that labels are auto-generated. */
  batch?: BatchForQrGeneration | null;
}

const STATUS_TABS = ['all', ...QR_LABEL_STATUSES, 'other'] as const;
const knownStatuses = new Set<string>(QR_LABEL_STATUSES);

function AuthorizedQrLabelsPanel({
  batchId,
  batchCode,
  ownerId,
}: Props & { ownerId: string }) {
  const { user } = useAuth();
  const [target, setTarget] = useState<PrintTarget | null>(null);
  const [detailLabel, setDetailLabel] = useState<QrLabel | null>(null);
  const [status, setStatus] = useEnumParam('qrStatus', STATUS_TABS, 'all');

  const query = useBatchQrLabels(ownerId, batchId);

  const labels = query.data ?? [];
  const visibleLabels = labels.filter(label => status === 'all' || (status === 'other' ? !knownStatuses.has(label.status) : label.status === status));
  const otherCount = labels.filter(label => !knownStatuses.has(label.status)).length;

  // The list has no event history, so fetch it only for Missing labels to tell delivery from stocktake shortage.
  const missingCodes = labels.filter(label => label.status === 'Missing').map(label => label.qrCode);
  const missingDetails = useQueries({
    queries: missingCodes.map(code => ({
      queryKey: ['qr-labels', 'detail', ownerId, code],
      queryFn: () => qrLabelApi.detail(code),
    })),
  });
  const missingSource = new Map(missingCodes.map((code, index) => {
    const events = missingDetails[index]?.data?.events;
    return [code, events ? missingSourceText(events) : null];
  }));
  const statusText = (label: QrLabel) =>
    (label.status === 'Missing' && missingSource.get(label.qrCode)) || labelStatusText(label.status);

  // Print follows the status tab in view; "Tất cả" prints the whole batch document.
  const printableCodes = visibleLabels.filter(isPrintableLabel).map(label => label.qrCode);
  const printableCount = printableCodes.length;

  // QR labels are generated automatically for every received carton when the goods receipt is
  // approved, so this panel only lists, prints and inspects them (no manual generation).
  const canPrint = can(user, 'qr.print');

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
                  : status === 'all' ? 'Xem và in toàn bộ tem QR của lô hàng' : 'Xem và in các tem QR ở trạng thái đã chọn'
              }
              onClick={() => {
                setTarget(status === 'all' ? { kind: 'batch', batchId } : { kind: 'batch', batchId, qrCodes: printableCodes });
              }}
            >
              {status === 'all' ? 'Xem / in cả lô hàng' : `Xem / in ${printableCount} tem đang lọc`}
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

      {!query.isPending && !query.error && <div className="qr-label-status-tabs">
        <Tabs value={status} onChange={setStatus} items={[
          { key: 'all', label: 'Tất cả', count: labels.length },
          ...QR_LABEL_STATUSES.map(value => ({ key: value, label: value === 'Split' ? 'Đã tách' : labelStatusText(value), count: labels.filter(label => label.status === value).length })),
          ...(otherCount > 0 || status === 'other' ? [{ key: 'other' as const, label: 'Khác', count: otherCount }] : []),
        ]} />
      </div>}

      {query.isPending ? (
        <p role="status">Đang tải danh sách tem…</p>
      ) : query.error ? (
        <div role="alert">
          <p>{errorMessage(query.error)}</p>
          <p className="muted small">
            Kiểm tra quyền truy cập kho hoặc thử tải lại.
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
      ) : (
        <div className="tbl-wrap">
          <SimpleTable paginate resetPageKey={status} summaryColumns={['Mã tem', 'Sản phẩm / lô hàng', 'Số lượng', 'HSD', 'Trạng thái', 'Thao tác']} rows={visibleLabels.map((label) => {
                const printable = isPrintableLabel(label);

                 return { label, printable }; })} empty="Không có mã QR ở trạng thái đã chọn." columns={[{ header: "Mã tem", cell: ({ label }) => <>
                      {label.qrCode}
                      {label.parentQrCode && <div className="muted small">Tách từ {label.parentQrCode}</div>}
                    </> },
{ header: "Sản phẩm / lô hàng", cell: ({ label }) => <>
                      <div>
                        {label.sku} · {label.productName}
                      </div>
                      <div className="muted small">
                        {label.batchCode}
                      </div>
                    </> },
{ header: "Kho", cell: ({ label }) => <>{label.warehouseCode}</> },
{ header: "Số lượng", cell: ({ label }) => <>
                      {label.quantity.toLocaleString('vi-VN')} thùng
                    </> },
{ header: "HSD", cell: ({ label }) => <>{formatDate(label.expirationDate)}</> },
{ header: "Trạng thái", cell: ({ label }) => <>
                      <span
                        className={`chip ${
                          label.status === 'Available'
                            ? 'tone-ok'
                            : label.status === 'Invalidated'
                              ? 'tone-danger'
                              : 'tone-warn'
                        }`}
                      >
                        {statusText(label)}
                      </span>
                    </> },
{ header: "Ngày tạo", cell: ({ label }) => <>{formatDateTime(label.generatedAt)}</> },
{ header: "Thao tác", cell: ({ label, printable }) => <>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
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
