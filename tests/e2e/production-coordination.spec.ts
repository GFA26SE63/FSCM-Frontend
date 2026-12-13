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
  const plan = basePlan();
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
  await expect(page.getByRole('button', { name: 'Chuẩn bị DO từ lô thực tế' })).toHaveCount(1);
  await expect(page.getByText(/Chờ sản xuất nhập kho và đối soát/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rút SO tổng', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chuẩn bị DO từ lô thực tế' }).click();
  await expect.poll(() => prepared).toBe(true);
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
  await expect(page.getByRole('button', { name: 'Rút SO tổng', exact: true })).toBeVisible();
  plan.status = 'Approved'; plan.waves = basePlan().waves;
  await page.reload();
  await expect(page.getByText(/Kế hoạch nguồn hàng thay đổi:/)).toBeVisible();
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
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Rút SO tổng', exact: true }).click();
  await expect.poll(() => withdrawn).toBe(true);
  await expect(page.getByText('SO đã rút', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rút SO tổng', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
