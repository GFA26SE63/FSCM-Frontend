import { useSaveValidation } from '../useSaveValidation';
import { useBulkDelete } from '../useBulkDelete';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { isIsoDate } from '@/shared/router/listState';
import { Button, Callout, Card, Input, QueryState, SimpleTable, ToggleSwitch } from '@/shared/ui';
import { compareHolidayDays, formatHolidayDay, mergeHolidayRange, parseHolidayDay } from '../holidayRange';
import { useSaveConfigurationEntries } from '../hooks';
import { HolidayDayPicker } from './HolidayDayPicker';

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
  const [search, setSearch] = useState('');
  const visibleDates = dates.map((date, index) => ({ date, index })).filter(row => row.date.includes(search.trim()));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const hasRange = Boolean(from || to);
  const validRange = Boolean(parseHolidayDay(from) && parseHolidayDay(to));
  const clearRange = () => { setFrom(''); setTo(''); };
  const save = useSaveConfigurationEntries();
  const bulk = useBulkDelete(dates, indexes => {
    setDisabled(new Set([...disabled].filter(date => dates.some((value, index) => value === date && !indexes.has(index)))));
    setDates(rows => rows.filter((_, index) => !indexes.has(index)));
  }, { pending: save.isPending, inHeader: true, visible: new Set(visibleDates.map(row => row.index)) });
  const incomplete = dates.some(date => !parseHolidayDay(date));
  const duplicate = new Set(dates).size !== dates.length;
  const { showErrors, validate } = useSaveValidation(!incomplete && !duplicate && (!hasRange || validRange), dates, from, to);
  const sorted = [...dates].sort(compareHolidayDays);
  const changed = sorted.length !== current.dates.length || sorted.some((date, i) => date !== current.dates[i])
    || disabled.size !== current.disabled.length || current.disabled.some(date => !disabled.has(date));

  return <div className="config-sections">
    <Card title="Ngày nghỉ sản xuất" actions={<Button variant="primary" disabled={save.isPending || incomplete}
      onClick={() => { bulk.clear(); setSearch(''); setDates(rows => ['', ...rows]); }}>Thêm ngày nghỉ</Button>}>
      <div className="config-section-body">

        <div className="config-fields config-fields--three holiday-range">
          <section className="stack"><strong>Từ ngày</strong>
            <HolidayDayPicker label="Từ ngày" value={from} disabled={save.isPending} onChange={setFrom} />
          </section>
          <section className="stack"><strong>Đến ngày</strong>
            <HolidayDayPicker label="Đến ngày" value={to} disabled={save.isPending} onChange={setTo} />
          </section>
          <div>
            <Button variant="primary" disabled={save.isPending || !validRange} onClick={() => {
              setDates(mergeHolidayRange(dates, from, to));
              bulk.clear();
              clearRange();
            }}>Thêm khoảng ngày nghỉ</Button>
            {hasRange && <Button disabled={save.isPending} onClick={clearRange}>Bỏ chọn</Button>}
          </div>
        </div>

        {showErrors && hasRange && !validRange && <Callout tone="danger">
          Chọn đủ ngày bắt đầu và ngày kết thúc.
        </Callout>}
        <Input aria-label="Tìm ngày nghỉ" placeholder="Tìm theo ngày/tháng (dd/mm)" value={search}
          onChange={event => { bulk.clear(); setSearch(event.target.value); }} />
        <SimpleTable rows={visibleDates} resetPageKey={search + ':' + dates.length} empty="Không có ngày nghỉ phù hợp." columns={[
          { ...bulk.column, cell: ({ date, index }) => bulk.column.cell(date, index) },
          { header: 'STT', cell: (_, index) => index + 1 },
          { header: 'Ngày nghỉ', cell: ({ date, index }) => (
            <HolidayDayPicker label={`Ngày nghỉ ${index + 1}`}
              value={date} disabled={save.isPending} onChange={value => {
                if (disabled.has(date)) {
                  setDisabled(new Set([...disabled].filter(item => item !== date).concat(value)));
                }
                setDates(rows => rows.map((row, i) => i === index ? value : row));
              }} />
          ) },
          { header: 'Đang dùng', cell: ({ date, index }) => <ToggleSwitch hideLabel hideState label={`Áp dụng ngày nghỉ ${index + 1}`}
            checked={!disabled.has(date)} disabled={save.isPending || !parseHolidayDay(date)} onChange={enabled =>
              setDisabled(current => new Set(enabled ? [...current].filter(item => item !== date) : [...current, date]))} /> },
          { header: 'Thao tác', width: '100px', cell: ({ index }) => (
            <Button size="sm" variant="danger" disabled={save.isPending} aria-label={`Xóa ngày nghỉ ${index + 1}`}
              onClick={() => bulk.remove([index])}>Xóa</Button>
          ) },
        ]} />
        {showErrors && incomplete && <Callout tone="danger">Chọn ngày nghỉ hợp lệ cho từng dòng.</Callout>}
        {showErrors && !incomplete && duplicate && <Callout tone="danger">Ngày nghỉ không được trùng nhau.</Callout>}
        {bulk.actions}
        <div className="config-actions config-save-actions">
          {bulk.footerDelete}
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
