import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { List } from 'lucide-react';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation, hasScreen } from '@/shared/auth/permissions';
import { formatDateTime, vietnamDate } from '@/shared/lib/dates';
import { formatNumber } from '@/shared/lib/format';
import { Link } from '@/shared/router/compat';
import { Button, Callout, EmptyState, Input, SimpleTable } from '@/shared/ui';
import { productionPlans, type PlanLine, type PlanOrder, type PlanOrders, type PlanRun } from './api';
import { historyLabel, monthCount, monthLabel } from './planning';

type Scope = {
  run: PlanRun;
  line: Pick<PlanLine, 'productId' | 'sku' | 'warehouseId' | 'warehouseCode' | 'orderCount' | 'orderedCartons'>;
  months: PlanLine[];
};

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
const totals = (count: number, cartons: number) => formatNumber(count) + ' đơn · ' + formatNumber(cartons, 3) + ' thùng';

function OrderList({ line, months, result }: Pick<Scope, 'line' | 'months'> & { result: PlanOrders }) {
  const { user } = useAuth();
  const linkOrders = hasScreen(user, 'orders');
  const [search, setSearch] = useState('');
  // The "only adjusted rows" total can cover a non-contiguous subset of history months.
  const selected = new Set(months.map(l => l.historyMonth.slice(0, 7)));
  const orders = months.length > 1
    ? result.orders.filter(o => selected.has(vietnamDate(o.acceptedAt).slice(0, 7)))
    : result.orders;
  const count = orders.length;
  const sum = orders.reduce((n, row) => n + row.cartons, 0);
  const mismatch = count !== line.orderCount || Math.abs(sum - line.orderedCartons) > 0.00001;
  const keyword = normalize(search);
  const rows = keyword ? orders.filter(o =>
    normalize([o.orderCode, formatDateTime(o.acceptedAt), o.retailerCode, o.retailerName, o.region].join(' ')).includes(keyword)
  ) : orders;

  return <>
    {mismatch ? <Callout tone="warn">
      Danh sách hiện có {totals(count, sum)}. Kế hoạch vẫn giữ số liệu khi lập.
      {result.reconstructed && ' Hệ thống đối chiếu lại từ các đơn hiện có vì bản này chưa lưu chi tiết từng đơn.'}
    </Callout> : result.reconstructed && <div className="muted small">
      Bản này chưa lưu chi tiết từng đơn. Hệ thống đối chiếu lại từ các đơn hiện có và tổng số liệu vẫn khớp.
    </div>}
    <div className="plan-order-search">
      <Input type="search" aria-label="Tìm đơn đối chiếu" placeholder="Tìm mã đơn, ngày đặt, nhà bán lẻ hoặc khu vực"
        value={search} onChange={e => setSearch(e.target.value)} />
      <span role="status" className="text-primary">{keyword &&
        <strong>Khớp bộ lọc · {totals(rows.length, rows.reduce((n, row) => n + row.cartons, 0))}</strong>}</span>
    </div>
    <SimpleTable<PlanOrder> compact rows={rows} resetPageKey={keyword}
      empty={keyword ? 'Không tìm thấy đơn phù hợp.' : 'Không có đơn để đối chiếu.'}
      columns={[
        { header: 'Đơn gốc (SO)', cell: o => linkOrders
          ? <Link className="bold" to={'/orders/' + encodeURIComponent(o.orderId)}>{o.orderCode}</Link>
          : <strong>{o.orderCode}</strong> },
        { header: 'Ngày đặt (giờ VN)', cell: o => <time dateTime={o.acceptedAt}>{formatDateTime(o.acceptedAt)}</time> },
        { header: 'Nhà bán lẻ', cell: o => <>{o.retailerName || o.retailerCode || 'Chưa rõ nhà bán lẻ'}
          {o.retailerName && o.retailerCode && <div className="small muted">{o.retailerCode}</div>}</> },
        { header: 'Khu vực', cell: o => o.region || 'Chưa rõ khu vực' },
        { header: 'Số thùng', align: 'right', cell: o => <strong>{formatNumber(o.cartons, 3)}<span className="plan-mobile-unit"> thùng</span></strong> },
      ]} />
  </>;
}

function OrderDialog({ run, line, months, period, onClose }: Scope & { period: string; onClose: () => void }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const params = { productId: line.productId, warehouseId: line.warehouseId,
    month: months.length === 1 ? months[0].month : undefined };
  const query = useQuery({
    queryKey: ['production-plans', run.id, 'orders', params],
    queryFn: ({ signal }) => productionPlans.orders(run.id, params, signal),
    gcTime: 0, retry: false,
  });
  return <dialog ref={dialog} className="plan-dialog plan-orders" aria-labelledby={title}
    onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="modal">
      <div className="modal-hd">
        <div className="spacer">
          <h2 className="modal-title" id={title}>Đơn hàng đối chiếu · {period}</h2>
          <div className="muted">{line.sku} · {line.warehouseCode} · {totals(line.orderCount, line.orderedCartons)}</div>
        </div>
        <Button onClick={onClose} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>
      </div>
      <div className="modal-bd">
        {query.isPending ? <div className="plan-loading" role="status" aria-busy="true">Đang tải đơn hàng…</div>
          : query.isError ? <EmptyState title="Không tải được đơn hàng" description={errorMessage(query.error)}
              action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />
          : <OrderList line={line} months={months} result={query.data} />}
      </div>
    </div>
  </dialog>;
}

export function OrderCount(props: Scope) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const { run, line, months } = props;
  const count = formatNumber(line.orderCount);
  if (!line.orderCount || !hasOperation(user, 'api:ProductionPlans.Orders')) return count;
  const period = months.length === 1 ? 'Tháng ' + monthLabel(months[0].historyMonth)
    : historyLabel(run) + (months.length < monthCount(run) ? ' · ' + months.length + ' tháng đã chọn' : '');
  return <>
    <Button size="sm" className="plan-order-count" aria-haspopup="dialog" title="Xem đơn hàng đối chiếu"
      aria-label={'Xem ' + count + ' đơn của ' + line.sku + ' tại ' + line.warehouseCode + ' · ' + period}
      onClick={() => setOpen(true)}>
      <List size={14} aria-hidden="true" />{count}
    </Button>
    {open && createPortal(<OrderDialog {...props} period={period} onClose={() => setOpen(false)} />, document.body)}
  </>;
}
