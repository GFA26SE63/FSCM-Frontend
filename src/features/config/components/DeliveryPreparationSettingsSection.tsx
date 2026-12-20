import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { Button, Callout, Card, FormField, Input, QueryState, ToggleSwitch } from '@/shared/ui';
import { useSaveConfigurationEntries } from '../hooks';
import { integerInRange } from '../validation';

interface PreparationSettings { enabled: boolean; leadHours: number; retryMinutes: number }
function PreparationForm({ current }: { current: PreparationSettings }) {
  const [enabled, setEnabled] = useState(current.enabled);
  const [hours, setHours] = useState(String(current.leadHours));
  const [minutes, setMinutes] = useState(String(current.retryMinutes));
  const save = useSaveConfigurationEntries();
  const valid = integerInRange(hours, 0, 168) && integerInRange(minutes, 1, 1440);
  const { showErrors, validate } = useSaveValidation(valid, hours, minutes);
  return <Card title="Tự động chuẩn bị DO">
    <div className="config-section-body">
      <ToggleSwitch label="Tự tạo DO và phân bổ các đợt đủ điều kiện" checked={enabled} onChange={setEnabled} />
      <div className="config-fields config-fields--two">
        <FormField label="Chuẩn bị trước ngày giao (giờ)" hint="0–168 giờ. Tính trước giờ booking; không có booking thì tính trước 00:00 ngày giao, giờ Việt Nam.">
          <Input aria-label="Chuẩn bị trước ngày giao (giờ)" inputMode="numeric" value={hours} onChange={e => setHours(e.target.value)} /></FormField>
        <FormField label="Thử lại sau lỗi (phút)" hint="1–1440 phút. Nhân viên có thể thử lại ngay khi đã xử lý nguyên nhân.">
          <Input aria-label="Thử lại sau lỗi (phút)" inputMode="numeric" value={minutes} onChange={e => setMinutes(e.target.value)} /></FormField>
      </div>
      <p className="muted">Kiểm tra mỗi 30 giây. Chỉ chuẩn bị lịch đã xác nhận, có lô thực tế, nguồn giữ và booking hợp lệ. Tắt tự động vẫn cho phép chuẩn bị thủ công trong khoảng thời gian này.</p>
      <p className="muted">Lô và giá vẫn chờ nhân viên duyệt; thời hạn phản hồi của retailer bắt đầu khi gửi báo giá.</p>
      {showErrors && <Callout tone="danger">Nhập số nguyên trong giới hạn cho phép.</Callout>}
      {save.error && <Callout tone="danger">Không lưu được cấu hình. Vui lòng thử lại.</Callout>}
      <Button variant="primary" loading={save.isPending} onClick={() => {
        if (!validate()) return;
        save.mutate([
          { key: 'delivery.preparation', value: { enabled, leadHours: Number(hours), retryMinutes: Number(minutes) } },
        ]);
      }}>Lưu cấu hình chuẩn bị DO</Button>
    </div>
  </Card>;
}

export function DeliveryPreparationSettingsSection() {
  const query = useQuery({ queryKey: ['config', 'delivery-preparation'], queryFn: async () => {
    const result = await graphql<{ businessConfigurations: { key: string; value: PreparationSettings }[] }>('query { businessConfigurations { key value } }');
    const settings = result.businessConfigurations.find(row => row.key === 'delivery.preparation')?.value;
    if (!settings) throw new Error('Backend chưa hỗ trợ cấu hình chuẩn bị DO.');
    return settings;
  } });
  return <QueryState query={query}>{settings => <PreparationForm key={JSON.stringify(settings)} current={settings} />}</QueryState>;
}
