export interface WarehousePalletSummary { id: string; warehouseId: string; code: string; version: number; cartonCount: number }
export interface WarehousePalletDetail {
  id: string; warehouseId: string; code: string; version: number; contentToken: string;
  cartons: { code: string; batchId: string; batchCode: string; sku: string; status: string; expirationDate: string }[];
}
export type PalletPickMode = 'Full' | 'Negative';
export const PALLET_OPERATION_LIMIT = 1000;
export interface PalletPickPayload { palletCode: string; contentToken: string; mode: PalletPickMode; quantity: number; excludedCartonCodes: string[]; expectedVersion: number }
export interface PalletMovePayload { warehouseId: string; sourceCode: string | null; destinationCode: string; sourceToken: string | null; destinationToken: string; cartonCodes: string[]; moveAll: boolean }

/** Scans must identify real, distinct cartons; never silently deduplicate a scan. */
export function addCartonScan(codes: string[], input: string, pallet?: WarehousePalletDetail): string[] {
  const code = input.trim();
  if (!code) throw new Error('Nhập mã thùng.');
  if (codes.includes(code)) throw new Error(`Thùng ${code} đã được quét.`);
  if (pallet && !pallet.cartons.some(c => c.code === code)) throw new Error(`Thùng ${code} không thuộc pallet ${pallet.code}.`);
  return [...codes, code];
}

export function buildPalletPick(pallet: WarehousePalletDetail, mode: PalletPickMode, quantity: number, retained: string[], version: number): PalletPickPayload {
  if (pallet.cartons.length > PALLET_OPERATION_LIMIT) throw new Error('Chỉ soạn pallet tối đa 1000 thùng. Tách thành pallet nhỏ hơn trước khi soạn.');
  if (!pallet.contentToken || !pallet.cartons.length) throw new Error('Pallet trống. Quét lại pallet có thùng để soạn.');
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Số thùng lấy phải là số nguyên dương.');
  if (mode === 'Full') {
    if (quantity !== pallet.cartons.length || retained.length) throw new Error('Lấy nguyên pallet phải lấy toàn bộ thùng.');
  } else {
    if (!retained.length) throw new Error('Quét ít nhất một thùng giữ lại trên pallet.');
    const verified = retained.reduce<string[]>((codes, code) => addCartonScan(codes, code, pallet), []);
    if (quantity !== pallet.cartons.length - verified.length) throw new Error('Số thùng lấy phải đúng bằng tổng thùng trừ số thùng giữ lại đã quét.');
  }
  if (pallet.cartons.some(carton => !retained.includes(carton.code) && carton.status !== 'Available')) {
    throw new Error('Để lại các thùng bị khóa hoặc không khả dụng khi lấy một phần pallet.');
  }
  return { palletCode: pallet.code, contentToken: pallet.contentToken, mode, quantity, excludedCartonCodes: [...retained], expectedVersion: version };
}

export function buildPalletMove(warehouseId: string, source: WarehousePalletDetail | undefined, destination: WarehousePalletDetail, codes: string[], moveAll: boolean): PalletMovePayload {
  if (!warehouseId || destination.warehouseId !== warehouseId || source && source.warehouseId !== warehouseId) throw new Error('Các pallet phải thuộc kho đang chọn.');
  if (source?.code === destination.code) throw new Error('Pallet nguồn và đích phải khác nhau.');
  if (!destination.contentToken || source && !source.contentToken) throw new Error('Quét lại pallet trước khi chuyển.');
  if (moveAll && !source) throw new Error('Quét pallet nguồn để chuyển toàn bộ.');
  if ((moveAll ? source!.cartons.length : codes.length) > PALLET_OPERATION_LIMIT) throw new Error('Mỗi lần chuyển tối đa 1000 thùng. Quét một phần thùng để chia nhỏ thao tác.');
  const verified = codes.reduce<string[]>((items, code) => addCartonScan(items, code, source), []);
  if (moveAll ? !source?.cartons.length : !verified.length) throw new Error('Quét ít nhất một thùng cần chuyển.');
  if (verified.some(code => destination.cartons.some(c => c.code === code))) throw new Error('Thùng đã thuộc pallet đích.');
  return { warehouseId, sourceCode: source?.code ?? null, destinationCode: destination.code, sourceToken: source?.contentToken ?? null, destinationToken: destination.contentToken, cartonCodes: moveAll ? [] : verified, moveAll };
}

export interface PalletOperation { fingerprint: string; operationId: string }
/** Include version and snapshot tokens in the fingerprint. An uncertain retry reuses the exact request ID. */
export function palletOperation(previous: PalletOperation | null, scope: string, payload: unknown, newId: () => string = () => crypto.randomUUID()): PalletOperation {
  const fingerprint = JSON.stringify([scope, payload]);
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, operationId: newId() };
}
