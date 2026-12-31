import { expect, test, type Page } from '@playwright/test';

const id = '11111111-1111-4111-8111-111111111111';
async function session(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'preparation-test', remember: false, accessToken: 'fixture-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'fixture-refresh', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (query.includes('transitTableHistory')) return route.fulfill({ json: { data: { transitTableHistory: [] } } });
    if (query.includes('currentTransitTable')) return route.fulfill({ json: { data: { currentTransitTable: {
      id: 'transit', version: 1, maxServingDistanceMeters: 20000, bands: [], effectiveFrom: '2026-12-01T00:00:00Z', isActive: true,
    } } } });
    if (query.includes('deliverySchedule')) return route.fulfill({ json: { data: { deliverySchedule: {
      businessDate: '2026-12-13', timeZone: 'Asia/Ho_Chi_Minh', scheduleVersion: 1,
      preparationMinutes: 60, bufferMinutes: 30, dispatchSlotsLocalTime: ['09:00'], milestones: [],
    } } } });
    if (query.includes('retailerCreditTermDays')) return route.fulfill({ json: { data: { retailerCreditTermDays: [0, 30] } } });
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: {
      id: 'viewer', email: 'fixture@example.test', fullName: 'Fixture', role: 'Admin', permissions: ['orders', 'allocation', 'config'],
    } } } });
    if (query.includes('query AllocationOrderReads')) return route.fulfill({ json: { data: { entities: { orderReads: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 1 } } } } });
    if (query.includes('query OrderRead(')) return route.fulfill({ json: { data: { entities: { orderRead: {
      id, orderCode: 'SO-AUTO', isDemandOrder: true, status: 'Allocating', retailerName: 'Fixture retailer', createdByUserId: 'viewer',
      lines: [{ id: 'line', productId: 'p', sku: 'SKU', productName: 'Product', quantity: 20, allocationFragments: [], allocations: [] }],
      shipments: [], history: [], version: 1, finalPricePendingAllocation: true,
    } } } } });
    return route.fulfill({ json: { data: { notifications: { items: [], unreadCount: 0, totalCount: 0 }, entities: { users: { nodes: [] } } } } });
  });
  return errors;
}

test('global preparation shows partial outcomes and links failed SOs', async ({ page }) => {
  const errors = await session(page);
  let calls = 0;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/delivery-planning/prepare-ready')) {
      calls++; await new Promise(resolve => setTimeout(resolve, 300));
      return route.fulfill({ json: { prepared: 3, failed: 1, results: [{ salesOrderId: id, waveId: 'failed', prepared: false, error: 'Tồn kho đã thay đổi.' }] } });
    }
    if (path.endsWith('/delivery-planning/batches')) return route.fulfill({ json: [{ cutoffAt: '2026-12-13T06:00:00Z', orders: [{
      salesOrderId: id, orderCode: 'SO-AUTO', retailerName: 'Fixture', status: 'Confirmed', version: 1, orderedQuantity: 20,
      inventoryQuantity: 20, productionQuantity: 0, unscheduledQuantity: 0, impactReason: null,
    }] }] });
    if (path.endsWith('/schedule')) return route.fulfill({ json: ['09:00', '13:00', '17:00'] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/allocation');
  const button = page.getByRole('button', { name: 'Chuẩn bị tất cả đợt đủ điều kiện', exact: true });
  await button.click(); await expect(button).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'Đã chuẩn bị 3 đợt' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'SO-AUTO', exact: true })).toHaveAttribute('href', `/orders/${id}`);
  await expect(page.getByText('Tồn kho đã thay đổi.', { exact: false })).toBeVisible();
  expect(calls).toBe(1); expect(errors).toEqual([]);
});

test('SO preparation refreshes rows, exposes retry reason and respects server window', async ({ page }, testInfo) => {
  const errors = await session(page);
  let prepared = false, retried = false;
  const wave = { id: 'wave', sequence: 1, warehouseId: 'wh', warehouseCode: 'WH1', deliveryDate: '2026-12-15',
    status: 'Planned', executionOrderId: null as string | null, documentCode: null as string | null,
    executionStatus: null as string | null, officialAmount: null, paymentStatus: null, version: 1, canPrepare: true,
    preparationOpensAt: '2026-12-14T00:00:00+07:00', preparationError: null as string | null,
    lines: [{ productId: 'p', sku: 'SKU', quantity: 20, sourceKey: 'Inventory:batch', sourceKind: 'Inventory' }] };
  const plan = { salesOrderId: id, isDemandOrder: true, parentSalesOrderId: null, planId: 'plan', status: 'Confirmed',
    version: 1, orderedQuantity: 40, receivedQuantity: 0, remainingQuantity: 40, holdStatus: 'Active', customerConfirmationValid: true,
    waves: [wave, { ...wave, id: 'future', sequence: 2, canPrepare: false, preparationBlockReason: 'Chưa tới thời điểm chuẩn bị DO.' }] };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/prepare-ready')) {
      prepared = true; wave.executionOrderId = 'do'; wave.documentCode = 'DO-SO-AUTO-01'; wave.executionStatus = 'AllocationFailed';
      wave.preparationError = 'Phân bổ bị gián đoạn.';
      return route.fulfill({ json: { prepared: 0, failed: 1, results: [] } });
    }
    if (path.endsWith('/waves/wave/prepare')) {
      retried = true; wave.executionStatus = 'Quoted'; wave.preparationError = null; wave.canPrepare = false;
      return route.fulfill({ json: plan });
    }
    if (path.includes('/delivery-plan')) return route.fulfill({ json: plan });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: 'Chuẩn bị tất cả đợt đủ điều kiện', exact: true }).click();
  await expect(page.getByText('Cần kiểm tra chuẩn bị DO', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Chi tiết đợt 1', exact: true }).click();
  await expect(page.getByText('Phân bổ bị gián đoạn.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Duyệt lô và giá, gửi retailer' })).toBeVisible();
  expect(prepared).toBe(true); expect(retried).toBe(true);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Chi tiết đợt 2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Chuẩn bị DO từ lô thực tế' })).toBeDisabled();
  await expect(page.getByText('Chưa tới thời điểm chuẩn bị DO.', { exact: true }).last()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath('automatic-do-phone.png') });
  expect(errors).toEqual([]);
});

test('Admin configures the preparation window and retry interval with range validation', async ({ page }) => {
  const errors = await session(page);
  let saved: unknown;
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (!query.includes('businessConfigurations')) return route.fallback();
    return route.fulfill({ json: { data: { businessConfigurations: [
      { key: 'delivery.preparation', value: { enabled: true, leadHours: 24, retryMinutes: 15 } },
      { key: 'allocation.weights', value: { expiry: 0.5, distance: 0.3, coverage: 0.2 } },
      { key: 'allocation.service_radius_meters', value: 20000 },
      { key: 'allocation.cutoff_times', value: ['09:00', '13:00', '17:00'] },
      { key: 'jobs.date_tracker', value: { enabled: true, timeZone: 'Asia/Ho_Chi_Minh', runAtLocalTime: '00:00' } },
      { key: 'jobs.inventory_outbox', value: { enabled: true, pollIntervalSeconds: 15, batchSize: 100 } },
      { key: 'jobs.order_deadline', value: { enabled: true, pollIntervalMinutes: 15, prepaidPaymentWindowDays: 3 } },
      { key: 'jobs.allocation_recovery', value: { enabled: true } },
    ] } } });
  });
  await page.route('**/api/v1/**', route => {
    if (route.request().method() === 'PUT' && route.request().url().endsWith('/configurations/batch')) {
      saved = route.request().postDataJSON(); return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: { timeZone: 'Asia/Ho_Chi_Minh', preparationMinutes: 60, bufferMinutes: 30, dispatchSlotsLocalTime: ['09:00'] } });
  });
  await page.goto('/config');
  const hours = page.getByLabel('Chuẩn bị trước ngày giao (giờ)', { exact: true });
  await expect(hours).toHaveValue('24');
  await hours.fill('169');
  const save = page.getByRole('tabpanel', { name: 'Phân bổ đơn', exact: true }).getByRole('button', { name: 'Lưu', exact: true });
  await expect(save).toHaveCount(1);
  await page.getByRole('switch', { name: 'Phục hồi phân bổ bị gián đoạn' }).click();
  await save.click();
  await expect(page.getByText('Nhập số nguyên trong giới hạn cho phép.')).toBeVisible();
  expect(saved).toBeUndefined();
  await hours.fill('12'); await page.getByLabel('Thử lại sau lỗi (phút)', { exact: true }).fill('30');
  await save.click();
  await expect.poll(() => saved).toEqual({ entries: [
    { key: 'allocation.weights', value: { expiry: 0.5, distance: 0.3, coverage: 0.2 } },
    { key: 'allocation.cutoff_times', value: ['09:00', '13:00', '17:00'] },
    { key: 'demo.fast_scan_enabled', value: false },
    { key: 'delivery.preparation', value: { enabled: true, leadHours: 12, retryMinutes: 30 } },
    { key: 'jobs.allocation_recovery', value: { enabled: false } },
  ] });
  expect(errors).toEqual([]);
});
