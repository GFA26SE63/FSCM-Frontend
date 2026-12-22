import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation, hasScreen } from '@/shared/auth/permissions';
import { Link, useLocation, useNavigate, useParams } from '@/shared/router/compat';
import { formatCases, formatDate, formatDateTime, formatNumber, formatPercent } from '@/shared/lib';
import { Callout, Chip, Fields, FormField, PageHeader, QueryState, Select, SimpleTable } from '@/shared/ui';
import { RunTrace } from '@/shared/ui/RunTrace';
import { deliveryPlanApi } from '@/features/orders/delivery-waves/api';
import { AllocationScores } from '../components/AllocationScores';
import {
  blockedSource, deliveryTimeline, getDeliveryTrace, proposedWaves, sourceLabel, sourceName, totalFrom,
  type DeliveryTrace, type DeliveryTraceSource,
} from '../deliveryTrace';
import './deliveryTrace.css';

export function DeliveryTracePage() {
  const { user } = useAuth();
  const { orderId } = useParams<{ orderId: string }>();
  const { pathname, search } = useLocation();
  const runId = new URLSearchParams(search).get('runId');
  const allowed = hasOperation(user, 'api:DeliveryPlanning.Trace');
  const query = useQuery({
    queryKey: ['delivery-trace', orderId, runId],
    queryFn: ({ signal }) => getDeliveryTrace(orderId, runId, signal),
    enabled: allowed,
    retry: false,
  });
  return <>
    <PageHeader title="Các bước lập lịch giao SO" back="/allocation"
      subtitle={query.data && `${query.data.orderCode} · Lịch phiên bản ${query.data.version} · ${formatDateTime(query.data.plannedAt)} (giờ Việt Nam)`}
      actions={hasScreen(user, 'orders') && <Link to={`/orders/${orderId}`}>Mở SO hiện tại</Link>} />
    {!allowed ? <Callout tone="warn">Bạn chưa có quyền xem các bước lập lịch giao.</Callout>
      : <QueryState query={query}>{trace => {
        if (trace) return <TraceSteps trace={trace} />;
        if (runId) return <Callout tone="warn">Không tìm thấy lần lập lịch này. <Link to={pathname}>Xem lần gần nhất</Link></Callout>;
        return <>
          <Callout tone="warn">SO này chưa có dữ liệu từng bước. Không thể xác định các lô đã so sánh hay điểm số tại lần lập lịch trước.</Callout>
          {hasOperation(user, 'api:DeliveryPlans.Get') && <CurrentPlan orderId={orderId} />}
        </>;
      }}</QueryState>}
  </>;
}

function TraceSteps({ trace }: { trace: DeliveryTrace }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [product, setProduct] = useState('');
  const line = trace.demand.find(d => d.productId === product) ?? trace.demand[0];
  const parts = trace.deliveries.filter(p => p.productId === line?.productId);
  const sources = trace.sources.filter(s => s.productId === line?.productId);
  const selections = trace.selections.filter(s => s.productId === line?.productId);
  const changeRun = (runId: string) => {
    const params = new URLSearchParams(search);
    params.set('runId', runId);
    navigate(`${pathname}?${params}`);
  };
  const controls = <div className="delivery-trace-controls">
    <FormField label="Lần lập lịch">
      <Select value={trace.runId} onChange={event => changeRun(event.target.value)}
        options={trace.attempts.map(a => ({ value: a.runId, label: `Bản ${a.version} · ${formatDateTime(a.plannedAt)}` }))} />
    </FormField>
    {line && <FormField label="SKU cần kiểm tra">
      <Select value={line.productId} onChange={event => setProduct(event.target.value)}
        options={trace.demand.map(d => ({ value: d.productId, label: `${d.sku} · ${formatCases(d.quantity)}` }))} />
    </FormField>}
    {line && <div className="row-wrap" role="status">
      <Chip tone="ok">Tồn kho {formatCases(totalFrom(parts, 'Inventory'))}</Chip>
      <Chip tone="info">Sản xuất {formatCases(totalFrom(parts, 'Production'))}</Chip>
      <Chip tone={totalFrom(parts, 'Unscheduled') ? 'warn' : 'neutral'}>Chưa có lịch {formatCases(totalFrom(parts, 'Unscheduled'))}</Chip>
    </div>}
  </div>;
  if (!line) return <>{controls}<Callout>Không còn SKU cần lập lịch trong lần chạy này.</Callout></>;
  const minHours = Math.max(line.shelfLifeHours * line.minimumLifeRatio, line.minimumLifeHours ?? 0);
  const inventory = sources.filter(s => s.kind === 'Inventory');
  const eligible = inventory.reduce((count, s) => count + (blockedSource(s, trace.notBeforeDate) ? 0 : s.availableQuantity), 0);
  const { rows: allocations, remaining } = deliveryTimeline(line.quantity, parts, sources);
  const sourceDecision = (source: DeliveryTraceSource) => {
    const used = parts.reduce((total, p) => total + (p.sourceKey === source.key ? p.quantity : 0), 0);
    if (used > 0) return <Chip tone="ok">Dùng {formatCases(used)}</Chip>;
    return blockedSource(source, trace.manualPreserved ? null : trace.notBeforeDate) ?? 'Không dùng';
  };

  return <RunTrace steps={[
    {
      title: 'Xếp hàng SO',
      description: 'Hệ thống ưu tiên thời điểm máy chủ nhận SO. Nếu trùng thời điểm, hệ thống so mã đơn rồi đến mã định danh.',
      content: <div className="delivery-trace-step">
        <Fields cols={3} items={[
          { label: 'Thứ tự trong lần chạy', value: `${trace.priorityRank} / ${trace.orderCount} SO` },
          { label: 'Nhận đơn', value: formatDateTime(trace.receivedAt) },
          { label: 'Giờ chốt của SO', value: formatDateTime(trace.cutoffAt) },
          { label: 'Phạm vi xử lý', value: trace.manualRun ? 'Tất cả SO xếp hàng, kể cả trước giờ chốt' : 'SO đến hạn và lịch đang được rà soát' },
          { label: 'Ngày giao sớm nhất khi tự xếp', value: formatDate(trace.notBeforeDate) },
          { label: 'Nhu cầu cần lập lịch', value: `${line.sku} · ${formatCases(line.quantity)}` },
        ]} />
        <Callout>
          Hệ thống lấy số lượng trên SO, trừ phần đã xử lý qua đơn giao hàng (DO), phần đã hủy và phần đề xuất hủy. Chỉ phần còn dương được đưa vào lập lịch.
          {line.balance && <div className="strong">
            {formatNumber(line.balance.ordered)} đặt − {formatNumber(line.balance.consumed)} qua DO − {formatNumber(line.balance.cancelled)} đã hủy − {formatNumber(line.balance.proposedCancellation)} đề xuất hủy = {formatCases(line.quantity)} cần lập lịch
          </div>}
        </Callout>
        {trace.manualPreserved && <Callout tone="warn">Phương án giữ lại các đợt đã chỉnh tay. Hệ thống kiểm tra nguồn theo kho và ngày đã chọn trước khi xếp phần còn lại.</Callout>}
        <p className="muted">Chỉ những lần tạo hoặc thay đổi phương án mới được lưu. Lịch trên SO có thể đã thay đổi sau lần này.</p>
      </div>,
    },
    {
      title: 'Trừ lượng đã giữ',
      description: 'Từ các lô và lịch sản xuất đã qua kiểm tra ban đầu, hệ thống trừ lượng đã cam kết và phần các SO trước vừa lấy từ cùng nguồn.',
      content: <div className="delivery-trace-step">
        <SimpleTable rows={sources} resetPageKey={line.productId} empty="Không có nguồn nào qua bước kiểm tra ban đầu." columns={[
          { header: 'Nguồn / Kho', cell: s => <><strong>{sourceName(s)}</strong><div className="muted">{s.warehouseCode ?? s.warehouseId}</div></> },
          { header: 'Ban đầu', align: 'right', cell: s => formatNumber(s.quantity, 3) },
          { header: 'Đã giữ', align: 'right', cell: s => formatNumber(s.quantity - s.availableQuantity, 3) },
          { header: 'Còn (thùng)', align: 'right', cell: s => <strong>{formatNumber(s.availableQuantity, 3)}</strong> },
          { header: 'Ngày đến', cell: s => formatDate(s.availableDate) },
          { header: 'Đủ hạn đến', cell: s => formatDate(s.usableThroughDate) },
          { header: 'Kết quả', cell: sourceDecision },
        ]} />
        <p className="muted">Lô tồn kho cần có tuyến giao phù hợp, đủ hạn sử dụng và nằm trong phạm vi {formatNumber(trace.weights.maximumDistanceMeters)} m. Nguồn sản xuất phải đã công bố, còn hàng dự kiến và có tuyến giao. Bảng chỉ gồm nguồn đã qua các kiểm tra ban đầu.</p>
      </div>,
    },
    {
      title: 'Chấm điểm lô',
      description: 'Hệ thống lấy ngưỡng hạn sử dụng còn lại cao hơn giữa yêu cầu theo tỷ lệ và số giờ tối thiểu, sau đó xếp hạng các lô tồn kho đủ điều kiện.',
      content: <div className="delivery-trace-step">
        <Callout tone="neutral">Hạn sử dụng còn lại tối thiểu của {line.sku} = max({formatNumber(line.shelfLifeHours)} giờ × {formatPercent(line.minimumLifeRatio * 100, 4)}, {formatNumber(line.minimumLifeHours ?? 0)} giờ) = <strong>{formatNumber(minHours, 4)} giờ</strong>.</Callout>
        {inventory.length > 0 && <SimpleTable rows={inventory} resetPageKey={line.productId} paginate={inventory.length > 10} columns={[
          { header: 'Mã lô', cell: s => sourceName(s) },
          { header: 'Kho', cell: s => s.warehouseCode ?? s.warehouseId },
          { header: 'Khoảng cách', cell: s => s.distanceMeters == null ? '—' : `${formatNumber(s.distanceMeters, 1)} m` },
          { header: 'Dự kiến đến', cell: s => formatDateTime(s.estimatedArrivalAt) },
          { header: 'Hạn còn khi đến', cell: s => s.expiresAt && s.estimatedArrivalAt
            ? `${formatNumber((Date.parse(s.expiresAt) - Date.parse(s.estimatedArrivalAt)) / 3_600_000, 2)} giờ` : '—' },
          { header: 'Ngày giao cuối đủ hạn', cell: s => formatDate(s.usableThroughDate) },
          { header: 'Còn để xét', cell: s => blockedSource(s, trace.manualPreserved ? null : trace.notBeforeDate) ?? formatCases(s.availableQuantity) },
        ]} />}
        {!trace.manualPreserved && selections.length === 1 && <p>
          SO cần <strong>{formatCases(line.quantity)}</strong>. Kho còn <strong>{formatCases(eligible)}</strong> đủ điều kiện.
          Hệ thống lấy số nhỏ hơn để chấm điểm lô cho <strong>{formatCases(selections[0].quantity)}</strong>.
          Số còn thiếu ở mỗi lượt chỉ tính trong phần xét từ tồn kho.
        </p>}
        {selections.length === 0 && <p>Không có lượt chấm điểm lô tồn kho được ghi nhận cho SKU này.</p>}
        {selections.map((selection, i) => <div className="delivery-trace-step" key={`${line.productId}-${i}`}>
          <h3 className="sec">Chọn từ tồn kho · {formatCases(selection.quantity)}{selections.length > 1 && ` · Nhóm ${i + 1}`}</h3>
          <AllocationScores weights={trace.weights} scores={selection.scores} />
        </div>)}
      </div>,
    },
    {
      title: 'Ghép nguồn',
      description: 'Hệ thống ghép lô đã chọn với nguồn sản xuất theo ngày đến sớm nhất. Cùng ngày thì ưu tiên tồn kho, sau đó xét thứ tự chọn lô rồi mã nguồn.',
      content: <div className="delivery-trace-step">
        <p>Hệ thống tự xếp từ {formatDate(trace.notBeforeDate)}. Mỗi lần lấy số nhỏ hơn giữa lượng có thể cấp và lượng còn cần. Nguồn sản xuất đến sớm hơn có thể thay thế lô đã chọn ở bước chấm điểm.</p>
        {trace.manualPreserved && <Callout tone="warn">Thứ tự dưới đây tính cả các đợt được giữ theo kho và ngày đã chỉnh tay.</Callout>}
        <SimpleTable rows={allocations} resetPageKey={line.productId} columns={[
          { header: 'Nguồn', cell: p => p.source ? sourceName(p.source) : sourceLabel[p.sourceKind] },
          { header: 'Kho', cell: p => p.source?.warehouseCode ?? p.source?.warehouseId ?? '—' },
          { header: 'Ngày đến', cell: p => formatDate(p.source?.availableDate) },
          { header: 'Ngày giao', cell: p => formatDate(p.deliveryDate) },
          { header: 'Cần trước bước', align: 'right', cell: p => formatCases(p.before) },
          { header: 'Xếp giao', align: 'right', cell: p => formatCases(p.sourceKind === 'Unscheduled' ? 0 : p.quantity) },
          { header: 'Còn cần', align: 'right', cell: p => <strong>{formatCases(p.remaining)}</strong> },
        ]} />
      </div>,
    },
    {
      title: 'Kết quả',
      description: 'Các phần có cùng kho, ngày giao và loại nguồn được gom thành đợt. Đợt đã chỉnh tay được giữ thành nhóm riêng nếu vẫn đáp ứng được.',
      content: <div className="delivery-trace-step">
        <Callout tone={remaining > 0 ? 'warn' : 'ok'}>
          {line.sku} · Đã xếp {formatCases(line.quantity - remaining)} trên {formatCases(line.quantity)}.
          {remaining > 0 && ` Còn ${formatCases(remaining)} chưa có lịch giao.`}
        </Callout>
        <h3 className="sec">Đợt giao đề xuất cho toàn SO</h3>
        <SimpleTable rows={proposedWaves(trace)} empty="Không có đợt nào xếp được ngày giao." columns={[
          { header: 'Ngày giao', cell: w => formatDate(w.date) },
          { header: 'Kho', cell: w => w.warehouse },
          { header: 'Cách ghép', cell: w => w.source },
          { header: 'SKU trong đợt', cell: w => w.items.map(item => <div key={item.sku}>{item.sku} · {formatCases(item.quantity)}</div>) },
          { header: 'Tổng', align: 'right', cell: w => <strong>{formatCases(w.total)}</strong> },
        ]} />
        <h3 className="sec">Đối chiếu toàn bộ SO trong lần chạy</h3>
        <SimpleTable rows={trace.demand.map(d => ({ ...d, parts: trace.deliveries.filter(p => p.productId === d.productId) }))} columns={[
          { header: 'SKU', cell: d => <strong>{d.sku}</strong> },
          { header: 'Cần lập lịch', align: 'right', cell: d => formatCases(d.quantity) },
          { header: 'Tồn kho', align: 'right', cell: d => formatCases(totalFrom(d.parts, 'Inventory')) },
          { header: 'Sản xuất', align: 'right', cell: d => formatCases(totalFrom(d.parts, 'Production')) },
          { header: 'Chưa có lịch', align: 'right', cell: d => formatCases(totalFrom(d.parts, 'Unscheduled')) },
        ]} />
      </div>,
    },
  ]}>{controls}</RunTrace>;
}

function CurrentPlan({ orderId }: { orderId: string }) {
  const query = useQuery({ queryKey: ['delivery-plan', orderId], queryFn: () => deliveryPlanApi.get(orderId) });
  return <QueryState query={query}>{plan => <div className="delivery-trace-step">
    <h2 className="sec">Lịch hiện tại · Bản {plan.version}</h2>
    <SimpleTable rows={plan.waves.filter(w => w.status !== 'Cancelled').flatMap(w => w.lines.map(line => ({ wave: w, line })))}
      empty="Hiện chưa có đợt giao." columns={[
        { header: 'Đợt', cell: r => r.wave.sequence },
        { header: 'Ngày giao', cell: r => formatDate(r.wave.deliveryDate) },
        { header: 'Kho', cell: r => r.wave.warehouseCode ?? '—' },
        { header: 'SKU', cell: r => r.line.sku },
        { header: 'Nguồn', cell: r => sourceLabel[r.line.sourceKind] },
        { header: 'Số lượng', align: 'right', cell: r => formatCases(r.line.quantity) },
      ]} />
  </div>}</QueryState>;
}
