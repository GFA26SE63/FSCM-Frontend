import { Link, useLocation } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasScreen } from '@/shared/auth/permissions';
import { canAccessReport, REPORT_TITLES } from '@/features/reports/reportLayout';
import type { ReportKind } from '@/features/reports/types';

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

export function PageReport() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [key, detail] = pathname.split('/').filter(Boolean);
  const report = !detail || pathname === '/orders/invoices' ? featureReports[key] : undefined;
  if (!report || !hasScreen(user, 'reports') || !canAccessReport(report.kind, user)) return null;
  return <Link className="btn page-report-link" to={`/reports?kind=${report.target ?? report.kind}`}>
    {report.label ?? REPORT_TITLES[report.kind]}
  </Link>;
}
