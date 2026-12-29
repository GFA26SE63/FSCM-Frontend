import type { FiscalYearConfig, ReturnReason } from './types';

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function monthSpan(startDate: string, endDate: string): number {
  const [sy, sm] = startDate.split('-').map(Number);
  const [ey, em] = endDate.split('-').map(Number);
  return (ey - sy) * 12 + em - sm + 1;
}

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

/** Mirrors Backend FiscalCalendar.Normalize so administrators see invalid ranges before saving. */
export function fiscalYearsError(years: FiscalYearConfig[]): string | undefined {
  if (years.length > 50) return 'Chỉ cấu hình tối đa 50 năm tài chính.';
  const normalized = years.map(y => ({ ...y, code: y.code.trim().toUpperCase() }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (const year of normalized) {
    if (year.code.length < 1 || year.code.length > 20) return 'Mã năm tài chính phải có từ 1 đến 20 ký tự.';
    if (!isoDateRegex.test(year.startDate) || !isoDateRegex.test(year.endDate))
      return `${year.code}: Nhập đầy đủ Từ ngày và Tới ngày.`;
    const [sy, sm, sd] = year.startDate.split('-').map(Number);
    const [ey, em, ed] = year.endDate.split('-').map(Number);
    if (!sy || !sm || sd !== 1) return `${year.code}: Từ ngày phải là ngày đầu tháng.`;
    if (!ey || !em || ed !== daysInMonth(ey, em) || ey >= 9999)
      return `${year.code}: Tới ngày phải là ngày cuối tháng.`;
    const span = monthSpan(year.startDate, year.endDate);
    if (year.endDate <= year.startDate || span < 1 || span > 12)
      return `${year.code}: Năm tài chính phải dài từ 1 đến 12 tháng.`;
    const ms = Date.parse(year.closingAt);
    if (!Number.isFinite(ms)) return `${year.code}: Nhập thời điểm chốt sổ hợp lệ.`;
    const vnClosingDate = new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
    if (vnClosingDate < year.endDate)
      return `${year.code}: Thời điểm chốt sổ phải từ ngày ${year.endDate.slice(8)}/${year.endDate.slice(5, 7)}/${year.endDate.slice(0, 4)} trở đi.`;
  }
  if (new Set(normalized.map(y => y.code)).size !== normalized.length)
    return 'Mã năm tài chính không được trùng nhau.';
  for (let i = 1; i < normalized.length; i++) {
    if (normalized[i].startDate <= normalized[i - 1].endDate)
      return `${normalized[i - 1].code} và ${normalized[i].code} bị chồng lấn thời gian.`;
  }
}

export function nextFiscalYearSuggestion(years: FiscalYearConfig[], now = new Date()): FiscalYearConfig {
  const vnYear = Number(new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 4));
  let start = `${vnYear}-01-01`;
  let end = `${vnYear}-12-31`;
  const sorted = [...years].sort((a, b) => a.endDate.localeCompare(b.endDate));
  const last = sorted[sorted.length - 1];
  if (last && isoDateRegex.test(last.endDate)) {
    const [ey, em, ed] = last.endDate.split('-').map(Number);
    const nextStart = new Date(Date.UTC(ey, em - 1, ed + 1));
    const sy = nextStart.getUTCFullYear();
    const sm = nextStart.getUTCMonth();
    const nextEnd = new Date(Date.UTC(sy, sm + 12, 0));
    start = nextStart.toISOString().slice(0, 10);
    end = nextEnd.toISOString().slice(0, 10);
  }
  const [cy, cm, cd] = end.split('-').map(Number);
  const closeDate = new Date(Date.UTC(cy, cm - 1, cd + 5)).toISOString().slice(0, 10);
  const used = new Set(years.map(y => y.code.trim().toUpperCase()));
  let suffix = Number(start.slice(0, 4)) || vnYear;
  let code = `FY${suffix}`;
  while (used.has(code)) code = `FY${++suffix}`;
  return { code, startDate: start, endDate: end, closingAt: `${closeDate}T17:00:00+07:00` };
}

export const validAllocationCutoffs = (slots: string[]): boolean =>
  slots.length >= 1 && slots.length <= 24 && slots.every(slot => /^([01]\d|2[0-3]):[0-5]\d$/.test(slot))
    && slots.every((slot, index) => index === 0 || slots[index - 1] < slot);

/** Compare the decimals actually serialized to JSON, avoiding binary floating point sums. */
export function validAllocationWeights(values: string[]): boolean {
  if (values.length !== 3 || values.some((v) => !v.trim() || !Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 1)) return false;
  const decimals = values.map((v) => {
    const [mantissa, exponent = '0'] = String(Number(v)).split('e');
    const fraction = (mantissa.split('.')[1] ?? '').length;
    return { digits: BigInt(mantissa.replace('.', '')), scale: fraction - Number(exponent) };
  });
  const scale = Math.max(0, ...decimals.map((v) => v.scale));
  return decimals.reduce((sum, v) => sum + v.digits * 10n ** BigInt(scale - v.scale), 0n) === 10n ** BigInt(scale);
}

export const validMinutes = (value: string): boolean =>
  value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 2147483647;

export const validKilometers = (value: number): boolean =>
  Number.isFinite(value) && value >= 0 && value <= 2147483.647 && Number(value.toFixed(3)) === value;

export const validMoney = (value: number): boolean =>
  Number.isFinite(value) && value >= 0 && value < 1e16 && Number(value.toFixed(2)) === value;

export const dispatchSlots = (value: string): string[] => value.split(',').map(slot => slot.trim()).filter(Boolean);
export const validDispatchSlots = (value: string): boolean => {
  const slots = dispatchSlots(value);
  return slots.length > 0 && slots.every(slot => /^([01]\d|2[0-3]):[0-5]\d$/.test(slot))
    && new Set(slots).size === slots.length;
};
export const integerInRange = (value: string, min: number, max: number): boolean =>
  value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;

export function returnReasonError(row: ReturnReason, rows: ReturnReason[]): string | undefined {
  const name = row.name.trim().toLowerCase();
  if (!name || name.length > 150) return 'Nhập tên lý do từ 1 đến 150 ký tự.';
  if (rows.some(other => other.code !== row.code && other.requestType === row.requestType && other.name.trim().toLowerCase() === name))
    return 'Lý do đã có trong loại yêu cầu này.';
  if (!row.options.length) return 'Chọn ít nhất một hình thức xử lý.';
  const names = row.options.map(option => option.name.trim().toLowerCase());
  if (names.some(label => !label || label.length > 150)) return 'Nhập tên hình thức xử lý từ 1 đến 150 ký tự.';
  if (new Set(names).size !== names.length) return 'Các hình thức xử lý của cùng một lý do phải có tên khác nhau.';
}
