import type { Ref } from 'react';
import { Menu, PanelLeft, X } from 'lucide-react';
import { Link, useLocation } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasScreen } from '@/shared/auth/permissions';
import { NotificationBell } from '@/features/notifications';
import { canAccessReport, normalizeReportKind, REPORT_TITLES } from '@/features/reports/reportLayout';
import type { ReportKind } from '@/features/reports/types';
import { APP_ROUTES } from '../routes';
import { Breadcrumbs } from './Breadcrumbs';

const featureReports: Record<string, { kind: ReportKind; target?: string; label?: string }> = {
  orders: { kind: 'financial' }, debts: { kind: 'receivables' }, refunds: { kind: 'claims' },
  complaints: { kind: 'claims' }, promos: { kind: 'promotions' }, batchpromo: { kind: 'promotions' },
  loyalty: { kind: 'loyalty' }, gifts: { kind: 'loyalty' },
  redeem: { kind: 'loyalty', target: 'redemptions', label: 'Báo cáo đổi quà' },
  readiness: { kind: 'fulfillment' }, fleet: { kind: 'fulfillment' }, runpicking: { kind: 'fulfillment' },
  'warehouse-inbound': { kind: 'fulfillment' }, 'warehouse-factory-requests': { kind: 'fulfillment' },
  'warehouse-transfers': { kind: 'fulfillment' }, 'warehouse-outbound': { kind: 'fulfillment' },
  batches: { kind: 'inventory-risk' }, disposal: { kind: 'inventory-risk', target: 'disposals' },
};

export function Topbar({ open, compact, buttonRef, toggle }: {
  open: boolean; compact: boolean; buttonRef: Ref<HTMLButtonElement>; toggle: () => void;
}) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const [key, ...rest] = pathname.split('/').filter(Boolean);
  const route = APP_ROUTES.find((r) => r.key === key);
  const kind = route?.menuLinks && normalizeReportKind(new URLSearchParams(search).get('kind'), user).kind;
  const selectedLink = route?.menuLinks?.find(link => link.kind === kind && canAccessReport(link.kind, user));
  const label = selectedLink?.label ?? route?.label ?? 'Trang chủ';
  const detail = rest.length ? (rest[0] === 'new' ? 'Tạo mới' : key === 'orders' && rest[0] === 'invoices' ? 'Hóa đơn' : 'Chi tiết') : null;
  const report = !detail || pathname === '/orders/invoices' ? featureReports[key] : undefined;
  const MenuIcon = compact ? (open ? X : Menu) : PanelLeft;
  return (
    <header className="topbar">
      <button type="button" className="nav-toggle" ref={buttonRef} onClick={toggle}
        aria-expanded={open} aria-controls="portal-sidebar" aria-label="Danh mục" title={open ? 'Thu gọn danh mục' : 'Mở danh mục'}>
        <MenuIcon size={19} aria-hidden />
      </button>
      <div className="topbar-breadcrumbs" style={{ flex: 1 }}><Breadcrumbs items={[{ label: 'Cổng quản trị FSCM', to: '/' }, { label, to: selectedLink?.to ?? `/${key ?? ''}`, restoreList: true }, ...(detail ? [{ label: detail }] : [])]} /></div>
      {report && hasScreen(user, 'reports') && canAccessReport(report.kind, user) &&
        <Link className="btn topbar-report-link" to={`/reports?kind=${report.target ?? report.kind}`}>
          {report.label ?? REPORT_TITLES[report.kind]}
        </Link>}
      <NotificationBell />
    </header>
  );
}
