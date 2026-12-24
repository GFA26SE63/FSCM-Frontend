import { useState } from 'react';
import { vietnamDate } from '@/shared/lib/dates';
import { Button, FormField, Modal, Select } from '@/shared/ui';
import { parseHolidayDay } from '../holidayRange';

const months = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1).padStart(2, '0'),
  label: `Tháng ${index + 1}`,
}));

export function HolidayDayPicker({ label, value, disabled, onChange }: {
  label: string; value: string; disabled?: boolean; onChange: (value: string) => void;
}) {
  const [month, setMonth] = useState<string>();
  const days = month ? new Date(2000, Number(month), 0).getDate() : 0;
  return <>
    <Button aria-label={value ? `${label}, ${value}` : label} aria-haspopup="dialog"
      disabled={disabled} onClick={() => setMonth(parseHolidayDay(value)?.slice(0, 2) ?? vietnamDate().slice(5, 7))}>
      {value || 'Chọn ngày'}
    </Button>
    <Modal open={!!month} title={label} onClose={() => setMonth(undefined)} width={400}>
      <div className="config-section-body">
        <FormField label="Tháng">
          <Select value={month ?? ''} options={months} onChange={event => setMonth(event.target.value)} />
        </FormField>
        <div className="holiday-day-grid">
          {Array.from({ length: days }, (_, index) => {
            const date = String(index + 1).padStart(2, '0') + '/' + month;
            return <Button key={date} size="sm" variant={date === value ? 'primary' : 'default'}
              aria-label={date} aria-pressed={date === value} onClick={() => {
                onChange(date);
                setMonth(undefined);
              }}>{index + 1}</Button>;
          })}
        </div>
      </div>
    </Modal>
  </>;
}
