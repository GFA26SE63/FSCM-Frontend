import { http, post } from '@/shared/api/http';

export type ReplenishmentStatus = 'Pending' | 'Approved' | 'InProduction' | 'Completed' | 'Rejected' | 'Cancelled';

export interface ReplenishmentRequest {
  id: string;
  code: string;
  source: 'Claim' | 'Manual';
  /** Trống khi tạo thủ công, không gắn với khiếu nại. */
  claimId?: string | null;
  orderCode?: string | null;
  orderId?: string | null;
  reason?: string | null;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseCode: string;
  quantity: number;
  status: ReplenishmentStatus;
  note?: string | null;
  reviewNote?: string | null;
  factoryBatchCode?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  version: number;
}

export const replenishmentStatusLabels: Record<ReplenishmentStatus, string> = {
  Pending: 'Chờ duyệt',
  Approved: 'Đã duyệt, chờ sản xuất',
  InProduction: 'Đang sản xuất',
  Completed: 'Đã sản xuất',
  Rejected: 'Từ chối',
  Cancelled: 'Đã hủy',
};

/** Trạng thái còn hiệu lực: một ca giao bù chỉ có tối đa một yêu cầu ở nhóm này. */
export const isOpenReplenishment = (status: ReplenishmentStatus) =>
  status === 'Pending' || status === 'Approved' || status === 'InProduction';

export interface ReplenishmentOptions {
  warehouses: { id: string; code: string; name: string }[];
  products: { id: string; sku: string; name: string }[];
  /** Danh sách cấu hình được; "Khác" luôn ở cuối và bắt buộc ghi chú. */
  reasons: string[];
}

export interface ReplenishmentShortage {
  claimId: string;
  orderCode: string;
  orderId?: string;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseCode: string;
  outstanding: number;
  /** Tồn khả dụng của kho + SKU, dùng chung cho mọi ca cùng kho và SKU. */
  available: number;
  /** Số thùng còn thiếu sau khi trừ tồn theo thứ tự đơn. */
  suggested: number;
  hasOpenRequest: boolean;
}

const base = '/replenishment-requests';
export const replenishmentApi = {
  list: () => http.get<ReplenishmentRequest[]>(base).then(response => response.data),
  shortages: () => http.get<ReplenishmentShortage[]>(`${base}/shortages`).then(response => response.data),
  createBatch: (body: { claimIds: string[]; note?: string }) => post<ReplenishmentRequest[]>(`${base}/batch`, body),
  options: () => http.get<ReplenishmentOptions>(`${base}/options`).then(response => response.data),
  createManual: (body: { warehouseId: string; productId: string; quantity: number; reason: string; note?: string }) =>
    post<ReplenishmentRequest>(`${base}/manual`, body),
  create: ({ claimId, ...body }: { claimId: string; quantity: number; note?: string }) =>
    post<ReplenishmentRequest>(`${base}/claims/${claimId}`, body),
  review: ({ id, ...body }: { id: string; expectedVersion: number; approved: boolean; note: string }) =>
    post<ReplenishmentRequest>(`${base}/${id}/review`, body),
  cancel: ({ id, expectedVersion }: { id: string; expectedVersion: number }) =>
    post<ReplenishmentRequest>(`${base}/${id}/cancel`, { expectedVersion }),
};
