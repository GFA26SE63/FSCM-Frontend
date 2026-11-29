import { Button, Chip, DataTable, type Column } from '@/shared/ui';
import { formatMoney } from '@/shared/lib';
import { formatKpiRate } from '../filters';
import type { SalesKpiEntry } from '../types';

interface Props {
  rows: SalesKpiEntry[];
  onOpenOrders: (entry: SalesKpiEntry) => void;
  onOpenDetail: (entry: SalesKpiEntry) => void;
}

export function SalesKpiTable({ rows, onOpenOrders, onOpenDetail }: Props) {
  const columns: Column<SalesKpiEntry>[] = [
    {
      key: 'salesUserName',
      header: 'Nhân viên bán hàng',
      summaryWidth: '18%',
      text: (row) => row.salesUserName,
      render: (row) => (
        <button type="button" className="kpi-name" onClick={(event) => {
          event.stopPropagation();
          onOpenDetail(row);
        }}>
          {row.salesUserName}
        </button>
      ),
    },
    {
      key: 'group',
      header: 'Nhóm bán hàng',
      summaryWidth: '19%',
      text: (row) => [row.salesGroupCode, row.salesGroupName].filter(Boolean).join(' · '),
    },
    {
      key: 'recognizedRevenue',
      header: 'Doanh thu ghi nhận',
      summaryWidth: '15%',
      align: 'right',
      text: (row) => formatMoney(row.recognizedRevenue),
    },
    {
      key: 'metrics',
      header: 'Hoàn thành theo chỉ tiêu',
      text: (row) => (row.metrics ?? []).map((m) => `${m.name}: ${formatKpiRate(m.completionRate)}`).join(', '),
      render: (row) => row.metrics?.length ? (
        <ul className="kpi-metrics">
          {row.metrics.map((metric) => (
            <li key={metric.code}>
              <span>{metric.name}</span>
              <strong>{formatKpiRate(metric.completionRate)}</strong>
            </li>
          ))}
        </ul>
      ) : '—',
    },
    {
      key: 'overallCompletionRate',
      header: 'Điểm KPI',
      summaryWidth: '96px',
      align: 'right',
      text: (row) => formatKpiRate(row.overallCompletionRate),
      render: (row) => (
        <div className="kpi-result">
          <strong>{formatKpiRate(row.overallCompletionRate)}</strong>
          <Chip tone={row.overallCompletionRate >= 1 ? 'success' : 'warn'}>
            {row.overallCompletionRate >= 1 ? 'Đạt' : 'Chưa đạt'}
          </Chip>
        </div>
      ),
    },
  ];

  return (
    <div className="kpi-table">
      <DataTable
        stateKey="kpi"
        title="Bảng theo dõi KPI bán hàng"
        rows={rows}
        columns={columns}
        rowKey={(row) => `${row.salesUserId}:${row.salesGroupId}`}
        searchPlaceholder="Tên nhân viên bán hàng, mã hoặc tên nhóm…"
        onRowClick={onOpenDetail}
        excelFileName={null}
        rowActionsWidth="136px"
        rowActions={(row) => (
          <Button size="sm" variant="primary" onClick={() => onOpenOrders(row)}>
            Xem đơn hàng
          </Button>
        )}
        emptyText="Không có dữ liệu KPI được ghi nhận trong kỳ và phạm vi này."
      />
    </div>
  );
}
