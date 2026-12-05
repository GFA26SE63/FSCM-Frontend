import { useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { downloadExcel } from '@/shared/lib/excel';
import { errorMessage } from '@/shared/api/errors';
import {
  Button,
  Callout,
  PageHeader,
  QueryState,
  Tabs,
} from '@/shared/ui';

import { canReadRankings } from '../api';
import {
  useProductRanking,
  useRankingFilters,
  useSalesRanking,
} from '../hooks';
import { RankingFilters } from '../components/RankingFilters';
import { SalesRankingTable } from '../components/SalesRankingTable';
import { ProductRankingTable } from '../components/ProductRankingTable';
import { MonthlySalesKpi } from '../components/MonthlySalesKpi';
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
  const {
    filters,
    tab,
    updateFilters,
    setTab,
    validationError,
  } = useRankingFilters();

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const sales = useSalesRanking(filters, tab === 'sales');
  const products = useProductRanking(filters, tab === 'products');

  const activeQuery = tab === 'sales' ? sales : products;

  async function handleExportExcel() {
    if (tab === 'sales' && sales.data) {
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
        actions={tab !== 'kpi' ? (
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
            <Button
              disabled={Boolean(validationError) || activeQuery.isFetching}
              onClick={() => void activeQuery.refetch()}
            >
              {activeQuery.isFetching ? 'Đang tải…' : 'Tải lại'}
            </Button>
          </div>
        ) : undefined}
      />

      {exportError && <Callout tone="danger">{exportError}</Callout>}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'kpi', label: 'Chỉ tiêu KPI bán hàng' },
          { key: 'sales', label: 'Xếp hạng nhân viên bán hàng' },
          { key: 'products', label: 'Sản phẩm bán chạy' },
        ]}
      />

      {tab === 'kpi' ? <MonthlySalesKpi /> : (
        <>
          <RankingFilters
            value={filters}
            productMode={tab === 'products'}
            error={validationError}
            onChange={updateFilters}
          />
          {!validationError && (
            tab === 'sales' ? (
              <QueryState query={sales}>
                {(report) => (
                  <>
                    <p className="muted small">Xếp theo doanh thu ghi nhận từ cao xuống thấp trong kỳ đã chọn.</p>
                    <SalesRankingTable rows={report.entries} filters={filters} />
                  </>
                )}
              </QueryState>
            ) : (
              <QueryState query={products}>
                {(report) => <ProductRankingTable rows={report.entries} quantityUnit={report.quantityUnit} />}
              </QueryState>
            )
          )}
        </>
      )}

    </>
  );
}
