import { expect, test, type Page } from '@playwright/test';

const id = '11111111-1111-4111-8111-111111111111';
const basePlan = () => ({ salesOrderId: id, isDemandOrder: true, parentSalesOrderId: null, planId: 'plan',
  status: 'Confirmed', version: 3, note: null, orderedQuantity: 20, receivedQuantity: 0, remainingQuantity: 20,
  cutoffAt: '2026-12-12T06:00:00Z', impactReason: 'Sản lượng giảm, lịch giao thay đổi', requiresReconfirmation: true, canWithdraw: false,
  waves: [
    { id: 'stock', sequence: 1, warehouseId: 'wh', warehouseCode: 'WH1', deliveryDate: '2026-12-20', status: 'Confirmed',
      executionOrderId: null, documentCode: null, executionStatus: null, officialAmount: null, paymentStatus: null, version: 2, canPrepare: true,
      lines: [{ productId: 'p', sku: 'SKU-STOCK', quantity: 10, sourceKey: 'inventory:1', sourceKind: 'Inventory' }] },
    { id: 'future', sequence: 2, warehouseId: 'wh', warehouseCode: 'WH1', deliveryDate: '2026-12-21', status: 'Confirmed',
      executionOrderId: null, documentCode: null, executionStatus: null, officialAmount: null, paymentStatus: null, version: 2, canPrepare: false,
      lines: [{ productId: 'p', sku: 'SKU-FUTURE', quantity: 10, sourceKey: 'production:1', sourceKind: 'Production' }] },
  ],
});
async function session(page: Page, role = 'Admin') {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'coordination-test', remember: false, accessToken: 'fixture-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'fixture-refresh', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: {
      id: 'viewer', email: 'fixture@example.test', fullName: 'Fixture', role, permissions: ['orders', 'allocation', 'api:Orders.Cancel'],
    } } } });
    if (query.includes('query AllocationOrderReads')) return route.fulfill({ json: { data: { entities: { orderReads: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 1 } } } } });
    if (query.includes('query OrderRead(')) return route.fulfill({ json: { data: { entities: { orderRead: {
      id, orderCode: 'SO-COORDINATION', isDemandOrder: true, status: 'Allocating', retailerName: 'Fixture retailer', createdByUserId: 'viewer',
      lines: [{ id: 'line', productId: 'p', sku: 'SKU', productName: 'Product', quantity: 20, allocationFragments: [], allocations: [] }],
      shipments: [], history: [], version: 9, finalPricePendingAllocation: true,
    } } } } });
    return route.fulfill({ json: { data: { notifications: { items: [], unreadCount: 0, totalCount: 0 }, entities: { users: { nodes: [] } } } } });
  });
  return errors;
}

test('staff queue groups cutoffs and runs due planning while preserving legacy batches', async ({ page }, testInfo) => {
  const errors = await session(page);
  let runs = 0;
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/delivery-planning/run')) { runs++; return route.fulfill({ json: { processed: 1 } }); }
    if (path.endsWith('/delivery-planning/batches')) return route.fulfill({ json: [{ cutoffAt: '2026-12-12T06:00:00Z', orders: [{
      salesOrderId: id, orderCode: 'SO-COORDINATION', retailerName: 'Fixture retailer', status: runs ? 'AwaitingApproval' : 'Queued', version: 3,
      orderedQuantity: 20, inventoryQuantity: 10, productionQuantity: 5, unscheduledQuantity: 5,
      impactReason: 'Sản lượng giảm, lịch giao thay đổi',
    }] }] });
    if (path.endsWith('/schedule')) return route.fulfill({ json: ['09:00', '13:00', '17:00'] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/allocation');
  await expect(page.getByRole('heading', { name: 'Hàng đợi lập lịch giao SO' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Giờ chốt.*13:00.*12\/12\/26/ })).toBeVisible();
  await expect(page.getByText('Chờ giờ chốt', { exact: true })).toBeVisible();
  await expect(page.getByText(/Sản lượng giảm, lịch giao thay đổi/)).toBeVisible();
  await page.getByRole('button', { name: 'Chạy lập lịch đến hạn' }).click();
  await expect(page.getByText('Đã xử lý 1 SO đến hạn hoặc có thay đổi.')).toBeVisible();
  await expect(page.getByText('Chờ duyệt lịch', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Xem và duyệt SO-COORDINATION' })).toHaveAttribute('href', `/orders/${id}`);
  await expect(page.getByRole('link', { name: 'Các bước lập lịch SO-COORDINATION' })).toHaveAttribute('href', `/allocation/delivery/${id}/trace`);
  await expect(page.getByText('Các đợt phân bổ yêu cầu đặt hàng', { exact: true })).toBeVisible();
  for (const width of [1440, 1024, 768, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole('button', { name: 'Tải lại hàng đợi' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `page overflow at ${width}px`).toBe(true);
    if (width === 1440 || width === 320) await page.screenshot({ path: testInfo.outputPath(`delivery-queue-${width}.png`) });
  }
  await page.getByRole('button', { name: 'Danh mục', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Danh mục chức năng' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tải lại hàng đợi' }).click();
  expect(errors).toEqual([]);
});

test('stock alone can prepare while production waits and server withdrawal denial is honored', async ({ page }) => {
  const errors = await session(page);
  const plan = { ...basePlan(), plannedAt: '2026-12-12T06:02:00Z' };
  let prepared = false;
  await page.route('**/api/v1/**', route => {
    if (route.request().url().includes('/delivery-plan')) {
      if (route.request().url().endsWith('/prepare')) {
        expect(route.request().url()).toContain('/waves/stock/prepare');
        expect(route.request().postDataJSON().expectedVersion).toBe(2);
        prepared = true;
      }
      return route.fulfill({ json: plan });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('link', { name: 'Các bước lập lịch' })).toHaveAttribute('href', `/allocation/delivery/${id}/trace`);
  await expect(page.getByRole('button', { name: 'Hủy yêu cầu', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chi tiết đợt 2' }).click();
  await expect(page.getByText(/Chờ sản xuất nhập kho và đối soát/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chuẩn bị DO từ lô thực tế' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Chi tiết đợt 1' }).click();
  await page.getByRole('button', { name: 'Chuẩn bị DO từ lô thực tế' }).click();
  await expect.poll(() => prepared).toBe(true);
  expect(errors).toEqual([]);
});

test('release requires a reason and dismissing the modal preserves the hold', async ({ page }) => {
  const errors = await session(page);
  const plan = { ...basePlan(), holdStatus: 'Active' };
  const releases: unknown[] = [];
  await page.route('**/api/v1/**', route => {
    if (route.request().url().endsWith('/holds/release')) {
      releases.push(route.request().postDataJSON());
      plan.holdStatus = 'Released';
    }
    return route.fulfill({ json: route.request().url().includes('/delivery-plan') ? plan : [] });
  });
  await page.goto(`/orders/${id}`);
  const release = page.getByRole('button', { name: 'Nhả giữ hàng', exact: true });
  await release.click();
  const dialog = page.getByRole('dialog', { name: /SO-COORDINATION/ });
  await expect(dialog.getByRole('button', { name: 'Nhả giữ hàng' })).toBeDisabled();
  await dialog.getByLabel('Lý do nhả giữ hàng').fill('Thay đổi');
  await page.keyboard.press('Escape');
  expect(releases).toHaveLength(0);
  await release.click();
  await expect(dialog.getByLabel('Lý do nhả giữ hàng')).toHaveValue('');
  await dialog.getByLabel('Lý do nhả giữ hàng').fill('  Đổi lịch nhận  ');
  await dialog.getByRole('button', { name: 'Nhả giữ hàng' }).click();
  await expect.poll(() => releases).toEqual([{ expectedVersion: 3, reason: 'Đổi lịch nhận' }]);
  expect(errors).toEqual([]);
});

test('replanning a failed DO confirms withdrawal once and retries only the proposal', async ({ page }) => {
  const errors = await session(page);
  const plan = basePlan();
  Object.assign(plan.waves[0], { executionOrderId: 'do1', documentCode: 'DO-001', executionStatus: 'AllocationFailed' });
  let withdrawals = 0, proposals = 0;
  await page.route('**/graphql', route => {
    if (route.request().postDataJSON().variables?.id !== 'do1') return route.fallback();
    return route.fulfill({ json: { data: { entities: { orderRead: {
      id: 'do1', orderCode: 'DO-001', version: 10, status: 'AllocationFailed',
    } } } } });
  });
  await page.route('**/api/v1/**', route => {
    const url = route.request().url();
    if (url.endsWith('/orders/do1/cancel')) {
      expect(route.request().postDataJSON().expectedVersion).toBe(10);
      withdrawals++;
      plan.version++;
      plan.waves = [];
      return route.fulfill({ json: {} });
    }
    if (url.endsWith('/delivery-plan/propose')) {
      expect(route.request().postDataJSON().expectedVersion).toBe(4);
      if (++proposals === 1) return route.fulfill({ status: 409, json: { title: 'Xung đột lịch giao' } });
    }
    return route.fulfill({ json: url.includes('/delivery-plan') ? plan : [] });
  });
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: 'Chi tiết đợt 1' }).click();
  const withdraw = page.getByRole('button', { name: 'Hủy DO để lập lại lịch' });
  await withdraw.click();
  await expect(page.getByRole('dialog', { name: 'Hủy DO DO-001?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(withdraw).toBeFocused();
  expect(withdrawals).toBe(0);
  await withdraw.click();
  await page.getByRole('button', { name: 'Hủy DO và lập lại lịch' }).click();
  const failure = page.getByText(/Đã hủy DO DO-001/);
  await expect(failure).toBeVisible();
  await page.getByRole('button', { name: 'Đề xuất lại', exact: true }).click();
  await expect.poll(() => proposals).toBe(2);
  await expect(failure).toHaveCount(0);
  expect(withdrawals).toBe(1);
  expect(errors).toEqual([]);
});

test('retailer sees queued cutoff then reconfirms an impacted approved schedule', async ({ page }) => {
  const errors = await session(page, 'Retailer');
  const plan = basePlan();
  plan.status = 'Queued'; plan.waves = []; plan.canWithdraw = true;
  let confirmed = false;
  await page.route('**/api/v1/**', route => {
    if (route.request().url().includes('/delivery-plan')) {
      if (route.request().url().endsWith('/confirm')) {
        expect(route.request().postDataJSON().expectedVersion).toBe(3);
        confirmed = true; plan.status = 'Confirmed';
      }
      return route.fulfill({ json: plan });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`/orders/${id}`);
  await expect(page.getByText(/Chưa phân bổ tồn kho hoặc cam kết lịch giao/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đề xuất lại', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hủy yêu cầu', exact: true })).toBeVisible();
  plan.status = 'Approved'; plan.waves = basePlan().waves;
  Object.assign(plan, { plannedAt: '2026-12-12T06:02:00Z' });
  await page.reload();
  await expect(page.getByText(/Kế hoạch nguồn hàng thay đổi:/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Các bước lập lịch' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Xác nhận lại lịch giao', exact: true }).click();
  await expect.poll(() => confirmed).toBe(true);
  await expect(page.getByText('Retailer đã xác nhận lịch', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chuẩn bị DO từ lô thực tế' })).toHaveCount(0);
  expect(errors).toEqual([]);
});


test('parent withdrawal uses a freshly fetched order version and refreshes terminal state', async ({ page }) => {
  const errors = await session(page, 'Retailer');
  const plan = basePlan();
  plan.status = 'Queued'; plan.waves = []; plan.canWithdraw = true;
  let withdrawn = false;
  await page.route('**/api/v1/**', route => {
    if (route.request().url().endsWith('/cancel')) {
      expect(route.request().postDataJSON().expectedVersion).toBe(9);
      withdrawn = true; plan.status = 'Withdrawn'; plan.canWithdraw = false;
      return route.fulfill({ json: { id, version: 10, status: 'Withdrawn' } });
    }
    if (route.request().url().includes('/delivery-plan')) return route.fulfill({ json: plan });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Hủy yêu cầu SO-COORDINATION?' });
  await confirm.getByRole('button', { name: 'Hủy', exact: true }).click();
  expect(withdrawn).toBe(false);
  await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
  await confirm.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
  await expect.poll(() => withdrawn).toBe(true);
  await expect(page.getByText('SO đã rút', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hủy yêu cầu', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
