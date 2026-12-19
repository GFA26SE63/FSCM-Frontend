import { useState } from 'react';
import { formatDate, formatMoney, formatNumber, formatPercent } from '@/shared/lib';
import { Chip, Input } from '@/shared/ui';
import type { QuoteLine } from './billingTypes';
import type { DeliveryPlan } from './types';
import { awaitingSource, groupQuote } from './billing';

export function QuoteBreakdown({ lines, plan }: { lines: QuoteLine[]; plan: DeliveryPlan }) {
  const [search, setSearch] = useState('');
  const waves = new Map(plan.waves.map(wave => [wave.id, wave]));
  const names = new Map(plan.demandLines?.map(line => [line.productId, line.productName]));
  const groups = groupQuote(lines);
  const filtered = groups.filter(g =>
    [g.sku, names.get(g.lines[0].productId)].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  return <div className="billing-list">
    <p className="muted small">Giá trần mỗi thùng dựa trên hạn sử dụng (HSD) còn lại vào ngày giao dự kiến của từng đợt. Tổng dự kiến gồm cả phần chờ lịch, tạm tính theo giá cơ sở.</p>
    {groups.length > 1 && <Input type="search" aria-label="Tìm SKU hoặc tên sản phẩm" placeholder="Tìm SKU hoặc tên sản phẩm"
      value={search} onChange={e => setSearch(e.target.value)} />}
    {filtered.map(group => {
      const productId = group.lines[0].productId;
      return <details key={productId} className="billing-detail" open={groups.length === 1}>
        <summary><span className="billing-row">
          <span><strong>{group.sku}</strong> {names.get(productId)}</span>
          <span>{formatNumber(group.quantity)} thùng{group.pending > 0 && <span className="muted"> · {group.pending} chờ lịch</span>}</span>
          <strong>{formatMoney(group.projectedAmount)}</strong>
        </span></summary>
        <div className="tbl-wrap" role="region" aria-label={`Chi tiết báo giá ${group.sku}`} tabIndex={0}>
          <table className="tbl compact">
            <thead><tr>
              <th scope="col">Đợt / kho</th><th scope="col">Nguồn / ngày SX</th><th scope="col">Ngày hết hạn</th>
              <th scope="col">Ngày giao dự kiến</th><th scope="col">HSD còn lại</th>
              <th scope="col">Thùng</th><th scope="col">Giá cơ sở</th><th scope="col">Giá trần PO</th><th scope="col">Thành tiền</th>
            </tr></thead>
            <tbody>{group.lines.map((line, index) => {
              const wave = waves.get(line.waveId);
              return <tr key={`${line.waveId}-${index}`}>
                <td>{wave ? `Đợt ${wave.sequence}` : '—'}<br />{wave?.warehouseCode}</td>
                <td>{line.sourceKind === 'Production' ? 'Dự kiến SX' : line.sourceKind === 'Inventory' ? 'Tồn kho' : 'Chờ nguồn'}<br />{formatDate(line.productionDate)}</td>
                <td>{formatDate(line.expirationDate)}</td>
                <td>{line.deliveryDate ? formatDate(line.deliveryDate) : 'Chờ lịch'}</td>
                <td>{line.remainingPercent == null ? '—' : formatPercent(line.remainingPercent, 2)}
                  {!awaitingSource(line) && !line.mlorEligible && <Chip tone="danger">Dưới mức tối thiểu</Chip>}</td>
                <td>{formatNumber(line.quantity)}</td><td>{formatMoney(line.baseUnitPrice)}</td>
                <td>{awaitingSource(line) ? 'Chưa chốt' : formatMoney(line.ceilingUnitPrice)}</td>
                <td><strong>{formatMoney(line.projectedAmount)}</strong>
                  {awaitingSource(line) && <div className="muted small">Tạm tính</div>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </details>;
    })}
    {!filtered.length && <p className="muted">{lines.length ? 'Không tìm thấy sản phẩm.' : 'Chưa có dòng báo giá.'}</p>}
  </div>;
}
