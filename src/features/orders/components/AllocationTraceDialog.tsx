import { useState } from 'react';
import { Callout, Modal, SimpleTable, Tabs } from '@/shared/ui';
import { formatDateTime, formatHours, formatMoney, formatNumber, formatPercent } from '@/shared/lib';
import type { OrderDetail, OrderLineMlor, TraceCandidate, TraceReason, TraceStage } from '../types';
import './AllocationTraceDialog.css';

const MLOR_SOURCE = {
  Sku: 'SKU riêng của nhà bán lẻ',
  Category: 'danh mục của nhà bán lẻ',
  CategoryDefault: 'mặc định danh mục',
  Default: 'mặc định hệ thống',
} satisfies Record<OrderLineMlor['sourceScope'], string>;

const FILTER_STAGE = {
  Pool: { label: 'Tồn khả dụng', order: 0 },
  Distance: { label: 'Tuyến giao và khoảng cách', order: 1 },
  Delivery: { label: 'Giao hàng và HSD', order: 2 },
} satisfies Record<TraceStage, { label: string; order: number }>;

const FILTER_REASON = {
  Eligible: 'Đủ điều kiện',
  NoRemainingQuantity: 'Hết tồn khả dụng',
  RouteUnavailable: 'Không có tuyến giao',
  OutsideServiceRadius: 'Ngoài bán kính phục vụ',
  ArrivesAfterDeadline: 'Đến sau hạn giao',
  BelowMlor: 'HSD dưới ngưỡng',
} satisfies Record<TraceReason, string>;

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

function BatchIdentity({ batchCode, warehouseCode }: { batchCode: string; warehouseCode: string }) {
  return <span className="allocation-batch"><strong>{warehouseCode}</strong><span>{batchCode}</span></span>;
}

/** Shows the committed allocation before the recorded filter and ranking details. */
export function AllocationTraceDialog({ order, open, onClose }: {
  order: OrderDetail;
  open: boolean;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const lineIndex = Math.min(idx, Math.max(order.lines.length - 1, 0));
  const line = order.lines[lineIndex];
  const fragments = line ? [...line.allocationFragments].sort((a, b) => a.sequence - b.sequence) : [];
  const allocated = fragments.reduce((sum, fragment) => sum + fragment.quantity, 0);
  const audit = order.allocationAudit?.lines.find(item => item.lineId === line?.id);
  const weights = order.allocationAudit?.weights;
  const filters = audit ? latestCandidateFilters(audit.filters) : [];
  const eligible = filters.filter(item => item.stage === 'Delivery' && item.passed).length;
  const rejected = filters.filter(item => !item.passed).length;
  const incomplete = filters.length - eligible - rejected;
  const requiredHoursByBatch = new Map(filters.map(item => [item.batchId, item.requiredShelfLifeHours]));

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={1080}
      wide
      title={`Giải thích phân bổ · ${order.orderCode}`}
      subtitle={order.allocationRunCode
        ? `${order.allocationRunCode} · ${formatDateTime(order.officialPricedAt)}`
        : 'Đơn chưa có kết quả phân bổ'}
    >
      <div className="allocation-trace-content">
        {order.lines.length > 1 && <Tabs
          variant="pills"
          value={String(lineIndex)}
          onChange={(key) => setIdx(Number(key))}
          items={order.lines.map((item, index) => ({ key: String(index), label: `${item.sku} × ${formatNumber(item.quantity)}` }))}
        />}

        {line ? <div className="allocation-trace-line" key={line.id}>
          <section className="allocation-result" aria-label="Kết quả phân bổ">
            <header className="allocation-result-header">
              <div>
                <h3>Kết quả phân bổ</h3>
                <p>{line.sku}{line.productName && ` · ${line.productName}`}</p>
              </div>
              <span className={`allocation-result-count${fragments.length > 0 && allocated >= line.quantity ? ' is-complete' : ''}`}>
                Đã cấp <strong>{formatNumber(allocated, 3)} / {formatNumber(line.quantity, 3)} thùng</strong>
              </span>
            </header>
            <p className="allocation-policy">
              HSD tối thiểu khi nhận <strong>{formatPercent(line.mlor.minimumLifeRatio * 100, 1)}</strong>
              {line.mlor.minimumLifeHours != null && <> và <strong>{formatHours(line.mlor.minimumLifeHours)}</strong></>}
              {' · '}{MLOR_SOURCE[line.mlor.sourceScope]} (v{line.mlor.sourceVersion})
            </p>
            {fragments.length === 0 ? <Callout tone="warn">Chưa có lô được cấp cho dòng này.</Callout> : (
              <ul className="allocation-lots">
                {fragments.map(item => {
                  const requiredHours = requiredHoursByBatch.get(item.batchId);
                  return <li className="allocation-lot" key={item.allocationId}>
                    <div className="allocation-lot-top">
                      <BatchIdentity batchCode={item.batchCode} warehouseCode={item.warehouseCode} />
                      <span className="allocation-lot-price"><strong>{formatMoney(item.finalUnitPrice)}</strong><span> / thùng</span></span>
                    </div>
                    <dl className="allocation-lot-facts">
                      <div><dt>Số thùng cấp</dt><dd>{formatNumber(item.quantity, 3)}</dd></div>
                      <div><dt>Dự kiến nhận</dt><dd>{formatDateTime(item.estimatedArrivalAt)}</dd></div>
                      <div><dt>HSD còn khi nhận</dt><dd>{formatHours(item.remainingLifeHoursAtArrival)}
                        {requiredHours != null && <small>Yêu cầu {formatHours(requiredHours)}</small>}
                      </dd></div>
                      <div><dt>Khoảng cách</dt><dd>{item.distanceMeters == null ? '—' : `${formatNumber(item.distanceMeters / 1000, 1)} km`}</dd></div>
                    </dl>
                    <p className="allocation-lot-note">
                      <span>Giá sau khuyến mãi <b>{formatMoney(item.baseUnitPrice)}</b></span>
                      <span>Giảm theo HSD <b>{formatMoney(item.shelfLifeDiscountPerUnit)}</b></span>
                      <span>Điểm phân bổ <b>{formatNumber(item.weightedScore, 3)}</b></span>
                    </p>
                  </li>;
                })}
              </ul>
            )}
          </section>

          {audit ? <>
            <details className="allocation-disclosure">
              <summary>
                <strong>Lọc lô hàng</strong>
                <span>{formatNumber(eligible)} lô đủ điều kiện · {formatNumber(rejected)} lô bị loại{incomplete > 0 && ` · ${formatNumber(incomplete)} lô chưa lọc xong`}</span>
              </summary>
              <div className="allocation-disclosure-body">
                <p className="muted small">Mỗi lô hiển thị kết quả ở bước kiểm tra cuối cùng đã tới. Thời gian giao và HSD xuất hiện khi đã kiểm tra giao hàng.</p>
                <SimpleTable compact rows={filters} paginate={filters.length > 10} empty="Không có ứng viên." columns={[
                  { header: 'Kho / lô hàng', cell: item => <BatchIdentity batchCode={item.batchCode} warehouseCode={item.warehouseCode} /> },
                  { header: 'Bước lọc cuối', cell: item => FILTER_STAGE[item.stage].label },
                  { header: 'Kết quả', cell: item => <span className={item.passed && item.stage === 'Delivery' ? 'allocation-positive' : undefined}>
                    {item.passed && item.stage !== 'Delivery' ? 'Qua bước lọc' : FILTER_REASON[item.reason]}
                  </span> },
                  { header: 'Dự kiến nhận', cell: item => item.stage === 'Delivery' ? formatDateTime(item.estimatedArrivalAt) : '—' },
                  { header: 'HSD còn / yêu cầu', align: 'right', cell: item => item.stage === 'Delivery' && item.remainingShelfLifeHours != null && item.requiredShelfLifeHours != null
                    ? `${formatNumber(item.remainingShelfLifeHours, 3)} / ${formatNumber(item.requiredShelfLifeHours, 3)} giờ` : '—' },
                ]} />
              </div>
            </details>

            <details className="allocation-disclosure">
              <summary>
                <strong>Chấm điểm theo lượt</strong>
                <span>{formatNumber(new Set(audit.scores.map(item => item.iteration)).size)} lượt chấm điểm</span>
              </summary>
              <div className="allocation-disclosure-body">
                {weights && <p className="muted small">
                  Trọng số khi chạy: HSD <b>{formatPercent(weights.shelfLife * 100, 1)}</b> · Khoảng cách <b>{formatPercent(weights.distance * 100, 1)}</b>
                  {' · '}Đáp ứng <b>{formatPercent(weights.coverage * 100, 1)}</b> · Bán kính <b>{formatNumber(weights.maximumDistanceMeters / 1000, 1)} km</b>
                </p>}
                <SimpleTable compact rows={audit.scores} paginate={audit.scores.length > 10} empty="Không có điểm xếp hạng đã lưu." columns={[
                  { header: 'Lượt / hạng', cell: item => `${item.iteration} / ${item.rank}` },
                  { header: 'Kho / lô hàng', cell: item => <BatchIdentity batchCode={item.batchCode} warehouseCode={item.warehouseCode} /> },
                  { header: 'HSD', align: 'right', cell: item => formatNumber(item.shelfLifeScore, 3) },
                  { header: 'Khoảng cách', align: 'right', cell: item => formatNumber(item.distanceScore, 3) },
                  { header: 'Đáp ứng', align: 'right', cell: item => formatNumber(item.coverageScore, 3) },
                  { header: 'Tổng điểm', align: 'right', cell: item => <strong>{formatNumber(item.weightedScore, 3)}</strong> },
                  { header: 'Kết quả lượt', cell: item => item.selected
                    ? <strong className="allocation-positive">Chọn {formatNumber(item.selectedQuantity, 3)} thùng</strong> : 'Không chọn' },
                ]} />
              </div>
            </details>
          </> : <p className="allocation-audit-empty muted small">Chưa có nhật ký lọc và chấm điểm cho dòng này.</p>}
        </div> : <Callout tone="warn">Đơn chưa có dòng hàng để hiển thị.</Callout>}
      </div>
    </Modal>
  );
}
