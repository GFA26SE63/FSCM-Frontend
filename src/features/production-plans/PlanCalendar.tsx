import { useState } from 'react';
import { formatDate, parseIso, toIsoDate } from '@/shared/lib/dates';
import { formatNumber } from '@/shared/lib/format';
import { Button, Card, SimpleTable } from '@/shared/ui';
import type { PlanDetail, PlanLine } from './api';
import { monthLabel, totals } from './planning';

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function dailySchedule(lines: PlanLine[], month: string, daysInMonth: number) {
  const days = Array.from({ length: daysInMonth }, () =>
    new Map<string, { sku: string; productName: string; cartons: number }>());
  for (const line of lines) {
    if (line.month !== month) continue;
    line.dailyCartons.forEach((cartons, index) => {
      const entries = days[index];
      if (!entries || cartons <= 0) return;
      const previous = entries.get(line.productId);
      entries.set(line.productId, { sku: line.sku, productName: line.productName, cartons: (previous?.cartons ?? 0) + cartons });
    });
  }
  return days.map(entries => {
    const rows = [...entries.values()].sort((a, b) => a.sku.localeCompare(b.sku));
    return { rows, total: rows.reduce((total, row) => total + row.cartons, 0) };
  });
}

function MonthCalendar({ month, lines }: { month: string; lines: PlanLine[] }) {
  const [day, setDay] = useState<number>();
  const monthStart = parseIso(month);
  const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const schedule = dailySchedule(lines, month, daysInMonth);
  const firstProductionDay = schedule.findIndex(entry => entry.total > 0) + 1;
  const selected = day ?? (firstProductionDay || 1);
  const { rows, total } = schedule[selected - 1];
  const dayDate = (value: number) => month.slice(0, 8) + String(value).padStart(2, '0');
  const offset = (monthStart.getDay() + 6) % 7;

  return <>
      <div className="plan-calendar" aria-label={`Lịch sản xuất ${monthLabel(month)}`}>
        {weekdays.map(label => <strong key={label} className="muted">{label}</strong>)}
        {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
        {schedule.map(({ total, rows }, index) => <button key={index} type="button" className="btn plan-calendar-day"
          aria-label={`${formatDate(dayDate(index + 1))} · ${rows.length} SKU · ${formatNumber(total)} thùng`}
          aria-pressed={selected === index + 1} onClick={() => setDay(index + 1)}>
          <strong>{index + 1}</strong>
          <span className="small">{total > 0 ? `${formatNumber(total)} thùng` : '—'}</span>
        </button>)}
      </div>
      <div className="stack">
        <strong>{formatDate(dayDate(selected))} · {rows.length} SKU · {formatNumber(total)} thùng</strong>
        <SimpleTable rows={rows} resetPageKey={dayDate(selected)} empty="Ngày này không có sản lượng theo kế hoạch." columns={[
          { header: 'SKU', cell: row => row.sku },
          { header: 'Sản phẩm', cell: row => row.productName },
          { header: 'Số thùng', align: 'right', cell: row => formatNumber(row.cartons) },
        ]} />
      </div>
  </>;
}

function YearCalendar({ year, lines, total }: { year: string; lines: PlanLine[]; total: number }) {
  const skuTotals = totals(lines.map(line => ({
    ...line, plannedCartons: line.dailyCartons.reduce((sum, cartons) => sum + cartons, 0),
  })), 'sku').filter(row => row.cartons > 0);

  return <>
    <strong>Cả năm {year} · {skuTotals.length} SKU · {formatNumber(total)} thùng</strong>
    <SimpleTable rows={skuTotals} empty="Kế hoạch năm chưa có sản lượng." columns={[
      { header: 'SKU · Sản phẩm', cell: row => row.name },
      { header: 'Tổng số thùng cả năm', align: 'right', cell: row => formatNumber(row.cartons) },
    ]} />
  </>;
}

export function PlanCalendar({ detail: { run, lines } }: { detail: PlanDetail }) {
  const yearly = run.period === 'year';
  const months = Array.from({ length: yearly ? 12 : 1 }, (_, index) => {
    const date = parseIso(run.startDate);
    date.setMonth(yearly ? index : date.getMonth(), 1);
    return toIsoDate(date);
  });
  const [selectedMonth, setMonth] = useState('');
  const month = yearly ? selectedMonth : months[0];
  const monthTotals = new Map((yearly ? totals(lines, 'month') : []).map(row => [row.key, row.cartons]));
  const yearTotal = months.reduce((sum, value) => sum + (monthTotals.get(value) ?? 0), 0);

  return <Card title={yearly ? 'Lịch sản xuất cả năm' : 'Lịch sản xuất theo ngày'}>
    <div className="plan-stack">
      {yearly && <nav className="plan-calendar-year" aria-label="Chọn tháng sản xuất">
        <Button aria-pressed={!month} onClick={() => setMonth('')}>
          <strong>Cả năm</strong>
          <span>{formatNumber(yearTotal)} thùng</span>
        </Button>
        {months.map(value => {
          const count = formatNumber(monthTotals.get(value) ?? 0);
          return <Button key={value} aria-pressed={value === month}
            aria-label={`Tháng ${monthLabel(value)} ${count} thùng`} onClick={() => setMonth(value)}>
            <strong>Tháng {value.slice(5, 7)}</strong>
            <span>{count} thùng</span>
          </Button>;
        })}
      </nav>}
      {month ? <MonthCalendar key={month} month={month} lines={lines} />
        : <YearCalendar year={run.startDate.slice(0, 4)} lines={lines} total={yearTotal} />}
    </div>
  </Card>;
}
