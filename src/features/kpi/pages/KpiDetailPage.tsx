import { useAuth } from '@/shared/auth/AuthContext';
import { Navigate, useParams } from '@/shared/router/compat';
import {
  Button,
  Callout,
  Card,
  Fields,
  PageHeader,
  QueryState,
} from '@/shared/ui';
import { formatDate, formatMoney } from '@/shared/lib';

import { canReadRankings } from '../api';
import { reportSearch } from '../filters';
import { listHref } from '@/shared/router/listState';
import {
  useRankingFilters,
  useSalesRanking,
} from '../hooks';
import type { RankingTab, ReportFilters } from '../types';

/** Quay về đúng màn hình KPI đã mở (kèm tìm kiếm / trang của bảng); không có thì dựng từ bộ lọc hiện tại. */
function kpiBack(filters: ReportFilters, tab: RankingTab): string {
  const remembered = listHref('/kpi');
  const rememberedTab = new URLSearchParams(remembered.split('?')[1] ?? '').get('tab');
  return remembered !== '/kpi' && rememberedTab === tab ? remembered : `/kpi${reportSearch(filters, tab)}`;
}

export function KpiDetailPage() {
  const { user } = useAuth();

  if (!canReadRankings(user)) {
    return (
      <Callout tone="danger">
        Bạn không có quyền xem báo cáo.
      </Callout>
    );
  }

  return (
    <RankingDetailRouter
      key={JSON.stringify([user?.id, user?.role, user?.scope])}
    />
  );
}

function RankingDetailRouter() {
  const { tab } = useRankingFilters();

  if (tab === 'sales') {
    return <SalesRankingDetail />;
  }

  return <Navigate to="/kpi" replace />;
}

function SalesRankingDetail() {
  const { salesUserId = '', groupId = '' } = useParams();
  const { filters, validationError } = useRankingFilters();
  const query = useSalesRanking(filters);

  const back = kpiBack(filters, 'sales');

  if (validationError) {
    return (
      <>
        <PageHeader back={back} title="Bộ lọc không hợp lệ" />
        <Callout tone="danger">{validationError}</Callout>
      </>
    );
  }

  return (
    <QueryState query={query}>
      {(report) => {
        const row = report.entries.find(
          (item) =>
            item.salesUserId === salesUserId &&
            item.salesGroupId === groupId,
        );

        if (!row) {
          return (
            <>
              <PageHeader
                back={back}
                title="Chi tiết xếp hạng nhân viên bán hàng"
                subtitle={`Kỳ báo cáo: ${formatDate(report.fromDate)} – ${formatDate(report.toDate)}`}
                actions={
                  <Button
                    disabled={query.isFetching}
                    onClick={() => void query.refetch()}
                  >
                    Tải lại
                  </Button>
                }
              />
              <Callout tone="warn">
                Không có dữ liệu nhân viên bán hàng này trong kỳ hoặc phạm vi báo cáo hiện tại.
              </Callout>
            </>
          );
        }

        return (
          <>
            <PageHeader
              back={back}
              title={`Chi tiết xếp hạng nhân viên bán hàng · ${row.salesUserName}`}
              subtitle={`Kỳ báo cáo: ${formatDate(report.fromDate)} – ${formatDate(report.toDate)}`}
              actions={
                <Button
                  disabled={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  Tải lại
                </Button>
              }
            />

            <Card title={row.salesUserName}>
              <Fields
                cols={2}
                items={[
                  { label: 'Thứ hạng', value: `#${row.rank}` },
                  {
                    label: 'Nhóm bán hàng',
                    value: `${row.salesGroupCode} · ${row.salesGroupName}`,
                  },
                  {
                    label: 'Số đơn ghi nhận',
                    value: row.orderCount,
                  },
                  {
                    label: 'Doanh thu ghi nhận',
                    value: formatMoney(row.recognizedRevenue),
                  },
                ]}
              />
            </Card>
          </>
        );
      }}
    </QueryState>
  );
}
