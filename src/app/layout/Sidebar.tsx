import { listHref } from '@/shared/router/listState';
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, KeyRound, LogOut, Mail, MapPin, Store, Users, Warehouse, X } from 'lucide-react';
import { NavLink, useLocation } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { isPortalRole, roleLabel } from '@/shared/auth/roles';
import { hasScreen } from '@/shared/auth/permissions';
import { canAccessReport, normalizeReportKind } from '@/features/reports/reportLayout';
import { APP_ROUTES, type AppRoute } from '../routes';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { SidebarIcon } from './SidebarIcon';

import { branding } from '@/shared/lib/branding';

const FSCM_LOGO_URL = branding.logo;

const initials = (name: string) => name.trim().split(/\s+/).slice(-2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase('vi');

/** Sidebar topics (feature groups). Routes not listed fall into "Khác". */
const MENU_GROUPS: { key: string; label: string; keys: string[] }[] = [
  { key: 'overview', label: 'Tổng quan', keys: ['dashboard', 'kpi', 'reports', 'warehouse-report'] },
  { key: 'sales', label: 'Kinh doanh', keys: ['orders', 'allocation', 'debts', 'refunds', 'complaints'] },
  { key: 'warehouse', label: 'Kho vận', keys: ['production-plans', 'warehouse-factory-requests', 'warehouse-inbound', 'warehouse-outbound', 'warehouse-replenishment', 'warehouse-transfers', 'readiness', 'fleet', 'batches', 'stocktakes', 'warehouse-trace', 'batchpromo', 'disposal'] },
  { key: 'customer', label: 'Khách hàng', keys: ['retailers', 'promos', 'loyalty', 'redeem', 'gifts'] },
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

export function Sidebar({ hidden = false, onNavigate }: { hidden?: boolean; onNavigate?: () => void } = {}) {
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
  const profilePanelId = useId();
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
    { label: 'Nhóm bán hàng', icon: Users, items: scope?.salesGroups, show: ['Sales', 'SalesManager'].includes(user.role) },
    { label: 'Vùng quản lý', icon: MapPin, items: scope?.regions, show: ['Sales', 'SalesManager'].includes(user.role) },
    { label: 'Kho phụ trách', icon: Warehouse, items: scope?.warehouses, show: user.role === 'WarehouseKeeper' },
    { label: 'Cửa hàng', icon: Store, items: scope?.retailers, show: user.role === 'Retailer' },
  ].filter(({ show }) => show);
  const { kind: activeReport } = normalizeReportKind(new URLSearchParams(search).get('kind'), user);

  return (
    <aside className="sidebar" id="portal-sidebar" hidden={hidden}>
      <NavLink to="/" exact className="brand" aria-label="Về trang chủ" onClick={onNavigate}>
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
          <div className="brand-name">FSCM</div>
          <div className="brand-sub">Cổng quản trị</div>
        </div>
      </NavLink>

      <nav className="menu-list" aria-label="Danh mục chức năng">
        <NavLink to="/" exact className="menu portal-home-link" onClick={onNavigate}>
          <SidebarIcon menuKey="home" />
          <span className="menu-label">Trang chủ</span>
        </NavLink>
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
                <SidebarIcon menuKey={g.key} />
                <span className="menu-label">{g.label}</span>
                <ChevronDown className="menu-caret" size={14} aria-hidden="true" />
              </button>
              {isOpen && (
                <div className="menu-group-items">
                  {g.items.flatMap((r) => (r.menuLinks ?? [{ key: r.key, label: r.label, to: `/${r.key}`, kind: undefined }])
                    .filter((link) => !link.kind || canAccessReport(link.kind, user))
                    .map(link => (
                    <NavLink key={link.key} to={link.key === 'kpi' ? listHref(link.to) : link.to} onClick={onNavigate}
                      isActive={(match) => !!match && (!link.kind || activeReport === link.kind)}
                      className={({ isActive }) => `menu menu-sub${isActive ? ' active' : ''}`}>
                      <SidebarIcon menuKey={link.key} />
                      <span className="menu-label">{link.label}</span>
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
          event.stopPropagation();
          event.currentTarget.open = false;
          focusProfile();
        }}>
          <summary aria-label="Hồ sơ tài khoản" aria-controls={profilePanelId}>
            <span className="avatar sidebar-profile-avatar" aria-hidden="true">{initials(user.name)}</span>
            <span className="sidebar-profile-name">
              <span className="bold">{user.name}</span>
              <span>{profileRole}</span>
            </span>
            <ChevronUp size={15} className="sidebar-profile-chevron" aria-hidden="true" />
          </summary>
          <section id={profilePanelId} className="sidebar-profile-panel" aria-label="Thông tin tài khoản">
            <div className="sidebar-profile-identity">
              <span className="avatar sidebar-profile-avatar" aria-hidden="true">{initials(user.name)}</span>
              <div>
                <strong>{user.name}</strong>
                <span className="sidebar-profile-role">{profileRole}</span>
              </div>
              <button type="button" className="sidebar-profile-close" aria-label="Đóng hồ sơ"
                onClick={() => {
                  if (profile.current) profile.current.open = false;
                  focusProfile();
                }}>
                <X size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="sidebar-profile-body">
              <div className="sidebar-profile-row">
                <span className="sidebar-profile-icon"><Mail size={16} aria-hidden="true" /></span>
                <div><span className="sidebar-profile-label">Email</span><span>{user.email}</span></div>
              </div>
              {profileScope.length > 0 && <div className="sidebar-profile-scope">
                {profileScope.map(({ label, items, icon: Icon }) => (
                  <div key={label} className="sidebar-profile-row">
                    <span className="sidebar-profile-icon"><Icon size={16} aria-hidden="true" /></span>
                    <div>
                      <span className="sidebar-profile-label">{label}</span>
                      {items?.length ? <ul>{items.map(item => (
                        <li key={item.id}>{item.name || item.code}{item.address && <small>{item.address}</small>}</li>
                      ))}</ul> : <span className="muted">Chưa được phân công</span>}
                    </div>
                  </div>
                ))}
              </div>}
            </div>
            <div className="sidebar-profile-footer">
              <button type="button" className="btn sidebar-profile-password" onClick={() => {
                if (profile.current) profile.current.open = false;
                setChangingPassword(true);
              }}>
                <KeyRound size={17} aria-hidden="true" />
                Đổi mật khẩu
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </section>
        </details>
        <button type="button" className="btn-sidebar" onClick={logout} aria-label="Đăng xuất" title="Đăng xuất"><LogOut size={17} aria-hidden /></button>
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
