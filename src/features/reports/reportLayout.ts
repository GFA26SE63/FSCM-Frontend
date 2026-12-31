import type { CurrentUser } from '@/shared/auth/authApi';
import { hasOperation } from '@/shared/auth/permissions';
import { statusLabels } from '@/shared/lib/status';
import type { ReportKind } from './types';

export function summaryColumns(count: number, perRow = 6) {
  if (count <= 0) return 1;
  return count <= perRow ? count : Math.ceil(count / 2);
}

export const REPORT_TITLES: Record<ReportKind, string> = {
  financial: 'Báo cáo tài chính',
  'picking-lot-differences': 'Chênh lệch giá khi đổi lô',
  receivables: 'Báo cáo công nợ',
  promotions: 'Báo cáo khuyến mãi',
  loyalty: 'Báo cáo quà và điểm',
  claims: 'Báo cáo khiếu nại',
  fulfillment: 'Báo cáo vận tải',
  'inventory-risk': 'Báo cáo hủy hàng',
  'production-variance': 'Đối chiếu kế hoạch sản xuất',
};

const REPORT_OPERATIONS: Record<ReportKind, string> = {
  financial: 'api:BusinessReports.Financial',
  'picking-lot-differences': 'api:BusinessReports.PickingLotDifferences',
  receivables: 'api:BusinessReports.Receivables',
  promotions: 'api:BusinessReports.Promotions',
  loyalty: 'api:BusinessReports.Loyalty',
  claims: 'api:BusinessReports.Claims',
  fulfillment: 'api:BusinessReports.Fulfillment',
  'inventory-risk': 'api:BusinessReports.InventoryRisk',
  'production-variance': 'api:BusinessReports.ProductionVariance',
};

const ALIAS_MAP: Record<string, { kind: ReportKind; initialTab?: string }> = {
  financial: { kind: 'financial' },
  'picking-lot-differences': { kind: 'picking-lot-differences' },
  receivables: { kind: 'receivables' },
  promotions: { kind: 'promotions' },
  loyalty: { kind: 'loyalty' },
  redemptions: { kind: 'loyalty', initialTab: 'redemptions' },
  claims: { kind: 'claims' },
  fulfillment: { kind: 'fulfillment' },
  'inventory-risk': { kind: 'inventory-risk' },
  disposals: { kind: 'inventory-risk', initialTab: 'disposals' },
  'production-variance': { kind: 'production-variance' },
};

export function normalizeReportKind(requested: string | null, user: CurrentUser | null): { kind: ReportKind; initialTab?: string } {
  if (requested && Object.prototype.hasOwnProperty.call(ALIAS_MAP, requested)) return ALIAS_MAP[requested];
  const preferred = user?.role === 'WarehouseKeeper' ? 'inventory-risk' : 'financial';
  if (canAccessReport(preferred, user)) return { kind: preferred };

  const available = (Object.keys(REPORT_OPERATIONS) as ReportKind[]).find(kind => canAccessReport(kind, user));
  return { kind: available ?? preferred };
}

export function canAccessReport(kind: ReportKind, user: CurrentUser | null): boolean {
  return hasOperation(user, REPORT_OPERATIONS[kind]);
}

export const STATUS_LABELS: Record<string, string> = {
  ...statusLabels.order,
  Pending: 'Chờ duyệt',
  Approved: 'Đã duyệt',
  Delivered: 'Đã giao',
  Completed: 'Hoàn tất',
  Rejected: 'Từ chối',
  Cancelled: 'Đã hủy',
  PendingRefund: 'Chờ chuyển hoàn',
  AwaitingVerification: 'Chờ xác minh hoàn tiền',
  EvidenceRejected: 'Từ chối chứng từ',
  Refunded: 'Đã hoàn tiền',
  Current: 'Chưa đến hạn',
  Overdue_1_7: 'Quá hạn 1–7 ngày',
  Overdue_8_30: 'Quá hạn 8–30 ngày',
  Overdue_31_Plus: 'Quá hạn > 30 ngày',
  Settled: 'Đã tất toán',
  Unpaid: 'Chưa thanh toán',
  PartiallyPaid: 'Thanh toán một phần',
  Paid: 'Đã thanh toán',
  Overdue: 'Quá hạn',
  Prepaid: 'Trả trước',
  Credit: 'Công nợ',
  Campaign: 'Chiến dịch KM',
  ShelfLife: 'Giảm theo HSD',
  Combined: 'Kết hợp CTKM + HSD',
  Earned: 'Tích điểm',
  EarnedAdjusted: 'Điều chỉnh điểm tích',
  RedemptionHeld: 'Giữ điểm đổi quà',
  RedemptionRejected: 'Hoàn điểm từ chối',
  RedemptionCompleted: 'Hoàn tất đổi quà',
  PendingEarn: 'Điểm chờ cộng',
  PendingEarnCancelled: 'Hủy điểm chờ',
  Expired: 'Đã hết hạn',
  NearExpiry: 'Cận hạn',
  Complaint: 'Khiếu nại',
  Return: 'Trả hàng',
  DamagedCollection: 'Thu hồi hàng hỏng',
  DebtOffset: 'Cấn trừ công nợ',
  Refund: 'Hoàn tiền mặt',
  Open: 'Đang mở',
  UnderReview: 'Đang xem xét',
  CollectionPending: 'Chờ thu hồi',
  Resolved: 'Đã xử lý',
  Closed: 'Đã đóng',
  WaitingToPick: 'Chờ soạn hàng',
  Ready: 'Sẵn sàng xuất',
  Issued: 'Đã xuất kho',
  Delivering: 'Đang giao hàng',
  Received: 'Đã nhận hàng',
  Exception: 'Ngoại lệ',
  InProgress: 'Đang soạn',
  Posted: 'Đã ghi sổ',
  Requested: 'Đã yêu cầu',
  InTransit: 'Đang vận chuyển',
  Active: 'Đang khóa',
  Released: 'Đã mở khóa',
  WrittenOff: 'Đã tiêu hủy',
  Damaged: 'Hư hỏng',
  QualityHold: 'Chờ kiểm tra CL',
  Recall: 'Thu hồi',
  Other: 'Khác',
};

export function labelOf(code?: string | null): string {
  if (!code) return '—';
  return STATUS_LABELS[code] ?? code;
}

export function rangeError(fromDate: string, toDate: string): string | null {
  if (!fromDate || !toDate) return 'Chọn đủ Từ ngày và Đến ngày.';
  const days = (Date.parse(toDate) - Date.parse(fromDate)) / 86_400_000;
  if (!Number.isFinite(days)) return 'Ngày không hợp lệ.';
  if (days < 0 || days > 366) return 'Chọn khoảng ngày hợp lệ, tối đa 367 ngày.';
  return null;
}
