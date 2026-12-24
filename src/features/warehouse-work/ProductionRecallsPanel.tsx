import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { http } from '@/shared/api/http';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks';
import { formatInstantDateTime, statusLabel } from '@/shared/lib';
import { Button, Callout, ConfirmDialog, DataTable, FormDialog } from '@/shared/ui';

interface RecallSummary {
  id: string;
  bid: string;
  productName: string;
  reason: string;
  openedAt: string;
  closedAt: string | null;
  version: number;
  pendingCount: number;
  targetCount: number;
}

interface RecallTarget {
  id: string;
  rootQrCode: string;
  qrCode: string;
  quantity: number;
  labelStatus: string;
  batchId: string | null;
  batchCode: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  orderCode: string | null;
  retailerName: string | null;
  superseded: boolean;
  assignedToUserId: string | null;
  assignedToName: string | null;
  outcome: string | null;
  note: string | null;
  evidenceReference: string | null;
  documentReference: string | null;
}

interface RecallDetail {
  case: RecallSummary;
  targets: RecallTarget[];
  staff: { id: string; name: string; role: string }[];
}

interface RecallLock {
  id: string;
  reason: string;
  requiresResolution: boolean;
  lockedQuantity: number;
  note: string | null;
}

const endpoint = '/production-recalls';
const queryKey = ['production-recalls'];
const outcomes: Record<string, string> = {
  Locked: 'Đã khóa tồn',
  Returned: 'Đã nhận hàng trả',
  Disposed: 'Đã tiêu hủy',
  Unavailable: 'Không thu hồi được',
  FactorySecured: 'Đã giữ tại nhà máy',
};

function custody(target: RecallTarget) {
  if (target.labelStatus === 'FactoryPending') {
    return 'Chưa xác nhận kho nhận';
  }
  if (target.orderCode) return `${target.retailerName} · ${target.orderCode}`;
  const warehouse = `${target.warehouseCode} · ${target.warehouseName}`;
  if (target.labelStatus === 'Delivered') return 'Đã giao · chưa xác định đơn';
  if (target.labelStatus === 'InTransit') return `Đang chuyển · kho xuất ${warehouse}`;
  if (target.labelStatus === 'Missing') return `Thất lạc · kho xuất ${warehouse}`;
  return warehouse;
}

export function ProductionRecallsPanel() {
  const { user } = useAuth();
  const allowed = (action: string) => hasOperation(user, `api:ProductionRecalls.${action}`);
  const client = useQueryClient();
  const [caseId, setCaseId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState(false);
  const [assigning, setAssigning] = useState<RecallTarget | null>(null);
  const [resolving, setResolving] = useState<RecallTarget | null>(null);
  const list = useQuery({
    queryKey,
    queryFn: () => http.get<RecallSummary[]>(endpoint).then(response => response.data),
  });
  const detail = useQuery({
    queryKey: [...queryKey, caseId],
    enabled: !!caseId,
    queryFn: () => http.get<RecallDetail>(`${endpoint}/${caseId}`).then(response => response.data),
  });
  const locks = useQuery({
    queryKey: ['recall-locks', resolving?.batchId],
    enabled: !!resolving?.batchId && hasOperation(user, 'api:InventoryLocks.List'),
    queryFn: () => http.get<RecallLock[]>('/inventory-locks', {
      params: { batchId: resolving?.batchId, status: 'Active' },
    }).then(response => response.data.filter(lock => lock.reason === 'Recall' && !lock.requiresResolution)),
  });
  const update = useApiMutation(
    ({ path, body }: { path: string; body: Record<string, unknown> }) =>
      http.post<RecallDetail>(endpoint + path, body).then(response => response.data),
    { onSuccess: result => client.setQueryData([...queryKey, result.case.id], result) },
  );
  const recall = detail.data?.case;
  const post = (path: string, body: Record<string, unknown> = {}) => update.mutateAsync({
    path: `/${caseId}${path}`,
    body: { expectedVersion: recall?.version, ...body },
  });

  return (
    <>
      <DataTable
        stateKey="recall-cases"
        title="Hồ sơ thu hồi lô sản xuất"
        reloadAction={<Button loading={list.isFetching} onClick={() => void list.refetch()}>Tải lại</Button>}
        subtitle="Giữ hàng theo BID và theo dõi tem thùng từ nhà máy đến đại lý."
        rows={list.data}
        error={list.error}
        loading={list.isLoading}
        rowKey={row => row.id}
        selectedKey={caseId}
        columns={[
          { key: 'bid', header: 'BID', text: row => row.bid },
          { key: 'product', header: 'Sản phẩm', text: row => row.productName },
          { key: 'reason', header: 'Lý do', text: row => row.reason },
          { key: 'opened', header: 'Ngày mở', text: row => formatInstantDateTime(row.openedAt) },
          { key: 'remaining', header: 'Tem chờ xử lý', text: row => `${row.pendingCount} / ${row.targetCount}` },
          { key: 'status', header: 'Trạng thái', text: row => row.closedAt ? 'Đã đóng' : 'Đang mở' },
        ]}
        rowActions={row => allowed('Get') && (
          <Button size="sm" onClick={() => setCaseId(row.id)}>Xem hồ sơ</Button>
        )}
        actions={allowed('Create') && (
          <Button variant="primary" onClick={() => setOpening(true)}>Mở hồ sơ thu hồi</Button>
        )}
        emptyText="Chưa có hồ sơ thu hồi."
      />
      {caseId && update.error && <Callout tone="danger">{errorMessage(update.error)}</Callout>}
      {caseId && (
        <DataTable
          stateKey="recall-targets"
          title={recall ? `Tem cần theo dõi · ${recall.bid}` : 'Tem cần theo dõi'}
          subtitle={recall?.closedAt ? `Đã đóng ${formatInstantDateTime(recall.closedAt)}` : undefined}
          rows={detail.data?.targets}
          error={detail.error}
          loading={detail.isLoading}
          rowKey={row => row.id}
          actions={recall && !recall.closedAt && (
            <div className="row-wrap" style={{ gap: 8 }}>
              {allowed('Refresh') && <Button loading={update.isPending} onClick={() => void post('/refresh').catch(() => undefined)}>Cập nhật vị trí</Button>}
              {allowed('Close') && <Button variant="primary" disabled={update.isPending || recall.pendingCount > 0} onClick={() => setClosing(true)}>Đóng hồ sơ</Button>}
            </div>
          )}
          columns={[
            { key: 'code', header: 'Tem hiện tại / tem gốc', text: row => row.qrCode === row.rootQrCode ? row.qrCode : `${row.qrCode} · ${row.rootQrCode}` },
            { key: 'stock', header: 'Lô kho', text: row => row.batchCode ?? 'Chưa có lô kho' },
            { key: 'custody', header: 'Nơi giữ hàng', text: custody },
            { key: 'status', header: 'Trạng thái tem', text: row => row.labelStatus === 'FactoryPending' ? 'Chưa ghi nhận tại kho' : statusLabel('stock', row.labelStatus) },
            { key: 'quantity', header: 'Số lượng', text: row => row.quantity },
            { key: 'assignee', header: 'Phụ trách', text: row => row.assignedToName ?? 'Chưa phân công' },
            { key: 'outcome', header: 'Kết quả', text: row => row.superseded ? 'Đã thay thế bằng tem con' : row.outcome ? outcomes[row.outcome] : 'Chờ xử lý' },
            { key: 'evidence', header: 'Kết quả chi tiết / chứng từ', text: row => [row.note, row.documentReference, row.evidenceReference].filter(Boolean).join(' · ') },
          ]}
          rowActions={row => recall && !recall.closedAt && !row.superseded && !row.outcome && (
            <div className="row-wrap" style={{ gap: 6 }}>
              {allowed('Assign') && <Button size="sm" onClick={() => setAssigning(row)}>Phân công</Button>}
              {allowed('Resolve') && row.assignedToUserId && <Button size="sm" onClick={() => setResolving(row)}>Ghi kết quả</Button>}
            </div>
          )}
        />
      )}
      <FormDialog
        open={opening}
        title="Mở hồ sơ thu hồi"
        columns={1}
        initial={{ bid: '', reason: '' }}
        fields={[
          { key: 'bid', label: 'Mã BID chính xác', required: true, placeholder: 'BID-…' },
          { key: 'reason', label: 'Lý do thu hồi', type: 'textarea', required: true },
        ]}
        note="Khi mở hồ sơ, FSCM giữ toàn bộ lô khỏi phân bổ và xuất kho. Tem chưa vào kho vẫn được theo dõi."
        submitLabel="Mở hồ sơ"
        onClose={() => setOpening(false)}
        onSubmit={async values => {
          const result = await update.mutateAsync({ path: '', body: { bid: values.bid, reason: values.reason } });
          setCaseId(result.case.id);
          setOpening(false);
        }}
      />
      <FormDialog
        open={!!assigning}
        title={`Phân công · ${assigning?.qrCode ?? ''}`}
        columns={1}
        initial={{ assigneeId: assigning?.assignedToUserId ?? '' }}
        fields={[{
          key: 'assigneeId', label: 'Người phụ trách', type: 'search', required: true,
          options: detail.data?.staff.map(person => ({ value: person.id, label: person.name })) ?? [],
        }]}
        submitLabel="Lưu phân công"
        onClose={() => setAssigning(null)}
        onSubmit={async values => {
          if (!assigning) return;
          await post(`/targets/${assigning.id}/assign`, { assigneeId: values.assigneeId });
          setAssigning(null);
        }}
      />
      <FormDialog
        open={!!resolving}
        title={`Ghi kết quả · ${resolving?.qrCode ?? ''}`}
        columns={1}
        initial={{ outcome: '', note: '', evidenceReference: '', lockId: '', documentReference: '' }}
        fields={[
          {
            key: 'outcome', label: 'Kết quả', type: 'select', required: true,
            options: Object.entries(outcomes)
              .filter(([value]) => resolving?.labelStatus === 'FactoryPending'
                ? value === 'FactorySecured' || value === 'Unavailable'
                : value !== 'FactorySecured')
              .map(([value, label]) => ({ value, label })),
          },
          {
            key: 'lockId', label: 'Mã khóa Recall', required: true,
            type: locks.data?.length ? 'search' : 'text', visible: values => values.outcome === 'Locked',
            options: locks.data?.map(lock => ({
              value: lock.id, label: `${lock.note || lock.id} · SL khóa ${lock.lockedQuantity}`,
            })),
            hint: <Link to="/batches">Mở tồn kho để lập khóa Recall</Link>,
          },
          {
            key: 'documentReference', label: 'Mã phiếu đã ghi sổ', required: true,
            visible: values => values.outcome === 'Returned' || values.outcome === 'Disposed',
            hint: <><Link to="/warehouse-inbound">Phiếu nhận hàng trả</Link> · <Link to="/disposal">Phiếu tiêu hủy</Link></>,
          },
          { key: 'note', label: 'Chi tiết xử lý', type: 'textarea', required: true },
          { key: 'evidenceReference', label: 'Mã hoặc liên kết bằng chứng', required: true },
        ]}
        submitLabel="Lưu kết quả"
        onClose={() => setResolving(null)}
        onSubmit={async values => {
          if (!resolving) return;
          await post(`/targets/${resolving.id}/resolve`, {
            outcome: values.outcome, note: values.note, evidenceReference: values.evidenceReference,
            documentReference: values.outcome === 'Locked' ? values.lockId
              : values.outcome === 'Returned' || values.outcome === 'Disposed' ? values.documentReference : null,
          });
          setResolving(null);
        }}
      />
      <ConfirmDialog
        open={closing}
        title="Đóng hồ sơ thu hồi"
        message="FSCM sẽ kiểm tra lại các tem và chứng từ trước khi đóng hồ sơ. Lô vẫn được giữ khỏi xuất kho."
        confirmLabel="Đóng hồ sơ"
        onClose={() => setClosing(false)}
        onConfirm={async () => {
          setClosing(false);
          await post('/close').catch(() => undefined);
        }}
      />
    </>
  );
}
