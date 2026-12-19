import { Select } from '@/shared/ui';
import type { ReasonSetting } from '@/shared/hooks/useInventoryReasonOptions';

/** Dropdown chọn giá trị cấu hình sẵn. Giá trị đã chọn từ trước nhưng nay bị tắt/xóa vẫn được giữ để không mất. */
export function ReasonSelect({ value, items, placeholder, disabled, required, ariaLabel, onChange }: {
  value: string; items?: ReasonSetting[]; placeholder: string; disabled?: boolean; required?: boolean; ariaLabel?: string;
  onChange: (value: string) => void;
}) {
  const labels = (items ?? []).filter(item => item.enabled).map(item => item.label);
  if (value && !labels.includes(value)) labels.push(value);
  return <Select aria-label={ariaLabel} value={value} placeholder={items ? placeholder : 'Đang tải…'} options={labels}
    disabled={disabled || !items} required={required} onChange={event => onChange(event.target.value)} />;
}
