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
  const reportPage = [
    'dashboard', 'reports', 'warehouse-report', 'kpi', 'allocation-comparison', 'production-plans', 'allocation', 'orders',
    'warehouse-outbound', 'warehouse-inbound', 'warehouse-transfers', 'warehouse-factory-requests',
    'warehouse-receipts', 'warehouse-issues', 'warehouse-trace',
  ].includes(pathname.split('/')[1]);
  const warehousePage = reportPage && pathname.split('/')[1].startsWith('warehouse-') && !pathname.startsWith('/warehouse-report');
  const location = pathname + search;
  const menuOpen = reportPage && openMenuAt === location;

  return (
    <div className={`app-shell${reportPage ? ' app-shell-report' : ''}${warehousePage ? ' app-shell-warehouse' : ''}${menuOpen ? ' report-menu-open' : ''}`}
      onKeyDown={menuOpen ? (event) => { if (event.key === 'Escape') setOpenMenuAt(''); } : undefined}>
      <Sidebar onNavigate={() => setOpenMenuAt('')} />
      <main className="app-main">
        <Topbar reportMenu={reportPage ? {
          open: menuOpen, toggle: () => setOpenMenuAt(menuOpen ? '' : location),
        } : undefined} />
        <div className="page" ref={pageRef}>
          {children}
        </div>
      </main>
    </div>
  );
}
