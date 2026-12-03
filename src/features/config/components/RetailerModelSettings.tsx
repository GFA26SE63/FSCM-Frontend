import { useState } from 'react';
import { Button, Callout, Card, Checkbox, FormField, Input, QueryState } from '@/shared/ui';
import { useRetailerModelTypes, type RetailerModelType } from '@/shared/hooks/useRetailerModelTypes';
import { useSaveConfigurationEntries } from '../hooks';

function RetailerModelForm({ initial }: { initial: RetailerModelType[] }) {
  const [rows, setRows] = useState(initial);
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const save = useSaveConfigurationEntries();
  const labels = rows.map(row => row.label.trim().toLowerCase());
  const valid = rows.some(row => row.enabled) && labels.every(Boolean) && new Set(labels).size === labels.length;
  const canAdd = rows.length < 50 && /^[A-Za-z][A-Za-z0-9_-]{0,29}$/.test(newCode.trim())
    && Boolean(newLabel.trim()) && !rows.some(row => row.code.toLowerCase() === newCode.trim().toLowerCase());
  const update = (code: string, patch: Partial<Pick<RetailerModelType, 'label' | 'enabled'>>) => {
    setRows(current => current.map(row => row.code === code ? { ...row, ...patch } : row));
  };
  return <Card title="Loại mô hình nhà bán lẻ">
    <div className="config-section-body">
      {rows.map(row => <div className="config-fields config-fields--two" key={row.code}>
        <FormField label={`Tên mô hình · ${row.code}`} required>
          <Input maxLength={100} value={row.label} readOnly={save.isPending} onChange={e => update(row.code, { label: e.target.value })} />
        </FormField>
        <Checkbox label="Cho phép chọn khi khai báo" checked={row.enabled} disabled={save.isPending}
          onChange={enabled => update(row.code, { enabled })} />
      </div>)}
      <div className="config-fields config-fields--two">
        <FormField label="Mã mô hình mới" hint="Bắt đầu bằng chữ cái Latin. Dùng tối đa 30 chữ cái, số, dấu gạch ngang hoặc gạch dưới.">
          <Input maxLength={30} value={newCode} readOnly={save.isPending} onChange={e => setNewCode(e.target.value)} />
        </FormField>
        <FormField label="Tên mô hình mới">
          <Input maxLength={100} value={newLabel} readOnly={save.isPending} onChange={e => setNewLabel(e.target.value)} />
        </FormField>
      </div>
      <div><Button disabled={!canAdd || save.isPending} onClick={() => {
        setRows(current => [...current, { code: newCode.trim(), label: newLabel.trim(), enabled: true }]);
        setNewCode('');
        setNewLabel('');
      }}>Thêm mô hình</Button></div>
      {!valid && <Callout tone="danger">Nhập tên khác nhau cho các mô hình và bật ít nhất một mô hình.</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      <div className="config-actions">
        <Button variant="primary" disabled={!valid || save.isPending} loading={save.isPending}
          onClick={() => save.mutate([{ key: 'retailer.model_types', value: rows.map(row => ({ ...row, label: row.label.trim() })) }])}>
          Lưu loại mô hình
        </Button>
      </div>
    </div>
  </Card>;
}

export function RetailerModelSettings() {
  const query = useRetailerModelTypes();
  return <QueryState query={query}>{rows => <RetailerModelForm key={JSON.stringify(rows)} initial={rows} />}</QueryState>;
}
