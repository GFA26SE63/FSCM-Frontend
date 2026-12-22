import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiMutation } from '@/shared/hooks';
import { Button, Callout, Card, Checkbox, FormField, Input, QueryState, Select, ToggleSwitch } from '@/shared/ui';
import { returnReasonsApi } from '../api';
import type { ReturnReason, ReturnReasonConfig } from '../types';
import { returnReasonError } from '../validation';
import { useSaveValidation } from '../useSaveValidation';

const queryKey = ['config', 'return-reasons'];
const groups = [
  { requestType: 'Complaint', issueType: 'Shortage', label: 'Khiếu nại · Thiếu hàng' },
  { requestType: 'Complaint', issueType: 'Damaged', label: 'Khiếu nại · Hàng hỏng' },
  { requestType: 'Return', issueType: 'Return', label: 'Trả hàng' },
  { requestType: 'DamagedCollection', issueType: 'Damaged', label: 'Thu hồi hàng hỏng' },
] as const;

function handlingOptions(issueType: ReturnReason['issueType']) {
  return [
    { code: 'Replacement', name: issueType === 'Shortage' ? 'Giao bù hàng' : 'Đổi hàng', applies: 'Mọi đơn' },
    { code: 'DebtOffset', name: 'Cấn trừ công nợ', applies: 'Đơn công nợ' },
    { code: 'CashRefund', name: 'Hoàn tiền', applies: 'Đơn trả trước' },
  ] as const;
}

function ReasonBranch({ row, index, disabled, error, update, remove }: {
  row: ReturnReason; index: number; disabled: boolean; error?: string;
  update: (patch: Partial<ReturnReason>) => void; remove?: () => void;
}) {
  const [removedNames, setRemovedNames] = useState<Record<string, string | undefined>>({});
  const title = row.name.trim() || `Lý do ${index + 1}`;
  const group = groups.findIndex(item => item.requestType === row.requestType && item.issueType === row.issueType);
  const choices = handlingOptions(row.issueType);
  return <section className="return-reason" aria-label={title}>
    <div className="return-reason-parent">
      <FormField label="Lý do">
        <Input placeholder="Nhập lý do" disabled={disabled} maxLength={150} value={row.name}
          onChange={e => update({ name: e.target.value })} />
      </FormField>
      <FormField label="Nhóm yêu cầu">
        <Select value={group} disabled={disabled} options={groups.map((item, i) => ({ value: String(i), label: item.label }))}
          onChange={e => {
            const { requestType, issueType } = groups[Number(e.target.value)];
            const replacement = handlingOptions(issueType)[0];
            update({ requestType, issueType, options: row.options.map(option =>
              option.code === 'Replacement' && option.name === choices[0].name ? { code: option.code, name: replacement.name } : option) });
          }} />
      </FormField>
      <div className="return-reason-actions">
        <ToggleSwitch label={`Áp dụng lý do ${title}`} hideLabel checked={row.isActive} disabled={disabled} onChange={isActive => update({ isActive })} />
        <Button size="sm" variant="danger" disabled={disabled || !remove} aria-label={`Xóa lý do ${title}`} onClick={remove}>Xóa</Button>
      </div>
    </div>
    <div className="return-reason-children">
      <strong>Hình thức xử lý mong muốn</strong>
      <div className="config-fields config-fields--three">
        {choices.map(({ code, name, applies }) => {
          const option = row.options.find(item => item.code === code);
          return <div className="return-reason-option" key={code}>
            <Checkbox label={<>{name} <span className="muted small">· {applies}</span></>} disabled={disabled}
              checked={!!option} onChange={checked => {
                if (option) setRemovedNames({ ...removedNames, [code]: option.name === name ? undefined : option.name });
                update({ options: checked ? [...row.options, { code, name: removedNames[code] ?? name }]
                  : row.options.filter(item => item.code !== code) });
              }} />
            <Input aria-label={`Tên hiển thị của ${name}`} placeholder={option ? 'Tên hiển thị' : 'Không áp dụng'}
              disabled={disabled || !option} maxLength={150} value={option?.name ?? ''}
              onChange={e => update({ options: row.options.map(item => item.code === code ? { ...item, name: e.target.value } : item) })} />
          </div>;
        })}
      </div>
      {error && <div role="alert" className="field-err">{error}</div>}
    </div>
  </section>;
}

function ReasonForm({ current, reload }: { current: ReturnReasonConfig; reload: () => Promise<boolean> }) {
  const client = useQueryClient();
  // Keep the version from the start of the edit, even if a background refresh fetches newer settings.
  const [draft, setDraft] = useState<ReturnReasonConfig | null>(null);
  const { reasons, version } = draft ?? current;
  const save = useApiMutation(returnReasonsApi.save, {
    success: 'Đã lưu lý do hoàn hàng và hình thức xử lý.',
    onSuccess: data => {
      client.setQueryData(queryKey, data);
      setDraft(null);
    },
  });
  const edit = (rows: ReturnReason[]) => setDraft({ version, reasons: rows });
  const errors = reasons.map(row => returnReasonError(row, reasons));
  const { showErrors, validate } = useSaveValidation(!errors.some(Boolean), reasons);
  const stale = version !== current.version || save.error?.status === 409;
  const dirty = draft && JSON.stringify(draft) !== JSON.stringify(current);
  return <Card title="Lý do hoàn hàng" className="return-reasons">
    <div className="config-section-body">
      <p className="note">Chọn các hình thức xử lý cho từng lý do và đặt tên hiển thị trên ứng dụng. Nhà bán lẻ chỉ thấy lựa chọn phù hợp với cách thanh toán của đơn. Thay đổi chỉ áp dụng cho yêu cầu mới.</p>
      {reasons.map((row, index) => <ReasonBranch key={`${version}:${row.code}`} row={row} index={index}
        disabled={save.isPending} error={showErrors ? errors[index] : undefined}
        update={patch => edit(reasons.map(item => item.code === row.code ? { ...item, ...patch } : item))}
        remove={reasons.length > 1 ? () => edit(reasons.filter(item => item.code !== row.code)) : undefined} />)}
      {showErrors && <Callout tone="danger">Kiểm tra lại các lý do có lỗi trước khi lưu.</Callout>}
      {stale ? <Callout tone="warn">
        Cấu hình đã thay đổi. Tải lại để bỏ bản nháp và xem phiên bản mới nhất.{' '}
        <Button size="sm" onClick={async () => { if (await reload()) { setDraft(null); save.reset(); } }}>Tải lại cấu hình</Button>
      </Callout> : save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button disabled={save.isPending} onClick={() => edit([...reasons, {
          code: crypto.randomUUID(), name: '', requestType: 'Complaint', issueType: 'Shortage', isActive: true, options: [],
        }])}>Thêm lý do</Button>
        {dirty && <span className="muted small" role="status">Có thay đổi chưa lưu</span>}
        {dirty && !stale && <Button disabled={save.isPending} onClick={() => { setDraft(null); save.reset(); }}>Hủy thay đổi</Button>}
        <Button variant="primary" disabled={!dirty || stale} loading={save.isPending} onClick={() => {
          if (validate()) save.mutate({ version, reasons: reasons.map(row => ({
            ...row, name: row.name.trim(), options: row.options.map(option => ({ ...option, name: option.name.trim() })),
          })) });
        }}>Lưu thay đổi</Button>
      </div>
    </div>
  </Card>;
}

export function ReturnReasonSettings({ active }: { active: boolean }) {
  const query = useQuery({ queryKey, queryFn: returnReasonsApi.current, enabled: active });
  const reload = async () => (await query.refetch()).isSuccess;
  if (query.data) return <>
    {query.isError && <Callout tone="warn">Không tải lại được cấu hình. Vui lòng kiểm tra kết nối rồi thử lại.</Callout>}
    <ReasonForm current={query.data} reload={reload} />
  </>;
  return <>
    <QueryState query={query}>{() => null}</QueryState>
    {query.isError && <Button loading={query.isFetching} onClick={reload}>Thử lại</Button>}
  </>;
}
