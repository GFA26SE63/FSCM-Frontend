import { useState, type ReactNode } from 'react';
import { useLocation } from '@/shared/router/compat';
import { useListContextRestoration } from './useListContextRestoration';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

/** Authenticated shell: sidebar (menu by role) + top bar + routed page. */
export function AppLayout({ children }: { children: ReactNode }) {
  const pageRef = useListContextRestoration();
  const { pathname, search } = useLocation();
  const [openMenuAt, setOpenMenuAt] = useState('');
  const warehousePage = pathname.split('/')[1].startsWith('warehouse-') && !pathname.startsWith('/warehouse-report');
  const location = pathname + search;
  const menuOpen = openMenuAt === location;

  return (
    <div className={`app-shell app-shell-report${warehousePage ? ' app-shell-warehouse' : ''}${menuOpen ? ' report-menu-open' : ''}`}
      onKeyDown={menuOpen ? (event) => { if (event.key === 'Escape') setOpenMenuAt(''); } : undefined}>
      <Sidebar onNavigate={() => setOpenMenuAt('')} />
      <main className="app-main">
        <Topbar reportMenu={{
          open: menuOpen, toggle: () => setOpenMenuAt(menuOpen ? '' : location),
        }} />
        <div className="page" ref={pageRef}>
          {children}
        </div>
      </main>
    </div>
  );
}
