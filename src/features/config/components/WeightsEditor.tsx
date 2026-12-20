import { FormField, Input } from '@/shared/ui';
import { validAllocationWeights } from '../validation';
import type { Weights } from '../types';

const keys: { k: keyof Weights; label: string }[] = [
  { k: 'wE', label: 'wE – HSD còn lại' },
  { k: 'wD', label: 'wD – khoảng cách' },
  { k: 'wQ', label: 'wQ – số lượng' },
];

/** Three weights that must add up to 1. Values are kept as strings while typing. */
export function WeightsEditor({ value, onChange, showErrors = true }: { showErrors?: boolean; value: Record<keyof Weights, string>; onChange: (v: Record<keyof Weights, string>) => void }) {
  const sum = keys.reduce((a, { k }) => a + (Number(value[k]) || 0), 0);
  const ok = validAllocationWeights(Object.values(value));
  return (
    <div className="form-grid">
      {keys.map(({ k, label }) => (
        <FormField key={k} label={label} error={showErrors && (!value[k].trim() || !Number.isFinite(Number(value[k])) || Number(value[k]) < 0 || Number(value[k]) > 1) ? 'Nhập số từ 0 đến 1.' : null}>
          <Input inputMode="decimal" value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value.replace(',', '.') })} />
        </FormField>
      ))}
      <span className={!showErrors || ok ? 'muted small' : 'field-err'} style={{ gridColumn: '1 / -1' }}>
        Tổng = {Number(sum.toPrecision(12))} {ok ? '(hợp lệ)' : showErrors ? '– phải bằng 1.' : ''}
      </span>
    </div>
  );
}
