import { useMemo, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasScreen } from '@/shared/auth/permissions';
import { formatDateTime, parseIso, toIsoDate } from '@/shared/lib/dates';
import { formatNumber } from '@/shared/lib/format';
import { Link } from '@/shared/router/compat';
import { Button, Callout, FormField, Input, SearchSelect, Select, SimpleTable } from '@/shared/ui';
import type { PlanOrder, SkuAnalysis } from './api';
import { monthLabel } from './planning';

type Contribution = PlanOrder & { month: string; warehouseCode: string; warehouseName: string };
type Purchase = PlanOrder & { month: string; warehouses: string[] };

const retailerKey = (o: PlanOrder) => o.retailerCode || o.retailerName || 'unknown';
const retailerLabel = (o: PlanOrder) => [o.retailerCode, o.retailerName].filter(Boolean).join(' · ') || 'Chưa rõ nhà bán lẻ';
const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

function timeline(data: SkuAnalysis, size: number) {
  const dates = [];
  const cursor = parseIso(data.historyEnd);
  cursor.setDate(1);
  while (dates.length < size && toIsoDate(cursor) >= data.historyStart) {
    dates.unshift(toIsoDate(cursor));
    cursor.setMonth(cursor.getMonth() - 1);
  }
  return dates;
}

// Consolidate allocations across warehouses to keep number of orders and cartons per order consistent.
function purchases(entries: Contribution[], retailer: string, dates: string[]) {
  const grouped = new Map<string, Purchase>();
  for (const entry of entries) {
    if ((retailer && retailer !== retailerKey(entry)) || !dates.includes(entry.month)) continue;
    const order = grouped.get(entry.orderId);
    if (!order) grouped.set(entry.orderId, { ...entry, warehouses: [entry.warehouseCode] });
    else {
      order.cartons += entry.cartons;
      if (!order.warehouses.includes(entry.warehouseCode)) order.warehouses.push(entry.warehouseCode);
    }
  }
  const orders = [...grouped.values()].sort((a, b) => Date.parse(b.acceptedAt) - Date.parse(a.acceptedAt));
  const buckets = dates.map(month => ({ month, cartons: 0, count: 0 }));
  for (const o of orders) {
    const bucket = buckets[dates.indexOf(o.month)];
    bucket.cartons += o.cartons;
    bucket.count++;
  }
  return { orders, buckets };
}

type Bucket = ReturnType<typeof purchases>['buckets'][number];
const total = (rows: Bucket[]) => rows.reduce((n, r) => n + r.cartons, 0);

function changeLabel(prev: number, last: number) {
  if (prev === 0) return last > 0 ? 'Phát sinh nhu cầu' : 'Không phát sinh';
  return (last > prev ? '+' : '') + formatNumber((last / prev - 1) * 100, 1) + '%';
}

function CompareGroups({ entries, buckets, retailer, by }: {
  entries: Contribution[]; buckets: Bucket[]; retailer: string; by: 'warehouse' | 'retailer';
}) {
  const half = Math.floor(buckets.length / 2);
  const rows = useMemo(() => {
    if (!half) return [];
    const start = buckets[buckets.length - half * 2].month;
    const middle = buckets[buckets.length - half].month;
    const grouped = new Map<string, { label: string; ids: Set<string>; prev: number; last: number }>();
    for (const o of entries) {
      if (o.month < start || o.month > buckets[buckets.length - 1].month || (retailer && retailer !== retailerKey(o))) continue;
      const key = by === 'warehouse' ? o.warehouseCode : retailerKey(o);
      let group = grouped.get(key);
      if (!group) {
        const label = by === 'warehouse' ? o.warehouseCode + ' · ' + o.warehouseName : retailerLabel(o);
        group = { label, ids: new Set<string>(), prev: 0, last: 0 };
        grouped.set(key, group);
      }
      group.ids.add(o.orderId);
      if (o.month < middle) group.prev += o.cartons;
      else group.last += o.cartons;
    }
    return [...grouped.values()].sort((a, b) => b.last - a.last || b.prev - a.prev);
  }, [entries, retailer, buckets, half, by]);
  if (rows.length < 2) return null;
  const label = by === 'warehouse' ? 'Kho' : 'Nhà bán lẻ';
  return <details className="plan-method sku-compare">
    <summary>So sánh {rows.length} {label.toLowerCase()} theo lượng mua</summary>
    <SimpleTable compact rows={rows} paginate={rows.length > 10} resetPageKey={retailer + half} columns={[
      { header: label, cell: r => r.label },
      { header: 'Đơn gốc', align: 'right', cell: r => formatNumber(r.ids.size) },
      { header: half + ' tháng trước (thùng)', align: 'right', cell: r => formatNumber(r.prev, 3) },
      { header: half + ' tháng cuối (thùng)', align: 'right', cell: r => formatNumber(r.last, 3) },
      { header: 'Biến động', align: 'right', cell: r => <strong>{changeLabel(r.prev, r.last)}</strong> },
    ]} />
  </details>;
}

function TrendSummary({ rows }: { rows: Bucket[] }) {
  const half = Math.floor(rows.length / 2);
  const last = total(rows.slice(-half));
  const prev = total(rows.slice(-2 * half, -half));
  const amount = total(rows);
  const count = rows.reduce((n, r) => n + r.count, 0);
  const change = half ? changeLabel(prev, last) : 'Chưa đủ dữ liệu';
  return <dl className="plan-metrics sku-summary" aria-live="polite">
    <div><dt>Lượng đã đặt</dt><dd>{formatNumber(amount, 3)} thùng</dd></div>
    <div><dt>Đơn gốc</dt><dd>{formatNumber(count)}</dd></div>
    <div><dt>Thùng mỗi đơn</dt><dd>{count ? formatNumber(amount / count, 2) : '—'}</dd></div>
    <div><dt>{half ? half + ' tháng cuối so với ' + half + ' tháng liền trước' : 'Biến động'}</dt>
      <dd>{change}</dd>{half > 0 && <dd className="small muted">{formatNumber(prev, 3)} → {formatNumber(last, 3)} thùng</dd>}</div>
  </dl>;
}

function TrendOrders({ orders }: { orders: Purchase[] }) {
  const [search, setSearch] = useState('');
  const { user } = useAuth();
  const canLink = hasScreen(user, 'orders');
  const term = normalize(search);
  const filtered = term ? orders.filter(o => normalize([
    o.orderCode, formatDateTime(o.acceptedAt), retailerLabel(o), o.region, ...o.warehouses,
  ].join(' ')).includes(term)) : orders;
  return <div className="sku-orders">
    <div className="plan-order-search">
      <h3 aria-live="polite">{formatNumber(filtered.length)} đơn gốc · {formatNumber(filtered.reduce((sum, o) => sum + o.cartons, 0), 3)} thùng</h3>
      <Input type="search" aria-label="Tìm đơn trong lịch sử mua" placeholder="Mã đơn, ngày, nhà bán lẻ, khu vực hoặc kho"
        value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    <SimpleTable rows={filtered} compact paginate={filtered.length > 10} resetPageKey={term}
      empty={term ? 'Không tìm thấy đơn phù hợp.' : 'Không có đơn đã phân bổ trong khoảng này.'}
      columns={[
        { header: 'Đơn gốc (SO)', cell: o => canLink ? <Link className="bold" to={'/orders/' + encodeURIComponent(o.orderId)}>{o.orderCode}</Link> : o.orderCode },
        { header: 'Ngày đặt (giờ VN)', cell: o => formatDateTime(o.acceptedAt) },
        { header: 'Nhà bán lẻ', cell: o => retailerLabel(o) },
        { header: 'Khu vực', cell: o => o.region || 'Chưa rõ khu vực' },
        { header: 'Kho', cell: o => o.warehouses.join(', ') },
        { header: 'Thùng', align: 'right', cell: o => <strong>{formatNumber(o.cartons, 3)}<span className="plan-mobile-unit"> thùng</span></strong> },
      ]} />
  </div>;
}

export function PurchaseTrend({ data, warehouse, initialSize = 12 }: { data: SkuAnalysis; warehouse: string; initialSize?: number }) {
  const [retailer, setRetailer] = useState('');
  const [size, setSize] = useState(initialSize);
  const [selected, setSelected] = useState('');
  const { entries, options, incomplete } = useMemo(() => {
    const history = data.history.filter(h => !warehouse || h.warehouseId === warehouse);
    const incomplete = history.some(h => h.orderCount !== (h.orders?.length ?? 0));
    const entries = history.flatMap(h =>
      (h.orders ?? []).map(o => ({ ...o, month: h.month, warehouseCode: h.warehouseCode, warehouseName: h.warehouseName })));
    const options = [...new Map(entries.map(o => [retailerKey(o), retailerLabel(o)]))]
      .map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    return { entries, options, incomplete };
  }, [data, warehouse]);
  const { orders, buckets } = useMemo(() => purchases(entries, retailer, timeline(data, size)), [entries, data, retailer, size]);
  if (incomplete) return <Callout tone="warn">
    Lịch sử thiếu chi tiết đơn hàng nên chưa thể so sánh xu hướng. Vẫn có thể xem cách tính sản lượng đã lưu.
  </Callout>;
  const peak = Math.max(...buckets.map(r => r.cartons), 1);
  const minColumnWidth = Math.max(44, ...buckets.map(r => 8 + formatNumber(r.cartons, 3).length * 7));
  return <>
    <div className="plan-fields sku-history-fields">
      <FormField label="Nhà bán lẻ">
        <SearchSelect value={retailer} ariaLabel="Nhà bán lẻ" options={[{ value: '', label: 'Tất cả nhà bán lẻ' }, ...options]}
          placeholder="Tìm mã hoặc tên nhà bán lẻ…" retainSelection onChange={value => { setRetailer(value); setSelected(''); }} />
      </FormField>
      <FormField label="Lịch sử mua">
        <Select value={size} onChange={e => { setSize(Number(e.target.value)); setSelected(''); }}
          options={[6, 12, 24].map(n => ({ value: String(n), label: n + ' tháng' }))} />
      </FormField>
      <div className="small muted">Lọc nhà bán lẻ chỉ thay đổi lịch sử mua. Sản lượng tính trên tất cả nhà bán lẻ của kho.</div>
    </div>
    {buckets.length > 0 && <>
      <TrendSummary rows={buckets} />
      <div className="stack-sm">
        <div className="plan-actions">
          <h3 className="spacer">Số thùng đã đặt · {monthLabel(buckets[0].month)} – {monthLabel(buckets[buckets.length - 1].month)}</h3>
          {selected ? <Button size="sm" onClick={() => setSelected('')}>Xem tất cả tháng</Button>
            : <span className="small muted">Chọn cột để xem các đơn của tháng đó</span>}
        </div>
        <div className="sku-scroll">
          <div className="sku-bars" role="group" aria-label="Lượng mua từng tháng" style={{ minWidth: buckets.length * minColumnWidth }}>
            {buckets.map(row => {
              const label = monthLabel(row.month);
              const value = formatNumber(row.cartons, 3);
              return <button key={row.month} type="button" title={label + ' · ' + value + ' thùng · ' + row.count + ' đơn'}
                aria-label={'Tháng ' + label + ' · ' + value + ' thùng · ' + row.count + ' đơn'}
                aria-pressed={selected === row.month} onClick={() => setSelected(selected === row.month ? '' : row.month)}>
                <span className="sku-bar" style={{ height: 90 * row.cartons / peak }}><b>{value}</b></span>
                <span className="sku-tick">{label.slice(0, 3) + label.slice(-2)}</span>
              </button>;
            })}
          </div>
        </div>
        <span className="small muted">Tháng không có phân bổ được hiển thị là 0. Dự báo dùng dữ liệu từ tháng đầu tiên có phân bổ tại kho.</span>
        {!selected && !warehouse && <CompareGroups by="warehouse" entries={entries} buckets={buckets} retailer={retailer} />}
        {!selected && !retailer && <CompareGroups by="retailer" entries={entries} buckets={buckets} retailer={retailer} />}
        {selected && <strong className="text-primary">Đơn trong tháng {monthLabel(selected)}</strong>}
      </div>
    </>}
    <TrendOrders key={[size, retailer, selected].join('/')} orders={selected ? orders.filter(o => o.month === selected) : orders} />
  </>;
}
