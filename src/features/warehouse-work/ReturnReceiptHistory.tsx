import { Link } from 'react-router-dom';
import { formatInstantDateTime } from '@/shared/lib/dates';
import { SimpleTable } from '@/shared/ui';
import type { WarehouseReturn } from './returns';

/** Every collection of one return: the original receipt, then its supplements in order. */
export function ReturnReceiptHistory({ receipt, receiptPath, supplementsOnly = false }: {
  receipt: WarehouseReturn; receiptPath: (id: string, posted: boolean) => string; supplementsOnly?: boolean;
}) {
  const later = receipt.supplements.reduce((sum, row) => sum + row.receivedQuantity, 0);
  let remaining = receipt.expectedQuantity;
  const rows = [
    { id: receipt.id, code: receipt.code, kind: 'Phiếu gốc', posted: receipt.status === 'Posted', counting: false,
      at: receipt.firstPostedAt, quantity: receipt.receivedQuantity - later, reason: receipt.discrepancyReason },
    ...receipt.supplements.map(row => ({ id: row.receiptId, code: row.code, kind: `Bổ sung lần ${row.number}`,
      posted: row.status === 'Posted', counting: row.status !== 'Posted', at: row.postedAt, quantity: row.receivedQuantity, reason: row.discrepancyReason })),
  ].map(row => ({ ...row, remaining: remaining -= row.quantity })).slice(supplementsOnly ? 1 : 0);
  return <SimpleTable rows={rows} columns={[
    { header: 'Mã phiếu', cell: row => <Link className="warehouse-document-code" to={receiptPath(row.id, row.posted)}>{row.code}</Link> },
    { header: 'Loại phiếu', cell: row => row.kind },
    { header: 'Thời điểm ghi sổ', cell: row => row.counting ? 'Đang kiểm, chưa ghi sổ' : formatInstantDateTime(row.at) },
    { header: 'Số thùng nhận', align: 'right', cell: row => row.counting ? '—' : row.quantity },
    { header: 'Số còn thiếu', align: 'right', cell: row => row.counting ? '—' : row.remaining },
    { header: 'Lý do còn thiếu', cell: row => (row.remaining > 0 && row.reason) || '—' },
  ]} />;
}
