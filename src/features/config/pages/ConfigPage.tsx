import { useBulkDelete } from '../useBulkDelete';
import { useSaveValidation } from '../useSaveValidation';
import { useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button, Callout, Card, Input, PageHeader, QueryState, SimpleTable, Tabs, ToggleSwitch } from '@/shared/ui';
import { AuthenticationSettingsSection } from '../components/AuthenticationSettingsSection';
import { InventoryReasonSettingsSection } from '../components/InventoryReasonSettingsSection';
import { RetailerModelSettings } from '../components/RetailerModelSettings';
import { EmailSettingsSection } from '../components/EmailSettingsSection';
import { BackgroundJobsSection } from '../components/BackgroundJobsSection';
import { WeightsEditor } from '../components/WeightsEditor';
import { TransitTableSection } from '../components/TransitTableSection';
import { DeliverySettingsForm } from '../components/DeliverySettingsForm';
import { PaymentSettingsForm } from '../components/PaymentSettingsForm';
import { DeliveryPreparationSettingsSection } from '../components/DeliveryPreparationSettingsSection';
import { ProductionHolidaySettings } from '../components/ProductionHolidaySettings';
import { useBackgroundJobs, useRunSchedule, useSaveConfig, useSettings, useTransitTable } from '../hooks';
import type { SystemSettings } from '../types';
import { validAllocationCutoffs, validAllocationWeights } from '../validation';
import '../config.css';

export function SettingsForm({ settings }: { settings: SystemSettings }) {
  const [weights, setWeights] = useState({ wE: String(settings.allocation.wE), wD: String(settings.allocation.wD), wQ: String(settings.allocation.wQ) });
  const [demoFastScan, setDemoFastScan] = useState(settings.demoFastScanEnabled);
  const [cutoffTimes, setCutoffTimes] = useState(settings.allocationCutoffTimes);
  const save = useSaveConfig();
  const cutoffRows = cutoffTimes.map((value, index) => ({ value, index }));
  const bulk = useBulkDelete(cutoffRows, indexes => setCutoffTimes(current => current.filter((_, index) => !indexes.has(index))),
    { pending: save.isPending, minRows: 1 });
  const validWeights = validAllocationWeights(Object.values(weights));
  const validCutoffs = validAllocationCutoffs(cutoffTimes);
  const valid = validWeights && validCutoffs;
  const { showErrors, validate } = useSaveValidation(valid, weights, cutoffTimes);
  return <div className="config-sections">
    <Card title="Trọng số phân bổ đơn hàng">
      <WeightsEditor showErrors={showErrors} value={weights} onChange={setWeights} />
    </Card>
    <Card title="Giờ chốt phân bổ đơn hàng">
      <div className="config-section-body">
        <SimpleTable paginate={false} rows={cutoffRows} empty="Chưa có giờ chốt nào." columns={[
          bulk.column,
          { header: '#', width: '48px', cell: row => row.index + 1 },
          { header: 'Giờ chốt', cell: row => <Input type="time" step={60} aria-label={`Giờ chốt ${row.index + 1}`} value={row.value}
            onChange={event => setCutoffTimes(current => current.map((slot, i) => i === row.index ? event.target.value : slot))} /> },
          { header: '', width: '80px', cell: row => <Button size="sm" variant="danger" disabled={save.isPending || cutoffTimes.length <= 1}
            onClick={() => bulk.remove([row.index])}>Xóa</Button> },
        ]} />
        <div className="config-actions">
          {bulk.actions}
          <Button disabled={cutoffTimes.length >= 24} onClick={() => setCutoffTimes(current => [...current, ''])}>Thêm giờ chốt</Button>
        </div>
        <p className="muted">Giờ Việt Nam (UTC+7). Yêu cầu chưa phân bổ dùng lịch mới; các đợt đã phân bổ giữ nguyên giờ chốt.</p>
        {showErrors && !validCutoffs && <Callout tone="danger">Cần từ 1 đến 24 giờ chốt khác nhau, nhập đủ và theo thứ tự tăng dần.</Callout>}
      </div>
    </Card>
    <Card title="Quét nhanh trên ứng dụng di động">
      <div className="config-section-body">
        <ToggleSwitch label='Hiện nút "Quét nhanh" (demo) trên ứng dụng di động' checked={demoFastScan} onChange={setDemoFastScan} />
        {demoFastScan && <Callout tone="danger">Khi bật, ứng dụng nhận sẵn danh sách mã thùng của phiếu nhập, phiếu xuất kho và lô hàng đang giao, nên việc quét không còn chứng minh hàng thực tế. Chỉ bật khi demo và tắt ngay sau đó.</Callout>}
      </div>
    </Card>
    {showErrors && !validWeights && <Callout tone="danger">Trọng số phải không âm và có tổng bằng 1.</Callout>}
    <div className="config-actions">
      <Button variant="primary" loading={save.isPending} onClick={() => {
        if (save.isPending || !validate()) return;
        save.mutate({ keys: ['allocation.weights', 'allocation.cutoff_times', 'demo.fast_scan_enabled'], settings: {
          ...settings, allocation: { wE: Number(weights.wE), wD: Number(weights.wD), wQ: Number(weights.wQ) },
          demoFastScanEnabled: demoFastScan, allocationCutoffTimes: cutoffTimes,
        } });
      }}>Lưu cấu hình phân bổ</Button>
    </div>
  </div>;
}

export function ConfigPage() {
  const isAdmin = useAuth().user?.role === 'Admin';
  const settings = useSettings(), transit = useTransitTable(), schedule = useRunSchedule(), jobs = useBackgroundJobs();
  const [tab, setTab] = useState<'allocation' | 'delivery' | 'batches' | 'production' | 'inventory-reasons' | 'retailers' | 'payment' | 'authentication' | 'email'>('allocation');
  const [deliveryTab, setDeliveryTab] = useState<'conditions' | 'transit'>('conditions');
  return <div className="config-page">
    <PageHeader title="Cấu hình hệ thống" subtitle="Quản lý cấu hình theo từng nhóm chức năng." />
    <Tabs items={[
      { key: 'allocation', label: 'Phân bổ đơn hàng' },
      { key: 'delivery', label: 'Vận chuyển & Giao hàng' },
      { key: 'batches', label: 'Lô hàng & sản xuất' },
      ...(isAdmin ? [{ key: 'production' as const, label: 'Kế hoạch sản xuất' }] : []),
      { key: 'inventory-reasons', label: 'Xử lý hàng' },
      { key: 'retailers', label: 'Nhà bán lẻ' },
      { key: 'payment', label: 'Báo giá & Thanh toán' },
      { key: 'authentication', label: 'Xác thực' },
      { key: 'email', label: 'Email' },
    ]} value={tab} onChange={setTab} />
    <div role="tabpanel" aria-label="Phân bổ đơn hàng" hidden={tab !== 'allocation'} className="config-panel">
      <QueryState query={settings}>{s => <SettingsForm key={JSON.stringify([s.allocation, s.allocationCutoffTimes, s.demoFastScanEnabled])} settings={s} />}</QueryState>
      <DeliveryPreparationSettingsSection />
    </div>
    <div role="tabpanel" aria-label="Vận chuyển & Giao hàng" hidden={tab !== 'delivery'} className="config-panel">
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
    <div role="tabpanel" aria-label="Lô hàng & sản xuất" hidden={tab !== 'batches'} className="config-panel">
      <QueryState query={jobs}>{s => <BackgroundJobsSection key={JSON.stringify([s.dateTracker, s.inventoryOutbox, s.allocationRecovery, s.productionPlanning])} current={s} />}</QueryState>
    </div>
    {isAdmin && tab === 'production' && <div role="tabpanel" aria-label="Kế hoạch sản xuất" className="config-panel">
      <ProductionHolidaySettings />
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
