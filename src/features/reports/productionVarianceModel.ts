import { formatNumber, formatPercent } from '@/shared/lib';
import { daysBetween, formatDate } from '@/shared/lib/dates';
import type { ExcelSheet } from '@/shared/lib/excel';
import type { Tone } from '@/shared/ui/StatusChip';
import type { ProductionVarianceReportResult, ProductionVarianceStatus } from './types';

export function monthBounds(monthIso: string): { fromDate: string; toDate: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthIso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    fromDate: `${year}-${mm}-01`,
    toDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function productionVarianceRangeError(fromDate: string, toDate: string): string | null {
  if (!fromDate || !toDate) return 'Chọn đủ Từ ngày và Đến ngày.';
  const days = daysBetween(fromDate, toDate);
  if (!Number.isFinite(days)) return 'Ngày không hợp lệ.';
  if (days < 0 || days > 365) return 'Chọn khoảng ngày hợp lệ, tối đa 366 ngày.';
  return null;
}

export function formatSignedCartons(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (n > 0) return `+${formatNumber(n)} thùng`;
  return `${formatNumber(n)} thùng`;
}

export function formatFulfillmentRatio(pct: number | null | undefined): string {
  return pct == null || Number.isNaN(pct) ? '—' : formatPercent(pct, 2);
}

const STATUS_META: Record<ProductionVarianceStatus, { label: string; tone: Tone }> = {
  short: { label: 'Thiếu so với lịch', tone: 'danger' },
  on_target: { label: 'Đạt lịch', tone: 'ok' },
  over: { label: 'Vượt lịch', tone: 'info' },
  unscheduled: { label: 'Ngoài lịch', tone: 'warn' },
  unavailable: { label: 'Chưa đối chiếu', tone: 'neutral' },
};

export function varianceStatusMeta(status: ProductionVarianceStatus): { label: string; tone: Tone } {
  return STATUS_META[status] ?? { label: status, tone: 'neutral' };
}

export function buildProductionVarianceSheets(
  report: ProductionVarianceReportResult,
  filterInfo: string[],
): ExcelSheet[] {
  const s = report.summary;
  const info = [
    `Kỳ báo cáo: ${formatDate(report.fromDate)} – ${formatDate(report.toDate)}`,
    report.factoryAvailable ? 'Trạng thái nhà máy: Đã đồng bộ sản lượng thực tế' : 'Trạng thái nhà máy: Chưa lấy được dữ liệu thực tế (chỉ có số lập lịch)',
    ...filterInfo,
    ...report.notes,
  ];
  const label = (status: ProductionVarianceStatus) => varianceStatusMeta(status).label;
  const pctCell = (pct: number | null) => (pct == null ? null : pct);

  return [
    {
      name: 'Tổng hợp',
      title: 'Tổng hợp đối chiếu kế hoạch và thực tế sản xuất',
      info,
      blocks: [
        {
          columns: [
            { header: 'Chỉ tiêu', width: 34 },
            { header: 'Giá trị (thùng)', width: 18, numeric: true },
            { header: 'Ghi chú', width: 42 },
          ],
          rows: [
            ['Sản lượng lập lịch (Hệ thống)', s.scheduledCartons, 'Tổng lịch công bố hiệu lực trong kỳ (range > month > year)'],
            ['Thực tế theo lịch', s.actualScheduledCartons, 'Chỉ tính thùng gắn lịch sản xuất, không tính bổ sung'],
            ['Chênh lệch so với lịch', s.varianceCartons, 'Thực tế theo lịch − Lập lịch'],
            ['Tỷ lệ đạt kế hoạch (%)', pctCell(s.fulfillmentPercent), 'Thực tế theo lịch / Lập lịch × 100%'],
            ['Sản xuất bổ sung / ngoài lịch', s.actualSupplementalCartons, 'Thùng bổ sung hoặc tạo lô thủ công ngoài lịch'],
            ['Tổng thực tế sản xuất', s.actualTotalCartons, 'Theo lịch + Bổ sung / ngoài lịch'],
            ['Đang giữ tại nhà máy (Packed)', s.packedAtFactoryCartons, 'Chưa xuất xưởng, chưa gán kho nhận'],
            ['Đã xuất từ nhà máy', s.dispatchedFromFactoryCartons, 'Đã lập PXN rời nhà máy (đang giao + đã nhận)'],
            ['Kho đã thực nhận', s.receivedAtWarehouseCartons, 'Sau kiểm đếm và bù thiếu cùng pallet gốc'],
          ],
        },
      ],
    },
    {
      name: 'Theo SKU',
      title: 'Đối chiếu kế hoạch & thực tế theo SKU',
      info,
      blocks: [
        {
          columns: [
            { header: 'SKU', width: 16 },
            { header: 'Sản phẩm', width: 30 },
            { header: 'Lập lịch', numeric: true },
            { header: 'Thực tế theo lịch', numeric: true },
            { header: 'Bổ sung / ngoài lịch', numeric: true },
            { header: 'Tổng thực tế', numeric: true },
            { header: 'Chênh lệch', numeric: true },
            { header: '% Đạt', numeric: true },
            { header: 'Đã xuất NM', numeric: true },
            { header: 'Kho thực nhận', numeric: true },
            { header: 'Còn tại NM', numeric: true },
            { header: 'Trạng thái', width: 18 },
          ],
          rows: report.bySku.map((r) => [
            r.sku,
            r.productName,
            r.scheduledCartons,
            r.actualScheduledCartons,
            r.actualSupplementalCartons,
            r.actualTotalCartons,
            r.varianceCartons,
            pctCell(r.fulfillmentPercent),
            r.dispatchedCartons,
            r.receivedCartons,
            r.packedCartons,
            label(r.status),
          ]),
        },
      ],
    },
    {
      name: 'Theo Ngày',
      title: 'Chi tiết đối chiếu theo Ngày × SKU',
      info,
      blocks: [
        {
          columns: [
            { header: 'Ngày', width: 14 },
            { header: 'SKU', width: 16 },
            { header: 'Sản phẩm', width: 30 },
            { header: 'Lập lịch', numeric: true },
            { header: 'Thực tế theo lịch', numeric: true },
            { header: 'Bổ sung / ngoài lịch', numeric: true },
            { header: 'Tổng thực tế', numeric: true },
            { header: 'Chênh lệch', numeric: true },
            { header: '% Đạt', numeric: true },
            { header: 'Đã xuất NM', numeric: true },
            { header: 'Kho thực nhận', numeric: true },
            { header: 'Trạng thái', width: 18 },
          ],
          rows: report.byDate.map((r) => [
            formatDate(r.date),
            r.sku,
            r.productName,
            r.scheduledCartons,
            r.actualScheduledCartons,
            r.actualSupplementalCartons,
            r.actualTotalCartons,
            r.varianceCartons,
            pctCell(r.fulfillmentPercent),
            r.dispatchedCartons,
            r.receivedCartons,
            label(r.status),
          ]),
        },
      ],
    },
    {
      name: 'Theo Dây chuyền',
      title: 'Đối chiếu tải lập lịch V2 & thực tế theo Dây chuyền',
      info,
      blocks: [
        {
          title: 'Tổng hợp theo dây chuyền',
          columns: [
            { header: 'Mã line', width: 14 },
            { header: 'Tên dây chuyền', width: 24 },
            { header: 'Lập lịch', numeric: true },
            { header: 'Thực tế theo lịch', numeric: true },
            { header: 'Bổ sung / ngoài lịch', numeric: true },
            { header: 'Tổng thực tế', numeric: true },
            { header: 'Chênh lệch', numeric: true },
            { header: '% Đạt', numeric: true },
            { header: 'Trạng thái', width: 18 },
          ],
          rows: report.lineSummaries.map((l) => [
            l.productionLine,
            l.productionLineName,
            l.scheduledCartons,
            l.actualScheduledCartons,
            l.actualSupplementalCartons,
            l.actualTotalCartons,
            l.varianceCartons,
            pctCell(l.fulfillmentPercent),
            label(l.status),
          ]),
        },
        {
          title: 'Chi tiết Dây chuyền × SKU',
          columns: [
            { header: 'Dây chuyền', width: 22 },
            { header: 'SKU', width: 16 },
            { header: 'Sản phẩm', width: 28 },
            { header: 'Lập lịch', numeric: true },
            { header: 'Thực tế theo lịch', numeric: true },
            { header: 'Bổ sung / ngoài lịch', numeric: true },
            { header: 'Tổng thực tế', numeric: true },
            { header: 'Chênh lệch', numeric: true },
            { header: '% Đạt', numeric: true },
            { header: 'Trạng thái', width: 18 },
          ],
          rows: report.byLine.map((r) => [
            `${r.productionLine} · ${r.productionLineName}`,
            r.sku,
            r.productName,
            r.scheduledCartons,
            r.actualScheduledCartons,
            r.actualSupplementalCartons,
            r.actualTotalCartons,
            r.varianceCartons,
            pctCell(r.fulfillmentPercent),
            label(r.status),
          ]),
        },
      ],
    },
    {
      name: 'Theo Kho nhận',
      title: 'Tiến độ xuất và thực nhận theo Kho',
      info,
      blocks: [
        {
          columns: [
            { header: 'Mã kho', width: 14 },
            { header: 'Tên kho', width: 24 },
            { header: 'SKU', width: 16 },
            { header: 'Sản phẩm', width: 26 },
            { header: 'Lập lịch cho kho', numeric: true },
            { header: 'Đã xuất (theo lịch)', numeric: true },
            { header: 'Đã xuất (bổ sung)', numeric: true },
            { header: 'Kho nhận (theo lịch)', numeric: true },
            { header: 'Kho nhận (bổ sung)', numeric: true },
            { header: 'Đang đi / hao hụt', numeric: true },
            { header: 'Chênh lệch kho', numeric: true },
            { header: '% Đạt kho', numeric: true },
            { header: 'Trạng thái', width: 18 },
          ],
          rows: report.byWarehouse.map((w) => [
            w.warehouseCode,
            w.warehouseName,
            w.sku,
            w.productName,
            w.scheduledForWarehouseCartons,
            w.dispatchedScheduledCartons,
            w.dispatchedSupplementalCartons,
            w.receivedScheduledCartons,
            w.receivedSupplementalCartons,
            w.inTransitCartons,
            w.warehouseVarianceCartons,
            pctCell(w.warehouseFulfillmentPercent),
            label(w.status),
          ]),
        },
      ],
    },
  ];
}
