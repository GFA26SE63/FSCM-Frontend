import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button, Callout, FormField, Input, Modal } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { canManageKpi, kpiApi } from '../api';
import { kpiPercent } from '../filters';
import type { KpiConfigPayload } from '../types';

const METRICS = [
  { name: 'Đơn thành công', target: 'successfulOrdersTarget', weight: 'successfulOrdersWeight' },
  { name: 'Điểm bán đã phục vụ', target: 'retailersServedTarget', weight: 'retailersServedWeight' },
  { name: 'Điểm bán mới', target: 'newRetailersTarget', weight: 'newRetailersWeight' },
  { name: 'Tỷ lệ khuyến mãi trên doanh thu', target: 'promotionRevenueRatioMaximum', weight: 'promotionRevenueRatioWeight' },
] as const;

export function KpiConfigDialog({ open, onClose, onSaved }: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [draft, setDraft] = useState<KpiConfigPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !user || !canManageKpi(user)) return;
    let active = true;
    setLoading(true);
    setError('');
    setDraft(null);
    void kpiApi.getKpiConfig(user)
      .then(value => { if (active) setDraft(value); })
      .catch(err => { if (active) setError(errorMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, user]);

  const totalWeight = draft ? METRICS.reduce((sum, metric) => sum + draft[metric.weight], 0) : 0;
  const valid = !!draft && Math.abs(totalWeight - 1) < 0.000001 &&
    METRICS.every(({ target, weight }) => draft[target] > 0 && draft[weight] >= 0 && draft[weight] <= 1) &&
    draft.promotionRevenueRatioMaximum < 1;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!user || !draft || !valid) return;
    setSaving(true);
    setError('');
    try {
      await kpiApi.saveKpiConfig(draft, user);
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Cấu hình chỉ tiêu & trọng số KPI" width={620}
      footer={<div className="row-wrap">
        <Button onClick={onClose} disabled={saving}>Hủy</Button>
        <Button type="submit" form="kpi-config-form" variant="primary" loading={saving} disabled={loading || !valid}>
          Lưu cấu hình
        </Button>
      </div>}
    >
      {error && <Callout tone="danger">{error}</Callout>}
      {loading && <p role="status">Đang tải cấu hình KPI…</p>}
      {!loading && draft && (
        <form id="kpi-config-form" onSubmit={save}>
          <p className="muted small">Báo cáo chọn phiên bản cấu hình theo ngày kết thúc kỳ. Tổng trọng số phải bằng 100%.</p>
          {METRICS.map(({ name, target, weight }) => {
            const isRatio = target === 'promotionRevenueRatioMaximum';
            return (
              <fieldset key={target} className="kpi-config-metric" disabled={saving}>
                <legend>{name}</legend>
                <FormField label={isRatio ? 'Mức tối đa (%)' : 'Mục tiêu'} required>
                  <Input type="number" min={isRatio ? 0.01 : 1} max={isRatio ? 99.99 : undefined} step={isRatio ? 0.01 : 1}
                    value={(isRatio ? kpiPercent(draft[target]) : draft[target]) || ''}
                    onChange={event => {
                      const value = Number(event.target.value);
                      setDraft(current => current && ({ ...current, [target]: isRatio ? value / 100 : value }));
                    }} />
                </FormField>
                <FormField label="Trọng số (%)" required>
                  <Input type="number" min={0} max={100} step={0.01} value={kpiPercent(draft[weight])}
                    onChange={event => {
                      const value = Number(event.target.value);
                      setDraft(current => current && ({ ...current, [weight]: value / 100 }));
                    }} />
                </FormField>
              </fieldset>
            );
          })}
          <p aria-live="polite">Tổng trọng số <strong>{kpiPercent(totalWeight).toLocaleString('vi-VN')}%</strong></p>
        </form>
      )}
    </Modal>
  );
}
