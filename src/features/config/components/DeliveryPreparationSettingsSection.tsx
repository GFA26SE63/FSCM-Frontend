import { Callout, Card, FormField, Input, ToggleSwitch } from '@/shared/ui';

export interface PreparationDraft { enabled: boolean; hours: string; minutes: string }

export function DeliveryPreparationSettingsSection({ draft, onChange, showErrors }: {
  draft: PreparationDraft;
  onChange: (value: PreparationDraft) => void;
  showErrors: boolean;
}) {
  const { enabled, hours, minutes } = draft;
  return <Card title="Tự động chuẩn bị DO">
    <div className="config-section-body">
      <ToggleSwitch label="Tự tạo DO và phân bổ các đợt đủ điều kiện" checked={enabled} onChange={enabled => onChange({ ...draft, enabled })} />
      <div className="config-fields config-fields--two">
        <FormField label="Chuẩn bị trước ngày giao (giờ)" hint="0–168 giờ. Tính trước giờ booking; không có booking thì tính trước 00:00 ngày giao, giờ Việt Nam.">
          <Input aria-label="Chuẩn bị trước ngày giao (giờ)" inputMode="numeric" value={hours} onChange={e => onChange({ ...draft, hours: e.target.value })} /></FormField>
        <FormField label="Thử lại sau lỗi (phút)" hint="1–1440 phút. Nhân viên có thể thử lại ngay khi đã xử lý nguyên nhân.">
          <Input aria-label="Thử lại sau lỗi (phút)" inputMode="numeric" value={minutes} onChange={e => onChange({ ...draft, minutes: e.target.value })} /></FormField>
      </div>
      {showErrors && <Callout tone="danger">Nhập số nguyên trong giới hạn cho phép.</Callout>}
    </div>
  </Card>;
}
