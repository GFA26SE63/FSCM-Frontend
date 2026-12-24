import { useSaveValidation } from '../useSaveValidation';
import { useBulkDelete } from '../useBulkDelete';
import { useState } from 'react';
import { Button, Callout, Card, FormDialog, Input, QueryState, SimpleTable, ToggleSwitch } from '@/shared/ui';
import { useRetailerModelTypes, type RetailerModelType } from '@/shared/hooks/useRetailerModelTypes';
import { useSaveConfigurationEntries } from '../hooks';

function RetailerModelForm({ initial }: { initial: RetailerModelType[] }) {
  const [rows, setRows] = useState(initial);
  const [adding, setAdding] = useState(false);
  const save = useSaveConfigurationEntries();
  const bulk = useBulkDelete(rows, indexes => setRows(current => current.filter((_, index) => !indexes.has(index))),
    { pending: save.isPending, minRows: 1, inHeader: true });
  const labels = rows.map(row => row.label.trim().toLowerCase());
  const valid = rows.some(row => row.enabled) && labels.every(Boolean) && new Set(labels).size === labels.length;
  const { showErrors, validate } = useSaveValidation(valid, rows);
  const dirty = rows.length !== initial.length || rows.some((row, index) =>
    row.label.trim() !== initial[index]?.label || row.enabled !== initial[index]?.enabled);
  const update = (code: string, patch: Partial<Pick<RetailerModelType, 'label' | 'enabled'>>) => {
    setRows(current => current.map(row => row.code === code ? { ...row, ...patch } : row));
  };
  return <Card className="config-retailer-models" title="Loại mô hình nhà bán lẻ" actions={
    <Button variant="primary" disabled={rows.length >= 50 || save.isPending} onClick={() => setAdding(true)}>Thêm mô hình</Button>
  }>
    <div className="config-section-body">
      <SimpleTable rows={rows} compact paginate={false} columns={[
        bulk.column,
        { header: 'Tên hiển thị', cell: row => <Input aria-label={`Tên hiển thị của ${row.code}`}
          required maxLength={100} value={row.label} readOnly={save.isPending}
          onChange={e => update(row.code, { label: e.target.value })} /> },
        { header: 'Mã mô hình', cell: row => <code className="config-retailer-model-code">{row.code}</code> },
        { header: 'Cho phép khai báo', cell: row => <ToggleSwitch hideLabel hideState label={`Cho phép khai báo ${row.label || row.code}`}
          checked={row.enabled} disabled={save.isPending} onChange={enabled => update(row.code, { enabled })} /> },
        { header: 'Thao tác', width: '90px', cell: (_, index) =>
          <Button size="sm" variant="danger" disabled={save.isPending || rows.length <= 1}
            onClick={() => bulk.remove([index])}>Xóa</Button> },
      ]} />
      {showErrors && <Callout tone="danger">Nhập tên khác nhau cho các mô hình và bật ít nhất một mô hình.</Callout>}
      {save.error && <Callout tone="danger">{save.error.message}</Callout>}
      {bulk.actions}
      <div className="config-actions config-save-actions">
        {bulk.footerDelete}
        {dirty && <span className="muted small" role="status">Có thay đổi chưa lưu</span>}
        <Button variant="primary" disabled={!dirty} loading={save.isPending}
          onClick={() => {
            if (validate()) save.mutate([{ key: 'retailer.model_types', value: rows.map(row => ({ ...row, label: row.label.trim() })) }]);
          }}>
          Lưu thay đổi
        </Button>
      </div>
      {adding && <FormDialog open title="Thêm mô hình nhà bán lẻ" width={480} columns={1}
        initial={{ label: '', code: '' }} submitLabel="Thêm vào danh sách" onClose={() => setAdding(false)}
        fields={[
          { key: 'label', label: 'Tên hiển thị', required: true, validate: value => {
            const label = String(value).trim();
            if (label.length > 100) return 'Tên hiển thị được nhập tối đa 100 ký tự.';
            if (labels.includes(label.toLowerCase())) return 'Tên này đã có trong danh sách.';
          } },
          { key: 'code', label: 'Mã mô hình', required: true,
            hint: 'Bắt đầu bằng chữ cái Latin. Dùng tối đa 30 chữ cái, số, dấu gạch ngang hoặc gạch dưới.',
            validate: value => {
              const code = String(value).trim();
              if (!/^[A-Za-z][A-Za-z0-9_-]{0,29}$/.test(code)) return 'Mã mô hình không hợp lệ.';
              if (rows.some(row => row.code.toLowerCase() === code.toLowerCase())) return 'Mã này đã có trong danh sách.';
            },
          },
        ]} onSubmit={values => {
          setRows(current => [...current, { code: String(values.code).trim(), label: String(values.label).trim(), enabled: true }]);
          setAdding(false);
        }} />}
    </div>
  </Card>;
}

export function RetailerModelSettings() {
  const query = useRetailerModelTypes();
  return <QueryState query={query}>{rows => <RetailerModelForm key={JSON.stringify(rows)} initial={rows} />}</QueryState>;
}
