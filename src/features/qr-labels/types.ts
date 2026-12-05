export const QR_LABEL_STATUSES = ['Available', 'Picked', 'InTransit', 'Delivered', 'Missing', 'Invalidated', 'Split'] as const;

export interface QrLabel {
  id: string;
  qrCode: string;
  qrPayload: string;

  batchId: string;
  batchCode: string;

  warehouseId: string;
  warehouseCode: string;

  productId: string;
  sku: string;
  productName: string;

  productionDate: string;
  expirationDate: string;

  goodsReceiptId: string | null;
  receiptCode: string | null;
  currentPalletCode?: string | null;
  originalPalletCode?: string | null;

  quantity: number;
  status: string;

  parentLabelId: string | null;
  parentQrCode: string | null;

  rootLabelId: string;
  rootQrCode: string;

  blobUrl: string | null;
  version: number;

  generatedAt: string;
  updatedAt: string;
  invalidatedAt: string | null;
}

export interface QrLabelEvent {
  id: string;
  labelId?: string | null;
  operationKey: string;
  eventType: string;

  warehouseId: string;
  warehouseCode: string;

  fromStatus: string;
  toStatus: string;

  quantity: number;
  referenceCode: string | null;
  note: string | null;

  performedByUserId: string;
  occurredAt: string;
}

export interface QrLabelDetail {
  label: QrLabel;
  lineage: QrLabel[];
  events: QrLabelEvent[];
}

export interface GenerateQrLabelRequest {
  batchId: string;
  quantity: number;
  blobUrl?: string | null;
}

export type PrintTarget =
  | {
      kind: 'label';
      qrCode: string;
    }
  | {
      kind: 'batch';
      batchId: string;
      /** Only these labels are kept from the batch document (the status tab in view); all when omitted. */
      qrCodes?: string[];
    };

export function isPrintableLabel(label: QrLabel): boolean {
  return (
    label.status !== 'Invalidated' &&
    label.status !== 'Split' &&
    label.invalidatedAt === null
  );
}

export function labelStatusText(status: string): string {
  const labels: Record<string, string> = {
    Available: 'Sẵn sàng',
    Locked: 'Đã khóa',
    UnassignedLock: 'Chưa xác định thùng khóa',
    Picked: 'Đã soạn',
    InTransit: 'Đang giao',
    Delivered: 'Đã giao',
    Missing: 'Thiếu',
    Invalidated: 'Đã vô hiệu hóa',
    Split: 'Đã tách · chỉ lưu lịch sử',
    Quarantined: 'Cách ly / đã khóa',
  };

  return labels[status] ?? status;
}

/** Backend uses one `Missing` status for both sources; the latest event into Missing tells them apart. */
export function missingSourceText(events: QrLabelEvent[]): string | null {
  const last = events
    .filter(event => event.toStatus === 'Missing')
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0];
  if (!last) return null;
  return last.eventType === 'StocktakeMissing' ? 'Thiếu khi kiểm kho' : 'Thiếu khi giao';
}
export interface QrGenerationCapacity {
  batchId: string;
  physicalQuantity: number;
  labelledQuantity: number;
  unlabelledQuantity: number;
}
