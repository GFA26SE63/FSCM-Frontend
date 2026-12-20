import { useSaveValidation } from '../useSaveValidation';
import { useBulkDelete } from '../useBulkDelete';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { isIsoDate } from '@/shared/router/listState';
import { Button, Callout, Card, FormField, Input, QueryState, SimpleTable, ToggleSwitch } from '@/shared/ui';
import { compareHolidayDays, formatHolidayDay, mergeHolidayRange, parseHolidayDay } from '../holidayRange';
import { useSaveConfigurationEntries } from '../hooks';

const holidaysKey = 'production.holidays';
const isStoredDay = (value: unknown): value is string => typeof value === 'string' &&
  (isIsoDate(value) || (value.length === 5 && isIsoDate(`2000-${value}`)));
const disabledKey = 'production.disabled_holidays';

async function readHolidays() {
  const { businessConfigurations } = await graphql<{ businessConfigurations: { key: string; value: unknown }[] }>(
    'query ProductionHolidays { businessConfigurations { key value } }',
  );
  const dates = businessConfigurations.find(row => row.key === holidaysKey)?.value;
  if (!Array.isArray(dates) || !dates.every(isStoredDay)) {
    throw new Error('Không đọc được cấu hình ngày nghỉ sản xuất.');
  }
  const disabled = businessConfigurations.find(row => row.key === disabledKey)?.value ?? [];
  if (!Array.isArray(disabled) || !disabled.every(isStoredDay)) {
    throw new Error('Không đọc được trạng thái ngày nghỉ sản xuất.');
  }
  const keys = [...new Set(dates.map(date => date.slice(-5)))].sort();
  const excluded = new Set(disabled);
  const active = new Set(dates.filter(date => !excluded.has(date) && !excluded.has(date.slice(-5))).map(date => date.slice(-5)));
  return { dates: keys.map(formatHolidayDay), disabled: keys.filter(key => !active.has(key)).map(formatHolidayDay) };
}

function HolidayForm({ current }: { current: Awaited<ReturnType<typeof readHolidays>> }) {
  const [dates, setDates] = useState(current.dates);
  const [disabled, setDisabled] = useState(() => new Set(current.disabled));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const hasRange = Boolean(from || to);
  const validRange = Boolean(parseHolidayDay(from) && parseHolidayDay(to));
  const clearRange = () => { setFrom(''); setTo(''); };
  const save = useSaveConfigurationEntries();
  const bulk = useBulkDelete(dates, indexes => {
    setDisabled(new Set([...disabled].filter(date => dates.some((value, index) => value === date && !indexes.has(index)))));
    setDates(rows => rows.filter((_, index) => !indexes.has(index)));
  }, { pending: save.isPending });
  const incomplete = dates.some(date => !parseHolidayDay(date));
  const duplicate = new Set(dates).size !== dates.length;
  const { showErrors, validate } = useSaveValidation(!incomplete && !duplicate && (!hasRange || validRange), dates, from, to);
  const sorted = [...dates].sort(compareHolidayDays);
  const changed = sorted.length !== current.dates.length || sorted.some((date, i) => date !== current.dates[i])
    || disabled.size !== current.disabled.length || current.disabled.some(date => !disabled.has(date));

  return <div className="config-sections">
    <Card title="Ngày nghỉ sản xuất">
      <div className="config-section-body">
        <p className="muted">Ngày nghỉ lặp lại hằng năm theo ngày/tháng. Ngày 29/02 chỉ áp dụng vào năm nhuận.</p>
        <div className="config-fields config-fields--three holiday-range">
          <FormField label="Từ ngày">
            <Input aria-label="Từ ngày" placeholder="dd/mm" maxLength={5} value={from}
              disabled={save.isPending} onChange={event => setFrom(event.target.value)} />
          </FormField>
          <FormField label="Đến ngày">
            <Input aria-label="Đến ngày" placeholder="dd/mm" maxLength={5} value={to}
              disabled={save.isPending} onChange={event => setTo(event.target.value)} />
          </FormField>
          <div>
            <Button disabled={save.isPending || !validRange} onClick={() => {
              setDates(mergeHolidayRange(dates, from, to));
              bulk.clear();
              clearRange();
            }}>Thêm khoảng ngày nghỉ</Button>
            {hasRange && <Button disabled={save.isPending} onClick={clearRange}>Bỏ chọn</Button>}
          </div>
        </div>
        <span className="muted small">Tính cả hai đầu khoảng. Khoảng ngày như 31/12 đến 02/01 được tính qua năm mới.</span>
        {showErrors && hasRange && !validRange && <Callout tone="danger">
          Nhập đủ ngày bắt đầu và ngày kết thúc theo định dạng dd/mm.
        </Callout>}
        <SimpleTable rows={dates} resetPageKey={String(dates.length)} empty="Chưa có ngày nghỉ sản xuất." columns={[
          bulk.column,
          { header: 'STT', cell: (_, index) => index + 1 },
          { header: 'Ngày nghỉ', cell: (date, index) => (
            <Input aria-label={`Ngày nghỉ ${index + 1}`} placeholder="dd/mm" maxLength={5}
              value={date} disabled={save.isPending} onChange={event => {
                const value = event.target.value;
                if (disabled.has(date)) {
                  setDisabled(new Set([...disabled].filter(item => item !== date).concat(value)));
                }
                setDates(rows => rows.map((row, i) => i === index ? value : row));
              }} />
          ) },
          { header: 'Đang dùng', cell: (date, index) => <ToggleSwitch hideLabel hideState label={`Áp dụng ngày nghỉ ${index + 1}`}
            checked={!disabled.has(date)} disabled={save.isPending || !parseHolidayDay(date)} onChange={enabled =>
              setDisabled(current => new Set(enabled ? [...current].filter(item => item !== date) : [...current, date]))} /> },
          { header: 'Thao tác', width: '100px', cell: (_, index) => (
            <Button size="sm" variant="danger" disabled={save.isPending} aria-label={`Xóa ngày nghỉ ${index + 1}`}
              onClick={() => bulk.remove([index])}>Xóa</Button>
          ) },
        ]} />
        {showErrors && incomplete && <Callout tone="danger">Chọn ngày nghỉ hợp lệ cho từng dòng.</Callout>}
        {showErrors && !incomplete && duplicate && <Callout tone="danger">Ngày nghỉ không được trùng nhau.</Callout>}
        <div className="config-actions">
          {bulk.actions}
          <Button disabled={save.isPending || incomplete} onClick={() => {
            bulk.clear();
            setDates(rows => ['', ...rows]);
          }}>Thêm ngày nghỉ</Button>
          <Button variant="primary" loading={save.isPending} disabled={!changed && !hasRange}
            onClick={() => {
              if (!validate()) return;
              const value = hasRange ? mergeHolidayRange(dates, from, to) : sorted;
              save.mutate([
                { key: holidaysKey, value: value.map(parseHolidayDay) },
                { key: disabledKey, value: value.filter(date => disabled.has(date)).map(parseHolidayDay) },
              ], { onSuccess: () => { clearRange(); bulk.clear(); } });
            }}>Lưu cấu hình</Button>
        </div>
      </div>
    </Card>
  </div>;
}

export function ProductionHolidaySettings() {
  const query = useQuery({ queryKey: ['config', holidaysKey], queryFn: readHolidays });
  return <QueryState query={query}>{dates => <HolidayForm key={JSON.stringify(dates)} current={dates} />}</QueryState>;
}
