import { useLocation } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { NotificationBell } from '@/features/notifications';
import { canAccessReport, normalizeReportKind } from '@/features/reports/reportLayout';
import { APP_ROUTES } from '../routes';
import { Breadcrumbs } from './Breadcrumbs';

export function Topbar() {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const [key, ...rest] = pathname.split('/').filter(Boolean);
  const route = APP_ROUTES.find((r) => r.key === key);
  const kind = route?.menuLinks && normalizeReportKind(new URLSearchParams(search).get('kind'), user).kind;
  const selectedLink = route?.menuLinks?.find(link => link.kind === kind && canAccessReport(link.kind, user));
  const label = selectedLink?.label ?? route?.label ?? 'Cổng quản trị FSCM';
  const detail = rest.length ? (rest[0] === 'new' ? 'Tạo mới' : 'Chi tiết') : null;
  return (
    <header className="topbar">
      <div style={{ flex: 1 }}><Breadcrumbs items={[{ label: 'Cổng quản trị FSCM', to: '/orders' }, { label, to: selectedLink?.to ?? `/${key}`, restoreList: true }, ...(detail ? [{ label: detail }] : [])]} /></div>
      <NotificationBell />
    </header>
  );
}
