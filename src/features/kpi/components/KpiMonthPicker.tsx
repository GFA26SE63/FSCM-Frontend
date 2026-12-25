import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

const firstMonth = '2000-01';
const lastMonth = '9998-12';

export function KpiMonthPicker({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const [year, month] = value.split('-').map(Number);
  const [draft, setDraft] = useState<string | null>(null);
  function shift(by: number) {
    const next = new Date(Date.UTC(year, month - 1 + by, 1));
    onChange(next.toISOString().slice(0, 7));
  }
  return (
    <div className="kpi-period" role="group" aria-label="Kỳ báo cáo">
      <button type="button" aria-label="Tháng trước" disabled={value === firstMonth} onClick={() => shift(-1)}>
        <ChevronLeft size={17} aria-hidden />
      </button>
      <label>
        <CalendarDays size={16} aria-hidden />
        <span aria-hidden>Tháng {month}/{year}</span>
        <input type="month" aria-label="Tháng KPI" value={draft ?? value}
          min={firstMonth} max={lastMonth} placeholder="YYYY-MM" required
          onBlur={() => setDraft(null)}
          onChange={event => {
            // Browsers without a native month picker render a text field.
            const next = event.currentTarget.value;
            if (/^\d{4}-(0[1-9]|1[0-2])$/.test(next) && next >= firstMonth && next <= lastMonth) {
              setDraft(null);
              onChange(next);
            } else {
              setDraft(next);
            }
          }} />
      </label>
      <button type="button" aria-label="Tháng sau" disabled={value === lastMonth} onClick={() => shift(1)}>
        <ChevronRight size={17} aria-hidden />
      </button>
    </div>
  );
}
