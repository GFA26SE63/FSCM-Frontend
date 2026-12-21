import { addDays, formatDate, parseIso, toIsoDate } from '@/shared/lib/dates';
import type { PlanDates, PlanDetail, PlanLine, PlanRun } from './api';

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

export function defaultDates(period: PlanDates['period'], today: string): PlanDates {
  const [year, month] = today.split('-').map(Number);
  const shift = (offset: number) => toIsoDate(period === 'month'
    ? new Date(year, month - 1 + offset, 1)
    : new Date(year + offset, 0, 1));
  return { period, startDate: shift(1), historyStart: shift(-1) };
}

export const monthLabel = (first: string) => formatDate(first).slice(3);
export const periodLabel = (period: PlanDates['period'], first: string) =>
  period === 'month' ? 'Tháng ' + monthLabel(first) : 'Năm ' + first.slice(0, 4);

export const lineKey = (line: PlanLine) => [line.month, line.productId, line.warehouseId].join('/');
export const maxCartons = (line: PlanLine) => line.dailyCartons.length * 9999;
export const validCartons = (line: PlanLine, value: string) =>
  /^\d+$/.test(value) && Number(value) <= maxCartons(line);

/** A published month replaces the entire month's annual allocation, including months with no lines. */
export function factorySchedule({ run, lines }: PlanDetail, runs: PlanRun[]) {
  if (run.period !== 'year' || run.status !== 'Published') return null;
  const active = new Set(run.activeMonths);
  const published = new Map<string, PlanRun>();
  for (const candidate of runs) {
    if (candidate.period !== 'month' || candidate.status !== 'Published' ||
        candidate.startDate.slice(0, 4) !== run.startDate.slice(0, 4)) continue;
    const current = published.get(candidate.startDate);
    if (!current || candidate.revision > current.revision) published.set(candidate.startDate, candidate);
  }
  // A concurrent publish can leave the two query results out of sync. Avoid showing a false total.
  if (published.size + active.size !== 12 || [...published.keys()].some(month => active.has(month))) {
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
export function totals(lines: PlanLine[], by: GroupBy): Total[] {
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
    days.forEach((n, index) => {
      if (by === 'year') add(month.slice(0, 4), month.slice(0, 4), n);
      else if (by === 'month') add(month, monthLabel(month), n);
      else {
        const date = addDays(month, index);
        if (by === 'day') add(date, formatDate(date), n);
        else {
          const monday = addDays(date, -((parseIso(date).getDay() + 6) % 7));
          add(monday, formatDate(monday) + ' – ' + formatDate(addDays(monday, 6)), n);
        }
      }
    });
  }
  return [...groups.values()];
}
