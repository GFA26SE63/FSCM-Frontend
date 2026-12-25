import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney } from '@/shared/lib';
import type { DashboardDay } from '../types';

export function RevenueByDayChart({ days }: { days: DashboardDay[] }) {
  return <ResponsiveContainer width="100%" height={280}>
    <LineChart data={days.map(d => ({ ...d, label: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}` }))}>
      <CartesianGrid vertical={false} stroke="var(--c-border-soft)" strokeDasharray="4 4" />
      <XAxis dataKey="label" minTickGap={28} stroke="var(--c-muted)" tickLine={false} axisLine={false} />
      <YAxis width={60} stroke="var(--c-muted)" tickLine={false} axisLine={false} tickFormatter={v => `${Number(v) / 1_000_000} tr`} />
      <Tooltip formatter={v => formatMoney(Number(v ?? 0))} />
      <Legend />
      <Line type="monotone" dataKey="recognizedRevenue" name="Doanh thu ghi nhận" stroke="var(--c-chart-1)" strokeWidth={2.5} dot={false} />
      <Line type="monotone" dataKey="collectedAmount" name="Tiền đã thu" stroke="var(--c-success)" strokeDasharray="6 3" strokeWidth={2.5} dot={false} />
    </LineChart>
  </ResponsiveContainer>;
}
