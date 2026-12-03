import { useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchInventoryBalances, type BatchBalance } from '@/features/batches/batchesGraphql';
import { Button, Callout, Modal, SimpleTable, Tabs, type SimpleColumn } from '@/shared/ui';
import { formatDateTime, formatHours, formatMoney, formatNumber, formatPercent } from '@/shared/lib';
import type { OrderDetail, OrderLineMlor, TraceCandidate } from '../types';
import './AllocationTraceDialog.css';

const MLOR_SOURCE = {
  Sku: 'SKU riêng của nhà bán lẻ',
  Category: 'danh mục của nhà bán lẻ',
  CategoryDefault: 'mặc định danh mục',
  Default: 'mặc định hệ thống',
} satisfies Record<OrderLineMlor['sourceScope'], string>;

const FILTER_REASON: Partial<Record<TraceCandidate['reason'], string>> = {
  Eligible: 'Đủ điều kiện',
  ArrivesAfterDeadline: 'Đến sau hạn giao',
  BelowMlor: 'HSD dưới ngưỡng',
};

function ScoreCell({ score, calculation }: { score: number; calculation?: string }) {
  return <div className="allocation-score">
    <strong>{formatNumber(score, 3)}</strong>
    {calculation && <small>{calculation} → {formatNumber(score, 6)}</small>}
  </div>;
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
  const formulaDialog = useRef<HTMLDialogElement>(null);
  const formulaTitleId = useId();
  const lineIndex = Math.min(idx, Math.max(order.lines.length - 1, 0));
  const line = order.lines[lineIndex];
  const fragments = line ? [...line.allocationFragments].sort((a, b) => a.sequence - b.sequence) : [];
  const allocated = fragments.reduce((sum, fragment) => sum + fragment.quantity, 0);
  const audit = order.allocationAudit?.lines.find(item => item.lineId === line?.id);
  const weights = order.allocationAudit?.weights;
  const filters = audit?.filters.filter(item => item.stage === 'Delivery') ?? [];
  const eligible = filters.filter(item => item.passed).length;
  const rejected = filters.length - eligible;
  const filterByBatch = new Map(filters.map(item => [item.batchId, item]));
  const scores = audit?.scores ?? [];
  const missingBatchIds = [...new Set([...filters, ...scores]
    .map(item => item.batchId)
    .filter(id => filterByBatch.get(id)?.availableQuantity == null))].sort();
  const { data: liveBalances, isFetching } = useQuery({
    queryKey: ['order-allocation', 'current-lot-stock', missingBatchIds],
    enabled: open && missingBatchIds.length > 0,
    queryFn: async () => {
      const balances = new Map<string, BatchBalance>();
      for (let start = 0; start < missingBatchIds.length; start += 100) {
        const page = await fetchInventoryBalances(missingBatchIds.slice(start, start + 100));
        page.forEach((balance, batchId) => balances.set(batchId, balance));
      }
      return balances;
    },
    staleTime: 15_000,
  });
  const quantityColumn: SimpleColumn<{ batchId: string }> = {
    header: 'Tồn theo lô (thùng)',
    align: 'right',
    cell: item => {
      const snapshot = filterByBatch.get(item.batchId)?.availableQuantity;
      const onHand = liveBalances?.get(item.batchId)?.onHandQuantity;
      const quantity = snapshot ?? onHand;
      return quantity == null
        ? <span className="muted">{isFetching ? 'Đang tải…' : 'Không có số liệu'}</span>
        : <div className="allocation-score">
          <strong>{formatNumber(quantity, 3)}</strong>
          <small>{snapshot == null ? 'Hiện có trong kho' : 'Khả dụng lúc phân bổ'}</small>
        </div>;
    },
  };
  const fragmentByBatch = new Map(fragments.map(item => [item.batchId, item]));
  const totalHours = audit?.totalShelfLifeHours;
  const maxDistance = weights?.maximumDistanceMeters;
  const number = (value: number) => formatNumber(value, 6);
  const incompleteScores = scores.some(item => {
    const candidate = filterByBatch.get(item.batchId);
    return totalHours == null || candidate?.remainingShelfLifeHours == null ||
      candidate.requiredShelfLifeHours == null || candidate.availableQuantity == null ||
      (candidate.distanceMeters ?? fragmentByBatch.get(item.batchId)?.distanceMeters) == null || maxDistance == null;
  });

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
                  const requiredHours = filterByBatch.get(item.batchId)?.requiredShelfLifeHours;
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
                <span>{formatNumber(eligible)} lô đủ điều kiện · {formatNumber(rejected)} lô bị loại</span>
              </summary>
              <div className="allocation-disclosure-body">
                <p className="muted small">Các lô còn tồn ở kho giao được cho nhà bán lẻ được kiểm tra hạn giao và HSD khi nhận.</p>
                {missingBatchIds.length > 0 && <p className="muted small">
                  Lô thiếu số tồn lúc phân bổ hiển thị số thùng hiện có trong kho.
                </p>}
                <SimpleTable compact rows={filters} paginate={filters.length > 10} empty="Không có ứng viên." columns={[
                  { header: 'Kho / lô hàng', cell: item => <BatchIdentity batchCode={item.batchCode} warehouseCode={item.warehouseCode} /> },
                  quantityColumn,
                  { header: 'Kết quả', cell: item => <span className={item.passed ? 'allocation-positive' : undefined}>
                    {FILTER_REASON[item.reason] ?? '—'}
                  </span> },
                  { header: 'Dự kiến nhận', cell: item => formatDateTime(item.estimatedArrivalAt) },
                  { header: 'HSD còn / yêu cầu', align: 'right', cell: item => item.remainingShelfLifeHours != null && item.requiredShelfLifeHours != null
                    ? `${formatNumber(item.remainingShelfLifeHours, 3)} / ${formatNumber(item.requiredShelfLifeHours, 3)} giờ` : '—' },
                ]} />
              </div>
            </details>

            <div className="allocation-score-section">
              <Button className="allocation-formula-trigger" size="sm" aria-haspopup="dialog"
                onClick={() => formulaDialog.current?.showModal()}>Cách tính điểm</Button>
              <dialog
                className="allocation-formula-popup"
                ref={formulaDialog}
                aria-labelledby={formulaTitleId}
                onKeyDown={event => {
                  if (event.key === 'Escape') event.stopPropagation();
                }}
              >
                <header>
                  <h4 id={formulaTitleId}>Cách tính điểm phân bổ</h4>
                  <Button size="sm" onClick={() => formulaDialog.current?.close()}>Đóng</Button>
                </header>
                <dl>
                  <dt>HSD</dt>
                  <dd>Giới hạn từ 0 đến 1 giá trị 1 − (HSD còn khi nhận − HSD yêu cầu) / (tổng HSD − HSD yêu cầu).
                    Nếu tổng HSD ≤ HSD yêu cầu thì điểm bằng 1.</dd>
                  <dt>Khoảng cách</dt>
                  <dd>Giới hạn từ 0 đến 1 giá trị 1 − khoảng cách giao / bán kính tối đa.</dd>
                  <dt>Đáp ứng</dt>
                  <dd>Chia số nhỏ hơn giữa tồn khả dụng của lô và số thùng còn cần cho số thùng còn cần ở lượt đó.</dd>
                  <dt>Tổng điểm</dt>
                  <dd>Nhân từng điểm với trọng số tương ứng lúc chạy, rồi cộng ba kết quả.</dd>
                </dl>
              </dialog>
              <details className="allocation-disclosure">
                <summary>
                  <strong>Chấm điểm theo lượt</strong>
                  <span>{formatNumber(new Set(scores.map(item => item.iteration)).size)} lượt chấm điểm</span>
                </summary>
                <div className="allocation-disclosure-body">
                  {weights && <p className="muted small">
                    Trọng số khi chạy: HSD <b>{formatPercent(weights.shelfLife * 100, 1)}</b> · Khoảng cách <b>{formatPercent(weights.distance * 100, 1)}</b>
                    {' · '}Đáp ứng <b>{formatPercent(weights.coverage * 100, 1)}</b> · Bán kính <b>{formatNumber(weights.maximumDistanceMeters / 1000, 1)} km</b>
                  </p>}
                  {incompleteScores && <p className="muted small">
                    Nhật ký phân bổ này thiếu một số đầu vào. Các điểm đã lưu vẫn được hiển thị.
                  </p>}
                  <SimpleTable compact rows={scores} paginate={scores.length > 10} empty="Không có điểm xếp hạng đã lưu." columns={[
                    { header: 'Lượt / hạng', cell: item => `${item.iteration} / ${item.rank}` },
                    { header: 'Kho / lô hàng', cell: item => <BatchIdentity batchCode={item.batchCode} warehouseCode={item.warehouseCode} /> },
                    quantityColumn,
                    { header: 'HSD', align: 'right', cell: item => {
                      const candidate = filterByBatch.get(item.batchId);
                      const required = candidate?.requiredShelfLifeHours;
                      const remaining = candidate?.remainingShelfLifeHours;
                      const ratio = line.mlor.minimumLifeRatio;
                      // For older runs, MLOR identifies total shelf life when it exceeded the minimum-hours rule.
                      const total = totalHours ?? (required != null && required > (line.mlor.minimumLifeHours ?? 0) && ratio > 0
                        ? required / ratio : undefined);
                      const calculation = required != null && total != null && remaining != null
                        ? total <= required
                          ? `${number(total)} ≤ ${number(required)} giờ`
                          : `1 − (${number(remaining)} − ${number(required)}) / (${number(total)} − ${number(required)})`
                        : undefined;
                      return <ScoreCell score={item.shelfLifeScore} calculation={calculation} />;
                    } },
                    { header: 'Khoảng cách', align: 'right', cell: item => {
                      const meters = filterByBatch.get(item.batchId)?.distanceMeters ?? fragmentByBatch.get(item.batchId)?.distanceMeters;
                      return <ScoreCell score={item.distanceScore}
                        calculation={meters != null && maxDistance != null ? `1 − ${number(meters)} m / ${number(maxDistance)} m` : undefined} />;
                    } },
                    { header: 'Đáp ứng', align: 'right', cell: item => {
                      const quantity = filterByBatch.get(item.batchId)?.availableQuantity;
                      const demand = number(item.remainingDemand);
                      const covered = quantity != null ? `min(${number(quantity)}, ${demand})`
                        : item.selected ? number(item.selectedQuantity) : undefined;
                      return <ScoreCell score={item.coverageScore} calculation={covered == null ? undefined : `${covered} / ${demand}`} />;
                    } },
                    { header: 'Tổng điểm', align: 'right', cell: item => <strong>{formatNumber(item.weightedScore, 3)}</strong> },
                    { header: 'Kết quả lượt', cell: item => item.selected
                      ? <strong className="allocation-positive">Chọn {formatNumber(item.selectedQuantity, 3)} thùng</strong> : 'Không chọn' },
                  ]} />
                </div>
              </details>
            </div>
          </> : <p className="allocation-audit-empty muted small">Chưa có nhật ký lọc và chấm điểm cho dòng này.</p>}
        </div> : <Callout tone="warn">Đơn chưa có dòng hàng để hiển thị.</Callout>}
      </div>
    </Modal>
  );
}
