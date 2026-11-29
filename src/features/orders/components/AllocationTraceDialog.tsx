import { useState } from 'react';
import { Callout, Chip, Modal, SimpleTable, Tabs } from '@/shared/ui';
import { formatDateTime, formatHours, formatMoney, formatNumber, formatPercent } from '@/shared/lib';
import type { OrderDetail, TraceCandidate, TraceStage } from '../types';

const MLOR_SOURCE = {
  Sku: 'SKU riêng của nhà bán lẻ',
  Category: 'danh mục của nhà bán lẻ',
  Default: 'mặc định sản phẩm',
} as const;

const FILTER_STAGE = {
  Pool: { label: 'Tồn khả dụng', order: 0 },
  Distance: { label: 'Tuyến giao và khoảng cách', order: 1 },
  Delivery: { label: 'Giao hàng và HSD', order: 2 },
} satisfies Record<TraceStage, { label: string; order: number }>;

function latestCandidateFilters(filters: TraceCandidate[]): TraceCandidate[] {
  const latest = new Map<string, TraceCandidate>();
  for (const filter of filters) {
    const previous = latest.get(filter.batchId);
    if (!previous || FILTER_STAGE[filter.stage].order > FILTER_STAGE[previous.stage].order) {
      latest.set(filter.batchId, filter);
    }
  }
  return [...latest.values()].sort((a, b) => FILTER_STAGE[b.stage].order - FILTER_STAGE[a.stage].order);
}

/** Explains the persisted real-time allocation outcome without inventing rejected candidates. */
export function AllocationTraceDialog({ order, open, onClose }: {
  order: OrderDetail;
  open: boolean;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const lineIndex = Math.min(idx, Math.max(order.lines.length - 1, 0));
  const line = order.lines[lineIndex];
  const fragments = line ? [...line.allocationFragments].sort((a, b) => a.sequence - b.sequence) : [];
  const audit = order.allocationAudit?.lines.find(item => item.lineId === line?.id);
  const reasons = { Eligible: 'Đủ điều kiện', NoRemainingQuantity: 'Hết tồn khả dụng', RouteUnavailable: 'Không có tuyến giao hợp lệ',
    OutsideServiceRadius: 'Ngoài bán kính phục vụ', ArrivesAfterDeadline: 'Đến sau hạn giao', BelowMlor: 'Không đạt yêu cầu HSD tối thiểu tại thời gian nhận dự kiến' };

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={1180}
      height={820}
      wide
      title={`Giải thích phân bổ · ${order.orderCode}`}
      subtitle={order.allocationRunCode
        ? `${order.allocationRunCode} · chạy theo thời gian thực · ${formatDateTime(order.officialPricedAt)}`
        : 'Đơn chưa có kết quả phân bổ'}
    >
      <div className="allocation-trace-content">
      {fragments.length === 0 && (
        <Callout tone="warn">Đơn chưa có lô hàng được chọn. Xem trạng thái và lý do trong lịch sử đơn.</Callout>
      )}

      <Tabs
        variant="pills"
        value={String(lineIndex)}
        onChange={(key) => setIdx(Number(key))}
        items={order.lines.map((item, index) => ({
          key: String(index),
          label: `${item.sku} × ${formatNumber(item.quantity)}`,
        }))}
      />

      {line && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14 }}>
          <section className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>B1 · Nhận đơn bán hàng và đóng băng điều kiện</h3>
            <div className="row-wrap">
              <Chip tone="info">{line.sku}</Chip>
              <span>Nhu cầu: <b>{formatNumber(line.quantity)}</b></span>
              <span>Yêu cầu HSD tối thiểu: <b>{formatPercent(line.mlor.minimumLifeRatio * 100, 1)}</b></span>
              {line.mlor.minimumLifeHours != null && <span>Tối thiểu: <b>{formatHours(line.mlor.minimumLifeHours)}</b></span>}
              <span>Nguồn: <b>{MLOR_SOURCE[line.mlor.sourceScope]}</b></span>
              <span>Phiên bản: <b>v{line.mlor.sourceVersion}</b></span>
            </div>
          </section>

          <section className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>B2 · Lọc lô hàng đủ điều kiện</h3>
            <p className="muted small">
              Hệ thống loại lô hàng hết tồn, không có tuyến giao, ngoài vùng phục vụ, đến trễ hoặc không đạt yêu cầu HSD tối thiểu.
              {' '}{audit ? 'Mỗi lô hiển thị bước lọc cuối cùng đã tới. ETA và HSD được ghi ở bước giao hàng.' : 'Đơn cũ chưa lưu trace ứng viên; bảng dưới chỉ có lô hàng đã chọn.'}
            </p>
            {audit && <SimpleTable compact rows={latestCandidateFilters(audit.filters)} empty="Không có ứng viên."
              columns={[
                { header: 'Kho / lô hàng', cell: item => `${item.warehouseCode} / ${item.batchCode}` },
                { header: 'Bước lọc cuối', cell: item => FILTER_STAGE[item.stage].label },
                { header: 'Kết quả / lý do', cell: item => <Chip tone={item.passed ? 'success' : 'danger'}>{item.passed && item.stage !== 'Delivery' ? 'Qua bước lọc' : reasons[item.reason]}</Chip> },
                { header: 'Thời gian nhận dự kiến', cell: item => item.stage === 'Delivery' ? formatDateTime(item.estimatedArrivalAt) : 'Chưa kiểm tra giao hàng' },
                { header: 'Hạn còn lại / yêu cầu', cell: item => item.stage === 'Delivery'
                  ? `${formatNumber(item.remainingShelfLifeHours, 3)} / ${formatNumber(item.requiredShelfLifeHours, 3)} giờ`
                  : 'Chưa kiểm tra HSD' },
              ]} />}
            <SimpleTable
              compact
              rows={fragments}
              empty="Không có lô hàng hợp lệ được lưu cho dòng này."
              columns={[
                { header: 'Kho / lô hàng', cell: (item) => <>{item.warehouseCode}<br /><b>{item.batchCode}</b></> },
                { header: 'Thời gian nhận dự kiến', cell: (item) => formatDateTime(item.estimatedArrivalAt) },
                { header: 'Khoảng cách', align: 'right', cell: (item) => item.distanceMeters == null ? '—' : `${formatNumber(item.distanceMeters / 1000)} km` },
                { header: 'Hạn còn lại tại thời gian nhận dự kiến', align: 'right', cell: (item) => formatHours(item.remainingLifeHoursAtArrival) },
                { header: 'Kết quả', cell: () => <Chip tone="success">Đạt điều kiện</Chip> },
              ]}
            />
          </section>

          <section className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>B3 · Kiểm tra yêu cầu HSD tối thiểu tại lúc hàng tới</h3>
            <SimpleTable
              compact
              rows={fragments}
              empty="Không có kết quả yêu cầu HSD tối thiểu."
              columns={[
                { header: 'Lô hàng', cell: (item) => item.batchCode },
                { header: 'Hạn còn lại tại thời gian nhận dự kiến', align: 'right', cell: (item) => formatHours(item.remainingLifeHoursAtArrival) },
                { header: 'Ngưỡng dòng hàng', align: 'right', cell: () => line.mlor.minimumLifeHours != null
                  ? formatHours(line.mlor.minimumLifeHours)
                  : formatPercent(line.mlor.minimumLifeRatio * 100, 1) },
                { header: 'Kết luận', cell: (item) => {
                  const passed = line.mlor.minimumLifeHours == null || item.remainingLifeHoursAtArrival >= line.mlor.minimumLifeHours;
                  return <Chip tone={passed ? 'success' : 'danger'}>{passed ? 'Đạt yêu cầu HSD tối thiểu' : 'Không đạt'}</Chip>;
                } },
              ]}
            />
          </section>

          <section className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>B4 · Xếp điểm, cấp hàng và chốt giá</h3>
            {order.allocationAudit && <p className="muted small">Trọng số lúc chạy: HSD {order.allocationAudit.weights.shelfLife}, khoảng cách {order.allocationAudit.weights.distance}, độ phủ {order.allocationAudit.weights.coverage}; bán kính {order.allocationAudit.weights.maximumDistanceMeters / 1000} km.</p>}
            {audit && <SimpleTable compact rows={audit.scores} empty="Không có ứng viên qua bước lọc."
              columns={[
                { header: 'Lượt / hạng', cell: item => `${item.iteration} / ${item.rank}` },
                { header: 'Lô hàng', cell: item => item.batchCode },
                { header: 'HSD / khoảng cách / độ phủ', cell: item => `${item.shelfLifeScore.toFixed(3)} / ${item.distanceScore.toFixed(3)} / ${item.coverageScore.toFixed(3)}` },
                { header: 'Tổng điểm', cell: item => item.weightedScore.toFixed(3) },
                { header: 'Lựa chọn', cell: item => item.selected ? `Cấp ${item.selectedQuantity}` : 'Không chọn trong lượt này' },
              ]} />}
            <SimpleTable
              compact
              rows={fragments}
              empty="Không có lượt cấp hàng."
              columns={[
                { header: 'Lượt', align: 'right', cell: (item) => item.sequence },
                { header: 'Kho / lô hàng', cell: (item) => `${item.warehouseCode} / ${item.batchCode}` },
                { header: 'Weighted score', align: 'right', cell: (item) => item.weightedScore.toFixed(3) },
                { header: 'Lượng cấp', align: 'right', cell: (item) => formatNumber(item.quantity) },
                { header: 'Giá sau KM số lượng', align: 'right', cell: (item) => formatMoney(item.baseUnitPrice) },
                { header: 'Giảm HSD / đơn vị', align: 'right', cell: (item) => `−${formatMoney(item.shelfLifeDiscountPerUnit)}` },
                { header: 'Giá cuối', align: 'right', cell: (item) => <b>{formatMoney(item.finalUnitPrice)}</b> },
              ]}
            />
          </section>
        </div>
      )}
      </div>
    </Modal>
  );
}
