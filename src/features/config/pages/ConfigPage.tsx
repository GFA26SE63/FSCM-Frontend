import { useBulkDelete } from '../useBulkDelete';
import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button, Callout, Card, Input, PageHeader, QueryState, SimpleTable, Tabs, ToggleSwitch } from '@/shared/ui';
import { AuthenticationSettingsSection } from '../components/AuthenticationSettingsSection';
import { InventoryReasonSettingsSection } from '../components/InventoryReasonSettingsSection';
import { RetailerModelSettings } from '../components/RetailerModelSettings';
import { EmailSettingsSection } from '../components/EmailSettingsSection';
import { FiscalYearSettings } from '../components/FiscalYearSettings';
import { BackgroundJobsSection } from '../components/BackgroundJobsSection';
import { WeightsEditor } from '../components/WeightsEditor';
import { TransitTableSection } from '../components/TransitTableSection';
import { DeliverySettingsForm } from '../components/DeliverySettingsForm';
import { PaymentSettingsForm } from '../components/PaymentSettingsForm';
import { DeliveryPreparationSettingsSection, type PreparationDraft } from '../components/DeliveryPreparationSettingsSection';
import { ProductionHolidaySettings } from '../components/ProductionHolidaySettings';
import { useBackgroundJobs, useRunSchedule, useSaveConfig, useSettings, useTransitTable } from '../hooks';
import type { SystemSettings } from '../types';
import { integerInRange, validAllocationCutoffs, validAllocationWeights } from '../validation';
import '../config.css';

export function SettingsForm({ settings }: { settings: SystemSettings }) {
  const [weights, setWeights] = useState({ wE: String(settings.allocation.wE), wD: String(settings.allocation.wD), wQ: String(settings.allocation.wQ) });
  const [demoFastScan, setDemoFastScan] = useState(settings.demoFastScanEnabled);
  const [cutoffTimes, setCutoffTimes] = useState(settings.allocationCutoffTimes);
  const [recoveryEnabled, setRecoveryEnabled] = useState(settings.allocationRecovery?.enabled);
  const [preparation, setPreparation] = useState<PreparationDraft | undefined>(() => {
    const current = settings.deliveryPreparation;
    return current && { enabled: current.enabled, hours: String(current.leadHours), minutes: String(current.retryMinutes) };
  });
  const dirty = Object.entries(weights).some(([key, value]) => value !== String(settings.allocation[key as keyof typeof settings.allocation]))
    || demoFastScan !== settings.demoFastScanEnabled || JSON.stringify(cutoffTimes) !== JSON.stringify(settings.allocationCutoffTimes)
    || recoveryEnabled !== settings.allocationRecovery?.enabled
    || JSON.stringify(preparation) !== JSON.stringify(settings.deliveryPreparation && { enabled: settings.deliveryPreparation.enabled, hours: String(settings.deliveryPreparation.leadHours), minutes: String(settings.deliveryPreparation.retryMinutes) });
  const save = useSaveConfig();
  const cutoffRows = cutoffTimes.map((value, index) => ({ value, index }));
  const bulk = useBulkDelete(cutoffRows, indexes => setCutoffTimes(current => current.filter((_, index) => !indexes.has(index))),
    { pending: save.isPending, minRows: 1, inHeader: true });
  const validWeights = validAllocationWeights(Object.values(weights));
  const validCutoffs = validAllocationCutoffs(cutoffTimes);
  const validPreparation = !preparation || (integerInRange(preparation.hours, 0, 168) && integerInRange(preparation.minutes, 1, 1440));
  const valid = validWeights && validCutoffs && validPreparation;
  const { showErrors, validate } = useSaveValidation(valid, weights, cutoffTimes, preparation);
  return <div className="config-sections">
    <Card title="Trọng số phân bổ đơn hàng">
      <WeightsEditor showErrors={showErrors} value={weights} onChange={setWeights} />
    </Card>
    <Card title="Giờ chốt phân bổ đơn hàng" actions={
      <Button variant="primary" disabled={save.isPending || cutoffTimes.length >= 24}
        onClick={() => setCutoffTimes(current => [...current, ''])}>Thêm giờ chốt</Button>
    }>
      <div className="config-section-body">
        <SimpleTable paginate={false} rows={cutoffRows} empty="Chưa có giờ chốt nào." columns={[
          bulk.column,
          { header: 'STT', cell: row => row.index + 1 },
          { header: 'Giờ chốt', cell: row => <Input type="time" step={60} aria-label={`Giờ chốt ${row.index + 1}`} value={row.value}
            onChange={event => setCutoffTimes(current => current.map((slot, i) => i === row.index ? event.target.value : slot))} /> },
          { header: 'Thao tác', width: '100px', cell: row => <Button size="sm" variant="danger" disabled={save.isPending || cutoffTimes.length <= 1}
            onClick={() => bulk.remove([row.index])}>Xóa</Button> },
        ]} />
        <div className="config-actions">
          {bulk.actions}
          {bulk.footerDelete}
        </div>
        {showErrors && !validCutoffs && <Callout tone="danger">Cần từ 1 đến 24 giờ chốt khác nhau, nhập đủ và theo thứ tự tăng dần.</Callout>}
      </div>
    </Card>
    <Card title="Quét nhanh trên ứng dụng di động">
      <div className="config-section-body">
        <ToggleSwitch label='Hiện nút "Quét nhanh" (demo) trên ứng dụng di động' checked={demoFastScan} onChange={setDemoFastScan} />
      </div>
    </Card>
    <Card title="Phục hồi phân bổ bị gián đoạn">
      <div className="config-section-body">
        {recoveryEnabled === undefined ? <Callout tone="warn">Chưa có cấu hình phục hồi phân bổ trên máy chủ.</Callout>
          : <ToggleSwitch label="Phục hồi phân bổ bị gián đoạn" checked={recoveryEnabled} onChange={setRecoveryEnabled} />}
      </div>
    </Card>
    {preparation ? <DeliveryPreparationSettingsSection draft={preparation} onChange={setPreparation}
      showErrors={showErrors && !validPreparation} /> : <Callout tone="warn">Backend chưa hỗ trợ cấu hình chuẩn bị DO.</Callout>}
    {showErrors && !validWeights && <Callout tone="danger">Trọng số phải không âm và có tổng bằng 1.</Callout>}
    <div className="config-actions config-save-actions">
      <Button variant="primary" title="Lưu cấu hình phân bổ" disabled={!dirty} loading={save.isPending} onClick={() => {
        if (save.isPending || !validate()) return;
        save.mutate({ keys: ['allocation.weights', 'allocation.cutoff_times', 'demo.fast_scan_enabled', 'delivery.preparation', 'jobs.allocation_recovery'], settings: {
          ...settings, allocation: { wE: Number(weights.wE), wD: Number(weights.wD), wQ: Number(weights.wQ) },
          demoFastScanEnabled: demoFastScan, allocationCutoffTimes: cutoffTimes,
          allocationRecovery: recoveryEnabled === undefined ? undefined : { enabled: recoveryEnabled },
          deliveryPreparation: preparation && {
            enabled: preparation.enabled, leadHours: Number(preparation.hours), retryMinutes: Number(preparation.minutes),
          },
        } });
      }}>Lưu</Button>
    </div>
  </div>;
}

export function ConfigPage() {
  const isAdmin = useAuth().user?.role === 'Admin';
  const settings = useSettings(), transit = useTransitTable(), schedule = useRunSchedule(), jobs = useBackgroundJobs();
  const [tab, setTab] = useState<'allocation' | 'delivery' | 'batches' | 'production' | 'inventory-reasons' | 'retailers' | 'payment' | 'authentication' | 'email'>('allocation');
  const [productionTab, setProductionTab] = useState<'holidays' | 'fiscal-years'>('holidays');
  const [deliveryTab, setDeliveryTab] = useState<'conditions' | 'transit'>('conditions');
  return <div className="config-page">
    <PageHeader title="Cấu hình hệ thống" subtitle="Quản lý cấu hình theo từng nhóm chức năng." />
    <Tabs items={[
      { key: 'allocation', label: 'Phân bổ đơn' },
      { key: 'delivery', label: 'Vận tải' },
      { key: 'batches', label: 'Lô hàng' },
      ...(isAdmin ? [{ key: 'production' as const, label: 'Kế hoạch sản xuất' }] : []),
      { key: 'inventory-reasons', label: 'Xử lý hàng' },
      { key: 'retailers', label: 'Nhà bán lẻ' },
      { key: 'payment', label: 'Báo giá & Thanh toán' },
      { key: 'authentication', label: 'Xác thực' },
      { key: 'email', label: 'Email' },
    ]} value={tab} onChange={setTab} />
    <div role="tabpanel" aria-label="Phân bổ đơn" hidden={tab !== 'allocation'} className="config-panel">
      <QueryState query={settings}>{s => <SettingsForm key={JSON.stringify([s.allocation, s.allocationCutoffTimes, s.demoFastScanEnabled, s.deliveryPreparation, s.allocationRecovery])} settings={s} />}</QueryState>
    </div>
    <div role="tabpanel" aria-label="Vận tải" hidden={tab !== 'delivery'} className="config-panel">
      <div className="config-subtabs">
        <Tabs variant="pills" items={[
          { key: 'conditions', label: 'Điều kiện & Thời gian giao hàng' },
          { key: 'transit', label: 'Bảng vận chuyển' },
        ]} value={deliveryTab} onChange={setDeliveryTab} />
      </div>
      <div role="tabpanel" aria-label="Điều kiện & Thời gian giao hàng" hidden={deliveryTab !== 'conditions'} className="config-subpanel">
        <QueryState query={settings}>{s => <QueryState query={schedule}>{timing =>
          <DeliverySettingsForm settings={s} schedule={timing} key={JSON.stringify([
            s.dmaxRetailerKm, s.orderStepCartons, s.defaultMlorRatio, s.orderCompletionGraceDays,
            timing.timeZone, timing.preparationMinutes, timing.bufferMinutes, timing.dispatchSlotsLocalTime,
          ])} />
        }</QueryState>}</QueryState>
      </div>
      <div role="tabpanel" aria-label="Bảng vận chuyển" hidden={deliveryTab !== 'transit'} className="config-subpanel">
        <Card>
          <QueryState query={transit}>{t => <TransitTableSection current={t} />}</QueryState>
        </Card>
      </div>
    </div>
    <div role="tabpanel" aria-label="Lô hàng" hidden={tab !== 'batches'} className="config-panel">
      <QueryState query={jobs}>{s => <BackgroundJobsSection key={JSON.stringify([s.dateTracker, s.inventoryOutbox])} current={s} />}</QueryState>
    </div>
    {isAdmin && <div role="tabpanel" aria-label="Kế hoạch sản xuất" hidden={tab !== 'production'} className="config-panel">
      <div className="config-subtabs">
        <Tabs variant="pills" items={[
          { key: 'holidays', label: 'Ngày nghỉ sản xuất' },
          { key: 'fiscal-years', label: 'Năm tài chính' },
        ]} value={productionTab} onChange={setProductionTab} />
      </div>
      <div role="tabpanel" aria-label="Ngày nghỉ sản xuất" hidden={productionTab !== 'holidays'} className="config-subpanel">
        <ProductionHolidaySettings />
      </div>
      <div role="tabpanel" aria-label="Năm tài chính" hidden={productionTab !== 'fiscal-years'} className="config-subpanel">
        <QueryState query={jobs}>{s => <FiscalYearSettings key={JSON.stringify(s.productionPlanning)} current={s.productionPlanning} />}</QueryState>
      </div>
    </div>}
    <div role="tabpanel" aria-label="Xác thực" hidden={tab !== 'authentication'} className="config-panel">
      {tab === 'authentication' && <AuthenticationSettingsSection />}
    </div>
    <div role="tabpanel" aria-label="Xử lý hàng" hidden={tab !== 'inventory-reasons'} className="config-panel">
      {tab === 'inventory-reasons' && <InventoryReasonSettingsSection />}
    </div>
    <div role="tabpanel" aria-label="Email" hidden={tab !== 'email'} className="config-panel">
      {tab === 'email' && <EmailSettingsSection />}
    </div>
    <div role="tabpanel" aria-label="Nhà bán lẻ" hidden={tab !== 'retailers'} className="config-panel">
      {tab === 'retailers' && <RetailerModelSettings />}
    </div>
    <div role="tabpanel" aria-label="Báo giá & Thanh toán" hidden={tab !== 'payment'} className="config-panel">
      <QueryState query={jobs}>{s => <QueryState query={settings}>{business =>
        <PaymentSettingsForm deadline={s.orderDeadline} linkLifetime={business.payOsLinkLifetimeMinutes}
          quoteResponseWindow={business.quoteResponseWindowMinutes}
          key={JSON.stringify([s.orderDeadline, business.payOsLinkLifetimeMinutes, business.quoteResponseWindowMinutes])} />
      }</QueryState>}</QueryState>
    </div>
  </div>;
}
