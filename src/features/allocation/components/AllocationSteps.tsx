import { useState } from 'react';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/shared/lib';
import { Card, Callout, Fields, Select, SimpleTable } from '@/shared/ui';
import type { AllocationAttemptTrace, AllocationLineAudit, AllocationRunAudit, CheckedBatch } from '../allocationTraceApi';

const reasons: Record<CheckedBatch['reason'], string> = {
  Eligible: 'Đạt điều kiện', NoRemainingQuantity: 'Không còn hàng khả dụng',
  RouteUnavailable: 'Không có tuyến giao', OutsideServiceRadius: 'Vượt bán kính phục vụ',
  ArrivesAfterDeadline: 'Đến sau hạn giao', BelowMlor: 'Hạn dùng còn lại dưới ngưỡng',
};
const sources: Record<string, string> = {
  RetailerProduct: 'Nhà bán lẻ và sản phẩm', RetailerCategory: 'Nhà bán lẻ và danh mục',
  ProductDefault: 'Mặc định của sản phẩm', CategoryDefault: 'Mặc định của danh mục',
  Sku: 'Nhà bán lẻ và SKU', Category: 'Nhà bán lẻ và danh mục', Default: 'Mặc định hệ thống',
};
const n = (v?: number | null) => formatNumber(v, 3);
const qty = (v?: number | null) => v == null ? 'Chưa lưu' : n(v) + ' thùng';
const hours = (v?: number | null) => v == null ? '—' : n(v) + ' giờ';
const threshold = (line: AllocationLineAudit) => line.requiredShelfLifeHours ?? line.filters[0]?.requiredShelfLifeHours;
interface LineProps {
  audit: AllocationRunAudit;
  line: AllocationLineAudit;
}

export function LineInputs({ audit, line }: LineProps) {
  const { mlorRatio, minimumLifeHours, totalShelfLifeHours } = line;
  const ratio = mlorRatio == null ? '—' : n(mlorRatio * 100) + '%';
  const required = threshold(line);
  return <>
    <Card title={'Điều kiện giao ' + line.sku}>
      <Fields cols={3} items={[
        { label: 'Số lượng đặt', value: qty(line.orderedQuantity) },
        { label: 'Hạn giao', value: line.deliveryDeadline ? formatDate(line.deliveryDeadline) : line.orderedQuantity == null ? 'Chưa lưu' : 'Không giới hạn ngày' },
        { label: 'Bán kính phục vụ', value: n(audit.weights.maximumDistanceMeters) + ' m' },
        { label: 'Tổng hạn dùng', value: hours(totalShelfLifeHours) },
        { label: 'Tỷ lệ còn lại tối thiểu (MLOR)', value: ratio },
        { label: 'Nguồn quy định', value: line.mlorSource ? sources[line.mlorSource] ?? line.mlorSource : '—' },
      ]} />
    </Card>
    <Card title="Hạn dùng tối thiểu lúc giao">
      <div className="stack-sm">
        <div>Hệ thống lấy ngưỡng cao hơn giữa số giờ tính theo tỷ lệ và số giờ tối thiểu được quy định trực tiếp.</div>
        {mlorRatio != null && totalShelfLifeHours != null && required != null
          ? <strong className="text-primary">max({hours(totalShelfLifeHours)} × {ratio}, {hours(minimumLifeHours ?? 0)}) = {hours(required)}</strong>
          : required != null ? <strong>Ngưỡng đã lưu là {hours(required)}. Lần chạy này thiếu dữ liệu để giải thích từng thành phần.</strong>
            : <span className="muted">Chưa có ngưỡng được ghi nhận cho dòng này.</span>}
        <div>Hạn dùng còn lại được tính từ giờ giao dự kiến tới thời điểm hết hạn. Lô vừa đủ ngưỡng vẫn được xét.</div>
      </div>
    </Card>
  </>;
}

export function BatchChecks({ line, radius }: { line: AllocationLineAudit; radius: number }) {
  const [filter, setFilter] = useState('all');
  const batches = [...(line.excluded ?? []), ...line.filters];
  const passed = batches.filter(b => b.passed).length;
  const visible = filter === 'all' ? batches : batches.filter(b => b.passed === (filter === 'pass'));

  return <Card title={'Kiểm tra lô · ' + line.sku}>
    <div className="stack">
      {line.excluded == null && <Callout tone="warn">Lần chạy này chỉ lưu các lô đến bước kiểm tra giao hàng. Không có danh sách lô bị loại do tồn kho hoặc tuyến đường.</Callout>}
      <div className="row-wrap">
        <div className="spacer">
          <strong>Bán kính {n(radius)} m · Ngưỡng {hours(threshold(line))}</strong>
          {line.deliveryDeadline && <div>Giao chậm nhất ngày {formatDate(line.deliveryDeadline)}</div>}
        </div>
        <label className="strong">Kết quả kiểm tra
          <Select aria-label="Kết quả kiểm tra" value={filter} onChange={e => setFilter(e.target.value)} options={[
            { value: 'all', label: 'Tất cả lô đã lưu (' + batches.length + ')' },
            { value: 'pass', label: 'Đạt (' + passed + ')' },
            { value: 'fail', label: 'Bị loại (' + (batches.length - passed) + ')' },
          ]} />
        </label>
      </div>
      <SimpleTable compact rows={visible} paginate={visible.length > 10} resetPageKey={filter} empty="Không có lô trong nhóm này." columns={[
        { header: 'Kho / Lô', cell: b => <><strong>{b.batchCode}</strong><div className="muted">{b.warehouseCode}</div></> },
        { header: 'Khả dụng (thùng)', align: 'right', cell: b => n(b.availableQuantity) },
        { header: 'Khoảng cách (m)', align: 'right', cell: b => n(b.distanceMeters) },
        { header: 'Dự kiến giao', cell: b => formatDateTime(b.estimatedArrivalAt) },
        { header: 'Hết hạn lúc', cell: b => formatDateTime(b.expiresAt) },
        { header: 'Còn lại khi giao', cell: b => {
          const required = b.requiredShelfLifeHours ?? threshold(line);
          return b.remainingShelfLifeHours == null || required == null ? '—'
            : <>{hours(b.remainingShelfLifeHours)} {b.remainingShelfLifeHours >= required ? '≥' : '<'} {hours(required)}</>;
        } },
        { header: 'Kết luận', cell: b => <strong className={b.passed ? 'text-primary' : 'text-warn'}>{reasons[b.reason] ?? b.reason}</strong> },
      ]} />
      <div className="muted small">Mỗi dòng dừng ở điều kiện đầu tiên không đạt. Dấu “—” biểu thị thông tin chưa được tính hoặc chưa được lưu.</div>
    </div>
  </Card>;
}

export function LineResults({ run, line, audit }: LineProps & { run: AllocationAttemptTrace }) {
  const selected = line.scores.filter(s => s.selected);
  const prices = audit.allocations?.filter(a => a.lineId === line.lineId);
  const failedLine = audit.lines.find(l => (l.shortageQuantity ?? 0) > 0);
  const success = run.status === 'Succeeded';
  const total = prices?.reduce((sum, p) => sum + p.netAmount, 0);
  return <>
    <Card title={'Đối chiếu kết quả · ' + line.sku}>
      <div className="stack">
        <Fields cols={3} items={[
          { label: 'Đặt hàng', value: qty(line.orderedQuantity) },
          { label: 'Tổng đã chọn thử', value: selected.length || line.orderedQuantity != null
            ? qty(selected.reduce((sum, s) => sum + s.selectedQuantity, 0)) : 'Chưa lưu' },
          { label: 'Phân bổ cuối cùng', value: qty(prices?.reduce((sum, p) => sum + p.quantity, 0)) },
        ]} />
        {run.status === 'OutOfStock' && <Callout tone="warn">
          {failedLine && <strong>{failedLine.sku} thiếu {qty(failedLine.shortageQuantity)}. </strong>}
          Phải đủ mọi dòng của đơn. Hệ thống dừng ở dòng thiếu hàng, hủy toàn bộ lựa chọn thử và chưa tính giá.
        </Callout>}
        {success && <Callout tone="ok">{run.cutoffAt
          ? run.approvedAt ? 'Phương án đã được duyệt để gửi báo giá lúc ' + formatDateTime(run.approvedAt) + '.'
            : 'Phương án dùng để đề xuất báo giá. Lần chạy này chưa ghi nhận duyệt.'
          : 'Tồn kho đã được giữ theo các lô phân bổ tại thời điểm chạy.'}</Callout>}
        {prices == null && <Callout tone="warn">Lần chạy này chưa lưu chi tiết phân bổ và giá cuối cùng theo lô. Chỉ có thể đối chiếu các lựa chọn thử đã ghi nhận.</Callout>}
        {selected.length > 0 && <SimpleTable compact rows={selected} paginate={selected.length > 10} resetPageKey={line.lineId} columns={[
          { header: 'Lượt', cell: s => s.iteration },
          { header: 'Kho', cell: s => s.warehouseCode },
          { header: 'Lô', cell: s => s.batchCode },
          { header: 'Cần trước lượt', align: 'right', cell: s => qty(s.remainingDemand) },
          { header: 'Chọn thử', align: 'right', cell: s => qty(s.selectedQuantity) },
          { header: 'Còn thiếu', align: 'right', cell: s => qty(s.remainingDemand - s.selectedQuantity) },
        ]} />}
      </div>
    </Card>
    {prices && prices.length > 0 && <Card title="Tính giá sau khi chọn lô">
      <div className="stack-sm">
        <div>{audit.lockedPricing ? 'Áp dụng giá đã chốt theo lịch giao.' : 'Áp dụng khuyến mãi rồi tính giảm giá theo hạn dùng của lô.'}</div>
        <SimpleTable compact rows={prices} paginate={prices.length > 10} resetPageKey={line.lineId} columns={[
          { header: 'Lô', cell: p => <><strong>{p.batchCode}</strong><div>{p.warehouseCode}</div></> },
          { header: 'Thùng', align: 'right', cell: p => n(p.quantity) },
          { header: 'Giá gốc / thùng', align: 'right', cell: p => formatMoney(p.unitPrice) },
          { header: 'Sau KM / thùng', align: 'right', cell: p => n(p.postPromotionUnitPrice) + ' VND' },
          { header: 'Giảm HSD / thùng', align: 'right', cell: p => n(p.shelfLifeDiscountPerUnit) + ' VND' },
          { header: 'Thành tiền', align: 'right', cell: p => <strong>{formatMoney(p.netAmount)}</strong> },
        ]} />
        <div className="right">{formatMoney(prices.reduce((sum, p) => sum + p.grossAmount, 0))} − {formatMoney(prices.reduce((sum, p) => sum + p.discountAmount, 0))} = <strong>{formatMoney(total)}</strong> cho {line.sku}</div>
        <strong className="right text-primary">Tổng cả đơn {formatMoney(audit.allocations?.reduce((sum, p) => sum + p.netAmount, 0))}</strong>
      </div>
    </Card>}
  </>;
}
