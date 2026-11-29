import type { CountEdit, CountEdits, CountInput, StocktakeLine, StocktakeStatus } from './types';

export const stocktakeStatusLabels: Record<StocktakeStatus, string> = {
  Draft: 'Nháp', Submitted: 'Chờ duyệt', Approved: 'Đã duyệt', Rejected: 'Từ chối', Cancelled: 'Đã hủy',
};

export function countEdits(lines: StocktakeLine[]): CountEdits {
  return Object.fromEntries(lines.map(line => [line.id, {
    quantity: line.actualQuantity == null ? '' : String(line.actualQuantity),
    reason: line.reason ?? '', labelIds: line.labels.filter(label => label.counted).map(label => label.id),
  }]));
}

export function qrQuantity(line: StocktakeLine, labelIds: string[]): number {
  if (new Set(labelIds).size !== labelIds.length) throw new Error(`${line.batchCode}: mã QR bị trùng.`);
  return labelIds.reduce((quantity, id) => {
    const label = line.labels.find(item => item.id === id);
    if (!label) throw new Error(`${line.batchCode}: mã QR không thuộc phạm vi kiểm kê.`);
    return quantity + label.quantity;
  }, 0);
}

export function toggleLabel(line: StocktakeLine, edit: CountEdit, id: string, checked: boolean): CountEdit {
  const labelIds = [...new Set(checked ? [...edit.labelIds, id] : edit.labelIds.filter(item => item !== id))];
  return { ...edit, labelIds, quantity: String(qrQuantity(line, labelIds)) };
}

export function scanLabel(lines: StocktakeLine[], edits: CountEdits, rawCode: string): CountEdits {
  const code = rawCode.trim();
  for (const line of lines.filter(item => item.qrTracked)) {
    const label = line.labels.find(item => item.qrCode === code);
    if (!label) continue;
    if (edits[line.id].labelIds.includes(label.id)) throw new Error('Thùng này đã được kiểm đếm.');
    return { ...edits, [line.id]: toggleLabel(line, edits[line.id], label.id, true) };
  }
  throw new Error('Mã QR không thuộc các lô trong phiếu kiểm kê này.');
}

export function countsPayload(lines: StocktakeLine[], edits: CountEdits, complete = false): CountInput[] {
  return lines.map(line => {
    const edit = edits[line.id];
    const raw = edit.quantity.trim();
    let actualQuantity: number | null = null;
    if (line.qrTracked) {
      const total = qrQuantity(line, edit.labelIds);
      if (edit.labelIds.length || raw !== '') actualQuantity = total;
    } else if (raw !== '') {
      actualQuantity = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(actualQuantity) || actualQuantity > 999999999) {
        throw new Error(`${line.batchCode}: số thùng phải là số nguyên hợp lệ từ 0 đến 999.999.999.`);
      }
    }
    if (complete && actualQuantity === null) throw new Error(`${line.batchCode}: chưa kiểm đếm.`);
    const reason = edit.reason.trim() || null;
    if (actualQuantity !== null && actualQuantity !== line.systemQuantity && !reason) {
      throw new Error(`${line.batchCode}: cần nhập lý do chênh lệch.`);
    }
    return { lineId: line.id, actualQuantity, reason, countedLabelIds: line.qrTracked ? [...edit.labelIds] : [] };
  });
}
