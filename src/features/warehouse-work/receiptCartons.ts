import type { SimpleColumn } from '@/shared/ui';
import type { FactoryReceiptGroup, HistoryDoc } from './receiptHistoryModel';
import type { TransferReceiptCarton } from './TransferReceipt';

interface ReceiptCartonCounts {
  expected: number | null;
  received: number;
  missing: number;
  damaged: number;
}

const fields = [
  ['expected', 'Dự kiến'], ['received', 'Đã nhận'], ['missing', 'Thiếu'], ['damaged', 'Hỏng'],
] as const;

export function receiptCartonColumns<T>(counts: (row: T) => ReceiptCartonCounts, damagedHeader = 'Hỏng'): SimpleColumn<T>[] {
  return fields.map(([key, header]) => ({
    header: key === 'damaged' ? damagedHeader : header,
    headerGroup: 'Số thùng',
    align: 'center',
    width: '76px',
    cell: row => counts(row)[key] ?? '—',
  }));
}

export function factoryReceiptCounts(docs: HistoryDoc[], group?: FactoryReceiptGroup | null): ReceiptCartonCounts {
  const lineCount = docs.reduce((sum, doc) => sum + plannedCartons(doc), 0);
  const pallets = group?.pallets ?? [];
  const missing = pallets.reduce((sum, pallet) => sum + pallet.missing, 0);
  const damaged = pallets.reduce((sum, pallet) => sum + pallet.damaged, 0);
  const accepted = pallets.reduce((sum, pallet) => sum + pallet.accepted, 0);
  const received = Math.max(accepted, lineCount);
  return {
    expected: group?.expectedCartons ?? (lineCount || missing || damaged ? received + missing + damaged : null),
    received, missing, damaged,
  };
}

export function plannedCartons(doc: { lines: { quantity: number }[] }): number {
  return doc.lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function transferReceiptCounts(doc: { lines: { quantity: number }[]; cartons: TransferReceiptCarton[]; document: { status: string } }): ReceiptCartonCounts {
  const expected = plannedCartons(doc);
  const damaged = doc.cartons.filter(carton => carton.receiptDisposition === 'Damaged').length;
  const missing = doc.cartons.filter(carton => carton.receiptDisposition === 'Missing').length;
  const received = doc.cartons.filter(carton => carton.receiptDisposition === 'Accepted' || (!carton.receiptDisposition && carton.scannedAt)).length;
  return { expected, received: !doc.cartons.length && doc.document.status === 'Posted' ? expected : received, missing, damaged };
}
