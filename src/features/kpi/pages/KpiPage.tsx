import { useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { useNavigate } from '@/shared/router/compat';
import { downloadExcel } from '@/shared/lib/excel';
import { formatDate } from '@/shared/lib';
import { errorMessage } from '@/shared/api/errors';
import {
  Button,
  Callout,
  PageHeader,
  QueryState,
  Tabs,
} from '@/shared/ui';

import { canManageKpi, canReadRankings } from '../api';
import {
  useProductRanking,
  useRankingFilters,
  useSalesKpi,
  useSalesRanking,
} from '../hooks';
import { RankingFilters } from '../components/RankingFilters';
import { SalesKpiTable } from '../components/SalesKpiTable';
import { SalesRankingTable } from '../components/SalesRankingTable';
import { ProductRankingTable } from '../components/ProductRankingTable';
import { KpiOrderBreakdownDialog } from '../components/KpiOrderBreakdownDialog';
import { KpiConfigDialog } from '../components/KpiConfigDialog';
import { MonthlySalesKpi } from '../components/MonthlySalesKpi';
import { kpiPercent, reportSearch } from '../filters';
import type { SalesKpiEntry } from '../types';
import '../kpi.css';

export function KpiPage() {
  const { user } = useAuth();

  // Reset phần giao diện khi thay tài khoản hoặc scope.
  const identity = JSON.stringify([
    user?.id,
    user?.role,
    user?.scope,
  ]);

  if (!canReadRankings(user)) {
    return (
      <Callout tone="danger">
        Bạn không có quyền xem báo cáo KPI và xếp hạng kinh doanh.
      </Callout>
    );
  }

  return <RankingPageContent key={identity} />;
}

function RankingPageContent() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    filters,
    tab,
    updateFilters,
    setTab,
    validationError,
  } = useRankingFilters();

  const [selectedEntry, setSelectedEntry] = useState<SalesKpiEntry | null>(null);
  const [configOpen, setConfigOpen] = useState<boolean>(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const kpi = useSalesKpi(filters, tab === 'kpi');
  const sales = useSalesRanking(filters, tab === 'sales');
  const products = useProductRanking(filters, tab === 'products');

  const activeQuery = tab === 'kpi' ? kpi : tab === 'sales' ? sales : products;
  const canConfig = canManageKpi(user);

  async function handleExportExcel() {
    if (tab === 'kpi' && kpi.data) {
      const report = kpi.data;
      const info = [
        `Kỳ ${filters.fromDate} – ${filters.toDate}`,
        `Phạm vi ${report.scope}`,
        `Cấu hình KPI v${report.configurationVersion} · Hiệu lực ${formatDate(report.configurationEffectiveFrom)}`,
      ];
      await downloadExcel(`bao-cao-kpi-${filters.fromDate}-${filters.toDate}.xlsx`, [{
        name: 'KPI Bán hàng',
        title: 'Báo cáo chỉ tiêu KPI bán hàng',
        info,
        blocks: [{
          columns: [
            { header: 'Nhân viên', width: 24 },
            { header: 'Mã nhóm', width: 14 },
            { header: 'Nhóm bán hàng', width: 24 },
            { header: 'Số đơn', numeric: true },
            { header: 'Doanh thu ghi nhận (đ)', numeric: true, width: 20 },
            { header: 'Hoàn thành KPI (%)', numeric: true, width: 16 },
            { header: 'Kết quả', width: 14 },
          ],
          rows: report.entries.map((e) => [
            e.salesUserName,
            e.salesGroupCode,
            e.salesGroupName,
            e.orders?.length ?? 0,
            e.recognizedRevenue,
            kpiPercent(e.overallCompletionRate),
            e.overallCompletionRate >= 1 ? 'Đạt' : 'Chưa đạt',
          ]),
        }],
      }, {
        name: 'Chỉ tiêu KPI',
        title: 'Chi tiết chỉ tiêu và trọng số KPI',
        info,
        blocks: [{
          columns: [
            { header: 'Nhân viên', width: 24 }, { header: 'Mã nhóm', width: 14 },
            { header: 'Chỉ tiêu', width: 32 }, { header: 'Đơn vị', width: 12 },
            { header: 'Mục tiêu / Mức tối đa', numeric: true, width: 20 },
            { header: 'Thực tế', numeric: true }, { header: 'Hoàn thành (%)', numeric: true },
            { header: 'Trọng số (%)', numeric: true }, { header: 'Điểm đóng góp', numeric: true },
          ],
          rows: report.entries.flatMap(e => (e.metrics ?? []).map(m => [
            e.salesUserName, e.salesGroupCode, m.name,
            m.unit === 'ratio' ? '%' : m.unit === 'order' ? 'Đơn' : 'Điểm bán',
            m.unit === 'ratio' ? kpiPercent(m.target) : m.target,
            m.unit === 'ratio' ? kpiPercent(m.actual) : m.actual,
            kpiPercent(m.completionRate), kpiPercent(m.weight), kpiPercent(m.weightedScore),
          ])),
        }],
      }]);
    } else if (tab === 'sales' && sales.data) {
      await downloadExcel(`xep-hang-sales-${filters.fromDate}-${filters.toDate}.xlsx`, [{
        name: 'Xếp hạng Sales',
        title: 'Xếp hạng nhân viên bán hàng',
        info: [`Kỳ: ${filters.fromDate} – ${filters.toDate}`, `Phạm vi: ${sales.data.scope}`],
        blocks: [{
          columns: [
            { header: 'Hạng', numeric: true, width: 8 },
            { header: 'Nhân viên', width: 24 },
            { header: 'Nhóm', width: 24 },
            { header: 'Số đơn', numeric: true },
            { header: 'Doanh thu ghi nhận (đ)', numeric: true, width: 20 },
          ],
          rows: sales.data.entries.map((e) => [
            e.rank, e.salesUserName, `${e.salesGroupCode} · ${e.salesGroupName}`, e.orderCount, e.recognizedRevenue,
          ]),
        }],
      }]);
    } else if (tab === 'products' && products.data) {
      await downloadExcel(`san-pham-ban-chay-${filters.fromDate}-${filters.toDate}.xlsx`, [{
        name: 'Sản phẩm bán chạy',
        title: 'Xếp hạng sản phẩm bán chạy',
        info: [`Kỳ: ${filters.fromDate} – ${filters.toDate}`, `Tiêu chí: ${products.data.criterion}`],
        blocks: [{
          columns: [
            { header: 'Hạng', numeric: true, width: 8 },
            { header: 'SKU', width: 16 },
            { header: 'Sản phẩm', width: 32 },
            { header: 'Ngành hàng', width: 20 },
            { header: 'Số đơn', numeric: true },
            { header: 'Số lượng (thùng)', numeric: true },
            { header: 'Trước giảm (đ)', numeric: true, width: 18 },
            { header: 'Doanh thu thuần (đ)', numeric: true, width: 20 },
          ],
          rows: products.data.entries.map((e) => [
            e.rank, e.sku, e.productName, e.categoryName ?? '', e.orderCount ?? 0,
            e.normalizedSoldQuantity, e.grossRevenue ?? 0, e.adjustedNetRevenue,
          ]),
        }],
      }]);
    }
  }

  return (
    <>
      <PageHeader
        title="Quản lý KPI & Xếp hạng kinh doanh"
        actions={
          <div className="row-wrap">
            <Button
              disabled={Boolean(validationError) || !activeQuery.data || activeQuery.isFetching}
              loading={exporting}
              onClick={() => {
                setExporting(true);
                setExportError('');
                void handleExportExcel().catch(error => setExportError(errorMessage(error)))
                  .finally(() => setExporting(false));
              }}
            >
              Xuất Excel
            </Button>
            {canConfig && (
              <Button
                onClick={() => setConfigOpen(true)}
              >
                Cấu hình trọng số KPI
              </Button>
            )}
            <Button
              disabled={Boolean(validationError) || activeQuery.isFetching}
              onClick={() => void activeQuery.refetch()}
            >
              {activeQuery.isFetching ? 'Đang tải…' : 'Tải lại'}
            </Button>
          </div>
        }
      />

      {exportError && <Callout tone="danger">{exportError}</Callout>}

      <RankingFilters
        value={filters}
        productMode={tab === 'products'}
        error={validationError}
        onChange={updateFilters}
      />

      {tab === 'kpi' && <MonthlySalesKpi />}
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'kpi', label: 'Chỉ tiêu KPI bán hàng' },
          { key: 'sales', label: 'Xếp hạng nhân viên bán hàng' },
          { key: 'products', label: 'Sản phẩm bán chạy' },
        ]}
      />

      {!validationError && (
        tab === 'kpi' ? (
          <QueryState query={kpi}>
            {(report) => (
              <>
                <p className="muted small">
                  {report.scope} · Cấu hình KPI v{report.configurationVersion} · Hiệu lực {formatDate(report.configurationEffectiveFrom)}
                </p>
                <SalesKpiTable
                  rows={report.entries}
                  onOpenOrders={(entry) => setSelectedEntry(entry)}
                  onOpenDetail={(entry) =>
                    navigate(
                      `/kpi/sales/${entry.salesUserId}/${entry.salesGroupId}${reportSearch(
                        filters,
                        'kpi',
                      )}`,
                    )
                  }
                />

                <KpiOrderBreakdownDialog
                  open={Boolean(selectedEntry)}
                  entry={selectedEntry}
                  fromDate={report.fromDate}
                  toDate={report.toDate}
                  onClose={() => setSelectedEntry(null)}
                />
              </>
            )}
          </QueryState>
        ) : tab === 'sales' ? (
          <QueryState query={sales}>
            {(report) => (
              <SalesRankingTable
                rows={report.entries}
                filters={filters}
              />
            )}
          </QueryState>
        ) : (
          <QueryState query={products}>
            {(report) => (
              <ProductRankingTable
                rows={report.entries}
                quantityUnit={report.quantityUnit}
              />
            )}
          </QueryState>
        )
      )}

      {canConfig && (
        <KpiConfigDialog
          open={configOpen}
          onClose={() => setConfigOpen(false)}
          onSaved={() => {
            void kpi.refetch();
          }}
        />
      )}
    </>
  );
}
