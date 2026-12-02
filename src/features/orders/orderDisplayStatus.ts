/** The eight milestones shown on the order list. Commands keep the server's business statuses. */
export const ORDER_DISPLAY_STATUSES = [
  'Ordered', 'Waiting Confirm', 'Confirmed', 'Picking', 'Issued', 'Delivering', 'Delivered', 'Completed',
] as const;

export type OrderDisplayStatus = (typeof ORDER_DISPLAY_STATUSES)[number];

export const ORDER_DISPLAY_STATUS_LABELS: Record<OrderDisplayStatus, string> = {
  Ordered: 'Đã đặt hàng',
  'Waiting Confirm': 'Chờ xác nhận',
  Confirmed: 'Đã xác nhận',
  Picking: 'Đang soạn hàng',
  Issued: 'Đã xuất kho',
  Delivering: 'Đang giao',
  Delivered: 'Đã giao',
  Completed: 'Hoàn tất',
};
