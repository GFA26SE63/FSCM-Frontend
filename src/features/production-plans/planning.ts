import { addDays, daysBetween, formatDate, parseIso, toIsoDate } from '@/shared/lib/dates';
import type { FiscalYearOption, PlanDates, PlanDetail, PlanLine, PlanRun } from './api';

export const statusLabels = {
  Published: 'Đã công bố',
  Pending: 'Chờ duyệt',
  Rejected: 'Bị từ chối',
  Superseded: 'Đã thay thế',
};

// A rejection also has a reviewer and timestamp. Only approvals and direct
// publications belong in the publication columns (including older API responses).
export function publicationDate(run: PlanRun) {
  if (run.status === 'Pending' || run.status === 'Rejected') return null;
  return run.publishedAt ?? run.reviewedAt ?? (run.status === 'Published' ? run.createdAt : null);
}

export function changeBaseline(line: PlanLine) {
  if (line.publishedCartons != null && line.publishedCartons !== line.plannedCartons) return line.publishedCartons;
  return line.previousCartons !== line.plannedCartons ? line.previousCartons : null;
}

export const changed = (line: PlanLine) => changeBaseline(line) != null;

function shiftMonth(iso: string, offset: number) {
  const [year, month] = iso.split('-').map(Number);
  return toIsoDate(new Date(year, month - 1 + offset, 1));
}

// A partial first or last month still has its own complete reference month.
export function monthCount({ startDate, endDate }: Pick<PlanDates, 'startDate' | 'endDate'>) {
  if (!startDate || !endDate || endDate < startDate) return 1;
  const start = parseIso(startDate);
  const end = parseIso(endDate);
  return 12 * (end.getFullYear() - start.getFullYear()) + end.getMonth() - start.getMonth() + 1;
}

export function latestHistoryStart(dates: Pick<PlanDates, 'startDate' | 'endDate'>, today: string) {
  // A 366-day interval touches at most 13 calendar months. While editing a date
  // the browser can temporarily report an end year thousands of years away.
  const count = monthCount(dates);
  return shiftMonth(today, count <= 13 ? -count : -1);
}

export function fiscalYearStart(iso: string, fiscalMonth = 1) {
  const date = parseIso(iso);
  const month = fiscalMonth >= 1 && fiscalMonth <= 12 ? fiscalMonth : 1;
  const year = date.getMonth() + 1 >= month ? date.getFullYear() : date.getFullYear() - 1;
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

export function defaultDates(period: PlanDates['period'], today: string, fiscalMonth = 1): PlanDates {
  if (period === 'range') {
    const range = { startDate: addDays(today, 1), endDate: addDays(today, 7) };
    return { period, ...range, historyStart: latestHistoryStart(range, today) };
  }
  if (period === 'year') {
    const currentFy = fiscalYearStart(today, fiscalMonth);
    const currentMonth = today.slice(0, 7) + '-01';
    return {
      period,
      startDate: shiftMonth(currentFy, 12),
      historyStart: fiscalYearStart(shiftMonth(currentMonth, -12), fiscalMonth),
    };
  }
  return { period, startDate: shiftMonth(today, 1), historyStart: shiftMonth(today, -1) };
}

export const monthLabel = (first: string) => formatDate(first).slice(3);
export function periodLabel({ period, startDate, endDate }: Pick<PlanDates, 'period' | 'startDate' | 'endDate'>) {
  if (period === 'range') return formatDate(startDate) + ' – ' + formatDate(endDate);
  if (period === 'month') return 'Tháng ' + monthLabel(startDate);
  if (startDate.slice(5, 7) === '01') return 'Năm ' + startDate.slice(0, 4);
  const end = endDate ? monthLabel(endDate) : monthLabel(shiftMonth(startDate, 11));
  return 'Năm tài chính ' + monthLabel(startDate) + ' – ' + end;
}

export function historyLabel(dates: PlanDates) {
  if (dates.period !== 'range') return periodLabel({ period: dates.period, startDate: dates.historyStart });
  const count = monthCount(dates);
  return 'Tháng ' + monthLabel(dates.historyStart) + (count > 1 ? ' – ' + monthLabel(shiftMonth(dates.historyStart, count - 1)) : '');
}

export function fiscalYearForRun(run: Pick<PlanRun, 'period' | 'startDate' | 'endDate'>,
  years?: FiscalYearOption[]) {
  if (run.period !== 'year' || !years?.length) return undefined;
  return years.find(y => y.startDate <= run.endDate && y.endDate >= run.startDate);
}

export function runLabel(run: Pick<PlanRun, 'period' | 'startDate' | 'endDate'>, years?: FiscalYearOption[]) {
  const fy = fiscalYearForRun(run, years);
  if (!fy) return periodLabel(run);
  return `${fy.code} (${formatDate(run.startDate)} – ${formatDate(run.endDate)})`;
}

export function coverageLabel(run: PlanRun) {
  if (run.status !== 'Published') return null;
  if (run.overriddenDates?.length) {
    const days = daysBetween(run.startDate, run.endDate) + 1;
    return 'Đang áp dụng ' + (days - run.overriddenDates.length) + '/' + days + ' ngày';
  }
  return run.period === 'year' ? 'Đang áp dụng ' + run.activeMonths.length + '/' + monthCount(run) + ' tháng' : null;
}

export function overrideNote(run: PlanRun, month: string) {
  const count = run.overriddenDates?.filter(day => day.slice(0, 7) === month.slice(0, 7)).length;
  return count ? `Đây là số liệu đã lưu. Nhà máy dùng lịch khác cho ${count} ngày trong tháng ${monthLabel(month)}.` : null;
}

// Daily arrays always use calendar-day indices, including padding outside the range.
export function dayBounds(run: PlanRun, month: string, length: number) {
  const from = month < run.startDate ? Number(run.startDate.slice(-2)) - 1 : 0;
  const until = month.slice(0, 7) === run.endDate.slice(0, 7) ? Number(run.endDate.slice(-2)) : length;
  return { from, until };
}

export const lineKey = (line: PlanLine) => [line.month, line.productId, line.warehouseId].join('/');
export function maxCartons(line: PlanLine, run: PlanRun) {
  const { from, until } = dayBounds(run, line.month, line.dailyCartons.length);
  return (until - from) * 9999;
}
export const validCartons = (line: PlanLine, value: string, run: PlanRun) =>
  /^\d+$/.test(value) && Number(value) <= maxCartons(line, run);

/** A published month replaces the entire month's annual allocation, including months with no lines. */
export function factorySchedule({ run, lines }: PlanDetail, runs: PlanRun[]) {
  if (run.period !== 'year' || run.status !== 'Published') return null;
  // Summary rows alone cannot determine a range's daily share of this year.
  if (runs.some(r => r.period === 'range' && r.status === 'Published' &&
    r.startDate <= run.endDate && r.endDate >= run.startDate)) return null;
  const active = new Set(run.activeMonths);
  const published = new Map<string, PlanRun>();
  for (const candidate of runs) {
    if (candidate.period !== 'month' || candidate.status !== 'Published' ||
        candidate.startDate < run.startDate || candidate.startDate > run.endDate) continue;
    const current = published.get(candidate.startDate);
    if (!current || candidate.revision > current.revision) published.set(candidate.startDate, candidate);
  }
  // A concurrent publish can leave the two query results out of sync. Avoid showing a false total.
  if (published.size + active.size !== monthCount(run) || [...published.keys()].some(month => active.has(month))) {
    return { total: null, substitutions: [] };
  }
  const original = new Map<string, number>();
  for (const line of lines) original.set(line.month, (original.get(line.month) ?? 0) + line.plannedCartons);
  const substitutions = [...published.values()].sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map(month => ({ month, replaced: original.get(month.startDate) ?? 0 }));
  const total = substitutions.reduce((sum, { month, replaced }) => sum - replaced + month.plannedCartons, run.plannedCartons);
  return { total, substitutions };
}

export type GroupBy = 'sku' | 'warehouse' | 'day' | 'week' | 'month' | 'year';

export const groupLabels = {
  sku: 'SKU', warehouse: 'Kho', day: 'Ngày', week: 'Tuần', month: 'Tháng', year: 'Năm',
};

/** An order has one acceptance month. Only sum distinct counts within a single SKU × warehouse pair. */
export function pairTotals(lines: PlanLine[]) {
  type Pair = Pick<PlanLine, 'productId' | 'sku' | 'productName' | 'warehouseId' | 'warehouseCode' |
    'warehouseName' | 'orderCount' | 'orderedCartons' | 'suggestedCartons' | 'plannedCartons'>;
  const pairs = new Map<string, Pair & { months: PlanLine[] }>();
  for (const line of lines) {
    const key = line.productId + '/' + line.warehouseId;
    const pair = pairs.get(key);
    if (!pair) pairs.set(key, { ...line, months: [line] });
    else {
      pair.months.push(line);
      pair.orderCount += line.orderCount;
      pair.orderedCartons += line.orderedCartons;
      pair.suggestedCartons += line.suggestedCartons;
      pair.plannedCartons += line.plannedCartons;
    }
  }
  return [...pairs.values()].map(pair => {
    const { months } = pair;
    const latest = months.reduce<PlanLine | undefined>((last, line) =>
      line.modifiedAt && (!last?.modifiedAt || Date.parse(line.modifiedAt) > Date.parse(last.modifiedAt))
        ? line : last, undefined);
    // A partial publication is not a baseline for the whole year. Keep the
    // number of changed months even if increases and decreases cancel out.
    const publishedCartons = months.every(m => m.publishedCartons != null)
      ? months.reduce((sum, m) => sum + m.publishedCartons!, 0) : null;
    return {
      ...pair, publishedCartons, modifiedAt: latest?.modifiedAt, modifiedBy: latest?.modifiedBy,
      changedMonths: months.filter(changed).length,
    };
  });
}

interface Total {
  key: string;
  name: string;
  cartons: number;
}

/** Bucket the immutable daily schedule returned by FSCM, including zero-production days. */
export function totals(lines: PlanLine[], by: GroupBy, run: PlanRun): Total[] {
  const groups = new Map<string, Total>();
  function add(key: string, name: string, cartons: number) {
    const total = groups.get(key);
    if (total) total.cartons += cartons;
    else groups.set(key, { key, name, cartons });
  }
  if (by === 'sku' || by === 'warehouse') {
    for (const line of lines) {
      if (by === 'sku') add(line.productId, line.sku + ' · ' + line.productName, line.plannedCartons);
      else add(line.warehouseId, line.warehouseCode + ' · ' + line.warehouseName, line.plannedCartons);
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  // Fold by month before calendar work so this scales with the days in the plan.
  const months = new Map<string, number[]>();
  for (const line of lines) {
    const days = months.get(line.month);
    if (!days) months.set(line.month, [...line.dailyCartons]);
    else line.dailyCartons.forEach((n, index) => { days[index] += n; });
  }
  for (const [month, days] of [...months].sort(([a], [b]) => a.localeCompare(b))) {
    const { from, until } = dayBounds(run, month, days.length);
    days.forEach((n, index) => {
      if (index < from || index >= until) return;
      if (by === 'year') add(month.slice(0, 4), month.slice(0, 4), n);
      else if (by === 'month') add(month, monthLabel(month), n);
      else {
        const date = addDays(month, index);
        if (by === 'day') add(date, formatDate(date), n);
        else {
          const monday = addDays(date, -((parseIso(date).getDay() + 6) % 7));
          const sunday = addDays(monday, 6);
          const start = run.period === 'range' && monday < run.startDate ? run.startDate : monday;
          const end = run.period === 'range' && sunday > run.endDate ? run.endDate : sunday;
          add(monday, formatDate(start) + ' – ' + formatDate(end), n);
        }
      }
    });
  }
  return [...groups.values()];
}
