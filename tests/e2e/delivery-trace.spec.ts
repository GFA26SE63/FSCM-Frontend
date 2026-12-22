import { expect, test, type Page } from '@playwright/test';

const order = '11111111-1111-4111-8111-111111111111';
const current = { runId: '11111111-1111-4111-8111-222222222222', plannedAt: '2026-12-20T06:00:00Z', version: 3 };
const previous = { runId: '11111111-1111-4111-8111-333333333333', plannedAt: '2026-12-19T03:20:00Z', version: 2 };
const endpoint = `/delivery-planning/${order}/trace`;
const pagePath = `/allocation/delivery/${order}/trace`;
const first = { productId: 'a', sku: 'SUA-01', quantity: 15, shelfLifeHours: 720, minimumLifeRatio: 0.5, minimumLifeHours: 120,
  balance: { ordered: 25, consumed: 5, cancelled: 3, proposedCancellation: 2 } };
const second = { ...first, productId: 'b', sku: 'SUA-02', quantity: 4, balance: null };
const inventory = {
  key: 'Inventory:lot', productId: 'a', warehouseId: 'wh1', warehouseCode: 'WH-BT', kind: 'Inventory', quantity: 12,
  availableQuantity: 7, availableDate: '2026-12-20', usableThroughDate: '2026-12-22', sourceVersion: 0, batchCode: 'LO-DAU',
  distanceMeters: 2400, estimatedArrivalAt: '2026-12-20T10:30:00Z', expiresAt: '2027-01-06T17:00:00Z',
};
function snapshot(prior: boolean) {
  const version = prior ? previous : current;
  const projected = prior ? 8 : 5;
  return {
    ...version, attempts: [current, previous], orderCode: 'SO-001', manualRun: prior, priorityRank: 3, orderCount: 8,
    receivedAt: '2026-12-19T03:05:00Z', cutoffAt: '2026-12-19T06:00:00Z', notBeforeDate: '2026-12-20',
    manualPreserved: false, demand: [first, second], weights: { shelfLife: 0.5, distance: 0.3, coverage: 0.2, maximumDistanceMeters: 20000 },
    sources: [
      inventory,
      { ...inventory, key: 'Inventory:held', batchCode: 'LO-CAM', quantity: 8, availableQuantity: 0 },
      { kind: 'Production', key: 'Production:milk', productId: 'a', warehouseId: 'wh2', warehouseCode: 'WH-DA',
        quantity: projected, availableQuantity: projected, availableDate: '2026-12-25', usableThroughDate: null, sourceVersion: 2 },
    ],
    selections: [{ productId: 'a', quantity: 7, scores: [
      { iteration: 1, rank: 1, batchId: 'lot', batchCode: 'LO-DAU', warehouseId: 'wh1', warehouseCode: 'WH-BT',
        remainingDemand: 7, shelfLifeScore: 0.848611, distanceScore: 0.88, coverageScore: 1,
        weightedScore: 0.888306, selected: true, selectedQuantity: 7 },
    ] }],
    deliveries: [
      { productId: 'a', quantity: 7, sourceKey: 'Inventory:lot', sourceKind: 'Inventory', warehouseId: 'wh1', deliveryDate: '2026-12-20' },
      { productId: 'a', quantity: projected, sourceKey: 'Production:milk', sourceKind: 'Production', warehouseId: 'wh2', deliveryDate: '2026-12-25' },
      ...(!prior ? [{ productId: 'a', quantity: 3, sourceKey: null, sourceKind: 'Unscheduled', deliveryDate: null }] : []),
      { productId: 'b', quantity: 4, sourceKey: null, sourceKind: 'Unscheduled', deliveryDate: null },
    ],
  };
}

async function setup(page: Page, scenario: 'full' | 'legacy' | 'denied' = 'full') {
  const calls: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'delivery-test', remember: false, accessToken: 'fixture-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'fixture-refresh', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: {
      id: 'viewer', fullName: 'Fixture', email: 'fixture@example.test', role: 'Operator',
      permissions: ['allocation', 'orders', 'api:DeliveryPlans.Get', ...(scenario === 'denied' ? [] : ['api:DeliveryPlanning.Trace'])],
    } } } });
    return route.fulfill({ json: { data: { notifications: { items: [], unreadCount: 0, totalCount: 0 },
      entities: { orderReads: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 1 } } } } });
  });
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/delivery-planning/batches')) return route.fulfill({ json: [
      { cutoffAt: '2026-12-19T06:00:00Z', orders: [{ salesOrderId: order, status: 'AwaitingApproval', orderCode: 'SO-001',
        retailerName: 'Nhà bán lẻ 1', orderedQuantity: 19, inventoryQuantity: 7, productionQuantity: 5, unscheduledQuantity: 7 }] },
    ] });
    if (url.pathname.endsWith('/delivery-plan')) return route.fulfill({ json: { version: 1, waves: [
      { sequence: 1, warehouseCode: 'WH-OLD', deliveryDate: '2026-12-20', lines: [
        { productId: 'a', sku: 'SUA-01', quantity: 7, sourceKind: 'Inventory' },
      ] },
    ] } });
    if (url.pathname.endsWith(endpoint)) {
      const id = url.searchParams.get('runId');
      calls.push(`${route.request().method()} ${id ?? 'latest'}`);
      if (scenario === 'legacy') return route.fulfill({ status: 204 });
      return route.fulfill({ json: snapshot(id === previous.runId) });
    }
    return route.fulfill({ json: [] });
  });
  return { calls, errors };
}

test('trace uses a saved SO run and explains held stock, scoring, production and shortage per SKU', async ({ page }, testInfo) => {
  const { calls, errors } = await setup(page);
  await page.goto('/allocation');
  await page.getByRole('link', { name: 'Các bước lập lịch SO-001' }).click();
  await expect(page.getByText('3 / 8 SO', { exact: true })).toBeVisible();
  await expect(page.getByText('25 đặt − 5 qua DO − 3 đã hủy − 2 đề xuất hủy = 15 thùng cần lập lịch')).toBeVisible();
  await expect(page.getByText('Chưa có lịch 3 thùng')).toBeVisible();
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  await tab('Trừ lượng đã giữ').click();
  await expect(page.getByRole('row').filter({ hasText: 'LO-DAU' })).toContainText('Dùng 7 thùng');
  await expect(page.getByRole('row').filter({ hasText: 'LO-CAM' })).toContainText('Đã giữ hết');
  await page.keyboard.press('ArrowRight');
  await expect(tab('Chấm điểm lô')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('360 giờ', { exact: true })).toBeVisible();
  await expect(page.getByText('414,5 giờ').first()).toBeVisible();
  await expect(page.getByText(/SO cần 15 thùng. Kho còn 7 thùng đủ điều kiện/)).toBeVisible();
  await expect(page.getByText('0,888306', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Chọn từ tồn kho · 7 thùng')).toBeVisible();
  for (const width of [1440, 1024, 768, 320]) {
    await page.setViewportSize({ width, height: 850 });
    for (const name of ['Chấm điểm lô', 'Ghép nguồn', 'Kết quả']) {
      await tab(name).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        `${name} overflows at ${width}px`).toBe(true);
      if (process.env.E2E_CAPTURE_DELIVERY === '1' && [1440, 320].includes(width) && name === 'Chấm điểm lô') {
        await page.screenshot({ path: testInfo.outputPath(`delivery-${width}.png`), fullPage: true });
      }
    }
  }
  await expect(page.getByText(/Đã xếp 12 thùng trên 15 thùng/)).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'WH-DA' })).toContainText('25/12/2026');
  await page.getByLabel('SKU cần kiểm tra').selectOption('b');
  await expect(page.getByText(/Đã xếp 0 thùng trên 4 thùng/)).toBeVisible();
  await tab('Chấm điểm lô').click();
  await expect(page.getByText(/Không có lượt chấm điểm/)).toBeVisible();
  await page.getByLabel('Lần lập lịch').selectOption(previous.runId);
  await expect(page).toHaveURL(new RegExp(previous.runId));
  await expect(page.getByText(/Lịch phiên bản 2/)).toBeVisible();
  await page.getByLabel('SKU cần kiểm tra').selectOption('a');
  await tab('Kết quả').click();
  await expect(page.getByText(/Đã xếp 15 thùng trên 15 thùng/)).toBeVisible();
  expect(calls).toEqual(['GET latest', `GET ${previous.runId}`]);
  expect(errors).toEqual([]);
});

test('a legacy SO shows only the current plan with an explicit history gap', async ({ page }) => {
  const { errors } = await setup(page, 'legacy');
  await page.goto(pagePath);
  await expect(page.getByText(/SO này chưa có dữ liệu từng bước/)).toBeVisible();
  await expect(page.getByText('WH-OLD')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('operator without the trace operation has no entry and cannot fetch by URL', async ({ page }) => {
  const { calls } = await setup(page, 'denied');
  await page.goto('/allocation');
  await expect(page.getByRole('link', { name: 'Xem và duyệt SO-001' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Các bước lập lịch SO-001' })).toHaveCount(0);
  await page.goto(pagePath);
  await expect(page.getByText(/Bạn chưa có quyền xem các bước lập lịch giao/)).toBeVisible();
  expect(calls).toHaveLength(0);
});
