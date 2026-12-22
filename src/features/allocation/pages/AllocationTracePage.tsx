import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation, hasScreen } from '@/shared/auth/permissions';
import { formatDateTime, formatNumber, formatShortDateTime } from '@/shared/lib';
import { Link, useNavigate, useParams } from '@/shared/router/compat';
import { Callout, Card, Fields, PageHeader, QueryState, Select, SimpleTable } from '@/shared/ui';
import { RunTrace } from '@/shared/ui/RunTrace';
import { allocationTracePath, allocationTracePermission, getAllocationTrace, type AllocationAttemptTrace } from '../allocationTraceApi';
import { AllocationScores } from '../components/AllocationScores';
import { BatchChecks, LineInputs, LineResults } from '../components/AllocationSteps';

const statuses: Record<string, string> = {
  Processing: 'Đang xử lý', Succeeded: 'Thành công', OutOfStock: 'Không đủ hàng',
  Conflict: 'Xung đột tồn kho', TechnicalFailed: 'Lỗi xử lý',
};

export function AllocationTracePage() {
  const { runId } = useParams<{ runId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const allowed = hasOperation(user, allocationTracePermission);
  const query = useQuery({
    queryKey: ['allocation-attempt-trace', runId],
    queryFn: ({ signal }) => getAllocationTrace(runId, signal),
    enabled: allowed,
    retry: false,
  });

  return <>
    <PageHeader title="Các bước phân bổ đơn hàng" back="/allocation"
      subtitle={query.data && <>{query.data.requestCode} · {query.data.retailerName} · {query.data.runCode}</>}
      actions={query.data && hasScreen(user, 'orders') && <Link to={'/orders/' + query.data.orderId}>Xem đơn {query.data.requestCode}</Link>} />
    {!allowed ? <Callout tone="warn">Bạn chưa có quyền xem chi tiết lần phân bổ.</Callout> :
      <QueryState query={query}>{run => <AllocationSteps key={run.runId} run={run}
        change={id => navigate(allocationTracePath(id))} />}</QueryState>}
  </>;
}

function AllocationSteps({ run, change }: { run: AllocationAttemptTrace; change: (id: string) => void }) {
  const audit = run.audit;
  const lines = audit?.lines ?? [];
  const [lineId, setLineId] = useState(lines[0]?.lineId);
  const line = lines.find(item => item.lineId === lineId) ?? lines[0];
  const inputs = <div className="stack-sm">
    <div className="row-wrap items-end">
      <label className="strong" style={{ minWidth: 0 }}>Lần phân bổ
        <Select aria-label="Lần phân bổ" value={run.runId}
          options={run.attempts.map(a => ({ value: a.runId, label: 'Lần ' + a.attemptNumber + ' · ' +
            formatShortDateTime(a.startedAt) + ' · ' + (statuses[a.status] ?? a.status) }))}
          onChange={event => change(event.target.value)} />
      </label>
      {line && <label className="strong" style={{ minWidth: 0 }}>Dòng hàng
        <Select aria-label="Dòng hàng" value={line.lineId} onChange={e => setLineId(e.target.value)}
          options={lines.map((l, index) => ({ value: l.lineId, label: (index + 1) + '. ' + l.sku +
            (l.orderedQuantity == null ? '' : ' · ' + formatNumber(l.orderedQuantity, 3) + ' thùng') }))} />
      </label>}
    </div>
    {run.failure && <Callout tone="danger">{run.failure}</Callout>}
  </div>;
  const overview = <RunOverview run={run} />;
  if (!audit || !line) return <>{inputs}{overview}<Callout tone="warn">
    Chưa có dữ liệu từng bước cho lần phân bổ này. Hệ thống chỉ hiển thị thông tin đã lưu của đúng lần chạy.
  </Callout></>;

  return <RunTrace steps={[
    { title: 'Đợt xử lý', description: 'Xác định thời điểm xử lý đơn và kết quả của lần chạy đang xem.', content: overview },
    { title: 'Nhu cầu', description: 'Đọc số thùng cần giao, điều kiện vận chuyển và mức hạn dùng tối thiểu tại thời điểm nhận hàng.',
      content: <LineInputs audit={audit} line={line} /> },
    { title: 'Lọc lô', description: 'Kiểm tra lần lượt số lượng khả dụng, tuyến đường, hạn giao và hạn dùng còn lại của từng lô.',
      content: <BatchChecks key={line.lineId} line={line} radius={audit.weights.maximumDistanceMeters} /> },
    { title: 'Chấm điểm', description: 'So sánh các lô đạt điều kiện ở từng lượt. Giá và chiết khấu chỉ được tính sau khi chọn lô.',
      content: <AllocationScores key={line.lineId} scores={line.scores} weights={audit.weights} /> },
    { title: 'Kết quả', description: 'Đối chiếu lượng đã chọn thử với phương án cuối cùng và giá sau chiết khấu.',
      content: <LineResults run={run} audit={audit} line={line} /> },
  ]}>{inputs}</RunTrace>;
}

function RunOverview({ run }: { run: AllocationAttemptTrace }) {
  const batch = run.batchOrders ?? [];
  return <>
    <Card title={run.cutoffAt ? 'Phân bổ theo đợt' : 'Phân bổ theo đơn'}>
      <Fields cols={3} items={[
        { label: 'Hệ thống nhận đơn', value: formatDateTime(run.serverReceivedAt) },
        { label: 'Vào hàng đợi', value: run.audit?.queuedAt ? formatDateTime(run.audit.queuedAt) : '—' },
        { label: 'Giờ chốt', value: formatDateTime(run.cutoffAt) },
        { label: 'Bắt đầu', value: formatDateTime(run.startedAt) },
        { label: 'Kết thúc', value: formatDateTime(run.completedAt) },
        { label: 'Duyệt báo giá', value: formatDateTime(run.approvedAt) },
      ]} />
      <div className="muted small">Thời gian hiển thị theo giờ Việt Nam.</div>
    </Card>
    {run.cutoffAt && <Card title={'Các lần phân bổ cùng giờ chốt (' + batch.length + ')'}>
      <div className="stack-sm">
        <div>Đơn vào hàng đợi trước được xét trước. Khi trùng thời điểm, hệ thống xét theo mã định danh đơn tăng dần. Bảng dưới xếp theo thời điểm bắt đầu thực tế.</div>
        <SimpleTable compact rows={batch} paginate={batch.length > 10} columns={[
          { header: 'Yêu cầu', cell: row => row.runId === run.runId ? <strong className="text-primary">{row.requestCode} · Đang xem</strong>
            : <Link to={allocationTracePath(row.runId)}>{row.requestCode}</Link> },
          { header: 'Bắt đầu', cell: row => formatDateTime(row.startedAt) },
          { header: 'Kết quả', cell: row => statuses[row.status] ?? row.status },
        ]} />
      </div>
    </Card>}
  </>;
}
