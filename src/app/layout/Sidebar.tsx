import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { isPortalRole, roleLabel } from '@/shared/auth/roles';
import { hasScreen } from '@/shared/auth/permissions';
import { canAccessReport, normalizeReportKind } from '@/features/reports/reportLayout';
import { APP_ROUTES, type AppRoute } from '../routes';
import { ChangePasswordDialog } from './ChangePasswordDialog';

import { branding } from '@/shared/lib/branding';

const FSCM_LOGO_URL = branding.logo;

const initials = (name: string) => name.split(' ').slice(-2).map((s) => s[0]).join('');

/** Sidebar topics (feature groups). Routes not listed fall into "Khác". */
const MENU_GROUPS: { key: string; label: string; keys: string[] }[] = [
  { key: 'overview', label: 'Tổng quan', keys: ['dashboard', 'reports', 'warehouse-report', 'kpi'] },
  { key: 'sales', label: 'Bán hàng & Tài chính', keys: ['orders', 'allocation', 'debts', 'refunds', 'complaints'] },
  { key: 'warehouse', label: 'Kho vận', keys: ['warehouse-factory-requests', 'warehouse-inbound', 'warehouse-outbound', 'warehouse-transfers', 'readiness', 'fleet', 'batches', 'stocktakes', 'warehouse-trace', 'batchpromo', 'disposal'] },
  { key: 'customer', label: 'Khách hàng & Khuyến mãi', keys: ['retailers', 'promos', 'loyalty', 'redeem', 'gifts'] },
  { key: 'catalog', label: 'Danh mục', keys: ['regions', 'cats', 'catmlor', 'skus', 'whs'] },
  { key: 'system', label: 'Hệ thống', keys: ['notifications', 'users', 'roles', 'config', 'allocation-comparison'] },
];

function buildGroups(items: AppRoute[]) {
  const used = new Set<string>();
  const result = MENU_GROUPS.map((g) => {
    const list = g.keys.map((k) => items.find((r) => r.key === k)).filter((r): r is AppRoute => !!r);
    list.forEach((r) => used.add(r.key));
    return { key: g.key, label: g.label, items: list };
  }).filter((g) => g.items.length > 0);
  const rest = items.filter((r) => !used.has(r.key));
  if (rest.length) result.push({ key: 'other', label: 'Khác', items: rest });
  return result;
}

const isActivePath = (pathname: string, key: string) => pathname === `/${key}` || pathname.startsWith(`/${key}/`);

export function Sidebar({ onNavigate }: { onNavigate?: () => void } = {}) {
  const { user, logout } = useAuth();
  const { pathname, search } = useLocation();
  const items = user
    ? APP_ROUTES.filter((r) => {
        if (r.hidden) return false;
        if (r.availableToAllPortalUsers) return isPortalRole(user.role);
        return hasScreen(user, r.key) &&
          (!r.menuLinks || r.menuLinks.some(link => canAccessReport(link.kind, user)));
      })
    : [];
  const groups = buildGroups(items);
  const activeGroup = groups.find((g) => g.items.some((r) => isActivePath(pathname, r.key)))?.key ?? null;
  // Accordion: only one topic is open at a time; starts with the topic of the current page.
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup);
  const [changingPassword, setChangingPassword] = useState(false);
  const profile = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      if (profile.current?.open && event.target instanceof Node && !profile.current.contains(event.target)) {
        profile.current.open = false;
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, []);
  const focusProfile = () => profile.current?.querySelector('summary')?.focus();
  if (!user) return null;
  const profileRole = user.roleName ?? roleLabel[user.role];
  const scope = user.scopeLabels;
  const profileScope = [
    { label: 'Nhóm bán hàng', items: scope?.salesGroups, show: ['Sales', 'SalesManager'].includes(user.role) },
    { label: 'Vùng quản lý', items: scope?.regions, show: ['Operator', 'Sales', 'SalesManager'].includes(user.role) },
    { label: 'Kho phụ trách', items: scope?.warehouses, show: user.role === 'WarehouseKeeper' },
    { label: 'Cửa hàng', items: scope?.retailers, show: user.role === 'Retailer' },
  ];
  const { kind: activeReport } = normalizeReportKind(new URLSearchParams(search).get('kind'), user);

  return (
    <aside className="sidebar" id="portal-sidebar">
      <NavLink to="/" exact className="brand" aria-label="Về trang mặc định" onClick={onNavigate}>
        <div className="brand-logo">
          <img
            src={FSCM_LOGO_URL}
            onError={(e) => {
              const target = e.currentTarget;
              if (target.src !== window.location.origin + branding.logo) {
                target.src = branding.logo;
              }
            }}
            alt="Biểu trưng FSCM"
            className="brand-logo-img"
          />
        </div>
        <div className="brand-copy">
          <div className="brand-name">Cổng quản trị FSCM</div>
        </div>
      </NavLink>

      <nav className="menu-list" aria-label="Danh mục chức năng">
        {groups.map((g) => {
          const isOpen = openGroup === g.key;
          const hasActive = g.items.some((r) => isActivePath(pathname, r.key));
          return (
            <div key={g.key} className="menu-group">
              <button
                type="button"
                className={`menu menu-group-head${hasActive ? ' has-active' : ''}${isOpen ? ' open' : ''}`}
                aria-expanded={isOpen}
                onClick={() => setOpenGroup(isOpen ? null : g.key)}
              >
                <span style={{ flex: 1 }}>{g.label}</span>
                <span className="menu-caret" aria-hidden>▾</span>
              </button>
              {isOpen && (
                <div className="menu-group-items">
                  {g.items.flatMap((r) => (r.menuLinks ?? [{ key: r.key, label: r.label, to: `/${r.key}`, kind: undefined }])
                    .filter((link) => !link.kind || canAccessReport(link.kind, user))
                    .map(link => (
                    <NavLink key={link.key} to={link.to} onClick={onNavigate}
                      isActive={(match) => !!match && (!link.kind || activeReport === link.kind)}
                      className={({ isActive }) => `menu menu-sub${isActive ? ' active' : ''}`}>
                      <span className="menu-dot" />
                      <span style={{ flex: 1 }}>{link.label}</span>
                    </NavLink>
                  )))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-user">
        <details ref={profile} className="sidebar-profile" onKeyDown={(event) => {
          if (event.key !== 'Escape' || !event.currentTarget.open) return;
          event.currentTarget.open = false;
          focusProfile();
        }}>
          <summary aria-label="Hồ sơ tài khoản">
            <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
            <span className="sidebar-profile-name">
              <span className="bold">{user.name}</span>
              <span>{profileRole}</span>
            </span>
          </summary>
          <div className="sidebar-profile-panel">
            <strong>{user.name}</strong>
            <span>{profileRole}</span>
            <span>{user.email}</span>
            {profileScope.filter(({ show }) => show).map(({ label, items }) => (
              <div key={label}>
                <strong>{label}</strong>
                {items?.length ? items.map(item => (
                  <div key={item.id}>{item.name || item.code}{item.address && <div className="muted">{item.address}</div>}</div>
                )) : <div className="muted">{user.role === 'Operator' ? 'Tất cả vùng' : 'Chưa được phân công'}</div>}
              </div>
            ))}
            <button type="button" className="btn btn-sm" onClick={(event) => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              setChangingPassword(true);
            }}>Đổi mật khẩu</button>
          </div>
        </details>
        <button className="btn btn-sm btn-sidebar" onClick={logout}>Thoát</button>
      </div>
      {changingPassword && <ChangePasswordDialog
        key={user.id}
        onClose={() => {
          setChangingPassword(false);
          focusProfile();
        }}
        onLogout={logout}
      />}
    </aside>
  );
}
