import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from '@/shared/router/compat';
import { useListContextRestoration } from './useListContextRestoration';
import { Sidebar } from './Sidebar';
import { PageReportContext } from '@/shared/ui/PageReportContext';
import { PageReport } from './PageReport';
import { Topbar } from './Topbar';

/** Authenticated shell: sidebar (menu by role) + top bar + routed page. */
export function AppLayout({ children }: { children: ReactNode }) {
  const pageRef = useListContextRestoration();
  const { pathname, search } = useLocation();
  const [narrowScreen] = useState(() => window.matchMedia('(max-width: 960px)'));
  const [compact, setCompact] = useState(narrowScreen.matches);
  const [collapsed, setCollapsed] = useState(false);
  const [openMenuAt, setOpenMenuAt] = useState('');
  const menuToggle = useRef<HTMLButtonElement>(null);
  const warehousePage = pathname.split('/')[1].startsWith('warehouse-') && !pathname.startsWith('/warehouse-report');
  const location = pathname + search;
  const menuOpen = compact ? openMenuAt === location : !collapsed;
  const drawerOpen = compact && menuOpen;

  useEffect(() => {
    function resize(event: MediaQueryListEvent) {
      setCompact(event.matches);
      setOpenMenuAt('');
    }
    narrowScreen.addEventListener('change', resize);
    return () => narrowScreen.removeEventListener('change', resize);
  }, [narrowScreen]);

  useEffect(() => {
    if (drawerOpen) document.querySelector<HTMLElement>('#portal-sidebar .brand')?.focus();
  }, [drawerOpen]);

  function closeDrawer() {
    setOpenMenuAt('');
    menuToggle.current?.focus();
  }

  return (
    <div className={`app-shell app-shell-report${warehousePage ? ' app-shell-warehouse' : ''}${drawerOpen ? ' nav-overlay' : ''}`}
      onKeyDown={drawerOpen ? (event) => { if (event.key === 'Escape' && !event.defaultPrevented) closeDrawer(); } : undefined}>
      {drawerOpen && <div className="nav-backdrop" aria-hidden onClick={closeDrawer} />}
      <Sidebar hidden={!menuOpen} onNavigate={drawerOpen ? closeDrawer : undefined} />
      <main className="app-main">
        <Topbar buttonRef={menuToggle} open={menuOpen} compact={compact}
          toggle={() => {
            if (!compact) setCollapsed(!collapsed);
            else if (drawerOpen) closeDrawer();
            else setOpenMenuAt(location);
          }} />
        <div className="page" ref={pageRef} inert={drawerOpen}>
          <PageReportContext.Provider value={<PageReport />}>
            {children}
          </PageReportContext.Provider>
        </div>
      </main>
    </div>
  );
}
