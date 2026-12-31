import type { Ref } from 'react';
import { Menu, PanelLeft, X } from 'lucide-react';
import { useLocation } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { NotificationBell } from '@/features/notifications';
import { canAccessReport, normalizeReportKind } from '@/features/reports/reportLayout';
import { APP_ROUTES } from '../routes';
import { Breadcrumbs } from './Breadcrumbs';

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
  const detail = rest.length ? (rest[0] === 'new' ? 'Tạo mới' : key === 'orders' && rest[0] === 'invoices' ? 'Phần giao' : 'Chi tiết') : null;
  const MenuIcon = compact ? (open ? X : Menu) : PanelLeft;
  return (
    <header className="topbar">
      <button type="button" className="nav-toggle" ref={buttonRef} onClick={toggle}
        aria-expanded={open} aria-controls="portal-sidebar" aria-label="Danh mục" title={open ? 'Thu gọn danh mục' : 'Mở danh mục'}>
        <MenuIcon size={19} aria-hidden />
      </button>
      <div className="topbar-breadcrumbs" style={{ flex: 1 }}><Breadcrumbs items={[{ label: 'Cổng quản trị FSCM', to: '/' }, { label, to: selectedLink?.to ?? `/${key ?? ''}`, restoreList: true }, ...(detail ? [{ label: detail }] : [])]} /></div>
      <NotificationBell />
    </header>
  );
}
