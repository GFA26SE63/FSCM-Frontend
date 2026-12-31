import { useSaveValidation } from '../useSaveValidation';
import { useCreditTermOptions } from '../../retailers/useCreditTermOptions';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { Button, Callout, Card, FormField, Input, SimpleTable, ToggleSwitch } from '@/shared/ui';
import { useSaveConfigurationEntries } from '../hooks';
import type { BackgroundJobs, SystemSettings } from '../types';
import { integerInRange } from '../validation';
import { useBulkDelete } from '../useBulkDelete';

let termSeq = 0;
const termKey = 'retailer.credit_term_days';
const disabledTermKey = 'retailer.disabled_credit_term_days';
const isPrepaid = (value: string) => value.trim() !== '' && Number(value) === 0;

export function PaymentSettingsForm({ deadline, linkLifetime, quoteResponseWindow }: {
  deadline: BackgroundJobs['orderDeadline']; linkLifetime: SystemSettings['payOsLinkLifetimeMinutes'];
  quoteResponseWindow: SystemSettings['quoteResponseWindowMinutes'];
}) {
  const [enabled, setEnabled] = useState(deadline.enabled);
  const [pollMinutes, setPollMinutes] = useState(String(deadline.pollIntervalMinutes));
  const [windowDays, setWindowDays] = useState(String(deadline.prepaidPaymentWindowDays));
  const [linkMinutes, setLinkMinutes] = useState(String(linkLifetime));
  const [quoteMinutes, setQuoteMinutes] = useState(quoteResponseWindow?.toString() ?? '');
  const terms = useCreditTermOptions();
  const termConfig = useQuery({ queryKey: ['config', 'credit-term-settings'], queryFn: async () => {
    const { businessConfigurations } = await graphql<{ businessConfigurations: { key: string; value: number[] }[] }>(
      'query CreditTermSettings { businessConfigurations { key value } }');
    return {
      days: businessConfigurations.find(row => row.key === termKey)?.value,
      disabled: businessConfigurations.find(row => row.key === disabledTermKey)?.value ?? [],
    };
  } });
  const [termRows, setTermRows] = useState<{ id: number; value: string; enabled: boolean }[] | null>(null);
  const list = termRows ?? (termConfig.data?.days ?? terms.data ?? []).map((value, index) => ({
    id: -(index + 1), value: String(value), enabled: !termConfig.data?.disabled.includes(value),
  }));
  const editTerms = (change: (rows: typeof list) => typeof list) => setTermRows(change(list));
  const days = list.map(row => Number(row.value.trim()));
  const termsLoaded = !!termConfig.data && (!!termConfig.data.days || !!terms.data);
  const termsValid = termsLoaded && days.length > 0 && days.length <= 100 && days.includes(0) && new Set(days).size === days.length
    && list.every(row => row.value.trim() !== '') && days.every(day => Number.isInteger(day) && day >= 0 && day <= 3650);
  const save = useSaveConfigurationEntries();
  const bulk = useBulkDelete(list, indexes => editTerms(rows => rows.filter((_, index) => !indexes.has(index))),
    { pending: save.isPending || !termsLoaded, inHeader: true, canDelete: row => !isPrepaid(row.value) });
  const originalDays = termConfig.data?.days ?? terms.data ?? [];
  const dirty = enabled !== deadline.enabled || pollMinutes !== String(deadline.pollIntervalMinutes)
    || windowDays !== String(deadline.prepaidPaymentWindowDays) || linkMinutes !== String(linkLifetime)
    || quoteMinutes !== (quoteResponseWindow?.toString() ?? '')
    || list.length !== originalDays.length || list.some((row, index) => row.value !== String(originalDays[index]) || row.enabled !== !termConfig.data?.disabled.includes(originalDays[index]));
  const quoteWindowAvailable = quoteResponseWindow !== undefined;
  const quoteWindowValid = !quoteWindowAvailable || integerInRange(quoteMinutes, 1, 43200);
  const validTiming = integerInRange(pollMinutes, 1, 60) && integerInRange(windowDays, 1, 30) && integerInRange(linkMinutes, 0, 10080);
  const { showErrors, validate } = useSaveValidation(termsValid && validTiming && quoteWindowValid, termRows, pollMinutes, windowDays, linkMinutes, quoteMinutes);
  const submit = () => {
    if (save.isPending || !validate()) return;
    save.mutate([
      { key: termKey, value: days },
      { key: disabledTermKey, value: list.filter(row => !row.enabled && !isPrepaid(row.value)).map(row => Number(row.value)) },
      { key: 'jobs.order_deadline', value: { enabled, pollIntervalMinutes: Number(pollMinutes), prepaidPaymentWindowDays: Number(windowDays) } },
      ...(quoteWindowAvailable ? [{ key: 'quote.response_window_minutes', value: Number(quoteMinutes) }] : []),
      { key: 'payment.payos_link_lifetime_minutes', value: Number(linkMinutes) },
    ]);
  };
  return <div className="config-sections">
    <Card title="Báo giá & Thanh toán">
      <div className="config-section-body">
        <ToggleSwitch label="Tự động kiểm tra hạn báo giá và thanh toán trả trước" checked={enabled} onChange={setEnabled} />
        <div className="config-fields config-fields--two">
          <FormField label="Thời gian chờ retailer phản hồi báo giá (phút)"
            hint={quoteWindowAvailable ? 'Từ 1 đến 43.200 phút. Áp dụng từ lúc phát hành báo giá mới.' : 'Cần phiên bản backend hỗ trợ cấu hình thời hạn báo giá.'}>
            <Input inputMode="numeric" value={quoteMinutes} disabled={!quoteWindowAvailable} invalid={showErrors && !quoteWindowValid} onChange={e => setQuoteMinutes(e.target.value)} />
          </FormField>
          <FormField label="Chu kỳ kiểm tra (phút)" hint="Từ 1 đến 60 phút."><Input inputMode="numeric" value={pollMinutes} onChange={e => setPollMinutes(e.target.value)} /></FormField>
          <FormField label="Thời gian chờ thanh toán trả trước (ngày)" hint="Từ 1 đến 30 ngày, tính từ lúc chấp nhận báo giá."><Input inputMode="numeric" value={windowDays} onChange={e => setWindowDays(e.target.value)} /></FormField>
          <FormField label="Thời hạn link thanh toán PayOS (phút)" hint="Từ 0 đến 10080 phút; 0 = không đặt hạn link."><Input inputMode="numeric" value={linkMinutes} onChange={e => setLinkMinutes(e.target.value)} /></FormField>
        </div>
        {showErrors && !validTiming && <Callout tone="danger">Kiểm tra chu kỳ từ 1–60 phút, thời gian chờ từ 1–30 ngày và thời hạn link từ 0–10080 phút. Các giá trị phải là số nguyên.</Callout>}
        {showErrors && !quoteWindowValid && <Callout tone="danger">Thời gian chờ phản hồi báo giá phải là số nguyên từ 1 đến 43.200 phút.</Callout>}
        <section aria-label="Kỳ hạn công nợ (ngày)">
            <div className="row-wrap config-list-toolbar">
              <h3 className="sec spacer">Kỳ hạn công nợ (ngày)</h3>
              <Button variant="primary" disabled={save.isPending || !termsLoaded || list.length >= 100}
                onClick={() => editTerms(rows => [...rows, { id: ++termSeq, value: '', enabled: true }])}>Thêm kỳ hạn</Button>
            </div>
            <SimpleTable paginate={false} rows={list} empty="Chưa có kỳ hạn nào." columns={[
              bulk.column,
              { header: 'STT', cell: (_row, index) => index + 1 },
              { header: 'Số ngày', cell: row => <Input inputMode="numeric" aria-label="Số ngày công nợ" value={row.value} disabled={save.isPending}
                invalid={showErrors && (row.value.trim() === '' || !Number.isInteger(Number(row.value)) || Number(row.value) < 0 || Number(row.value) > 3650)}
                onChange={e => editTerms(rows => rows.map(item => item.id === row.id ? { ...item, value: e.target.value } : item))} /> },
              { header: 'Đang dùng', cell: (row, index) => <ToggleSwitch hideLabel label={`Áp dụng kỳ hạn dòng ${index + 1}`}
                checked={isPrepaid(row.value) || row.enabled} disabled={save.isPending || !termsLoaded || isPrepaid(row.value)}
                onChange={enabled => editTerms(rows => rows.map(item => item.id === row.id ? { ...item, enabled } : item))} /> },
              { header: 'Thao tác', width: '100px', cell: (row, index) => <Button size="sm" variant="danger" disabled={save.isPending || !termsLoaded || isPrepaid(row.value)}
                onClick={() => bulk.remove([index])}>Xóa</Button> },
            ]} />
            {bulk.actions}
        </section>
        {showErrors && !termsValid && <Callout tone="danger">Nhập các kỳ hạn khác nhau từ 0 đến 3650 ngày, bao gồm kỳ hạn 0 ngày.</Callout>}
        {(termConfig.error || (!termsLoaded && terms.error)) && <Callout tone="danger">Không tải được cấu hình kỳ hạn công nợ.</Callout>}
        <div className="config-actions config-save-actions">
          {bulk.footerDelete}
          <Button variant="primary" disabled={!termsLoaded || !dirty} loading={save.isPending} onClick={submit}>Lưu</Button>
        </div>
      </div>
    </Card>
  </div>;
}
