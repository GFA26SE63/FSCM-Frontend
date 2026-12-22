import { expect, test, type Page } from '@playwright/test';
import type { AllocationAttemptTrace, AllocationLineAudit, CheckedBatch } from '../../src/features/allocation/allocationTraceApi';

test.use({ video: 'off', locale: 'vi-VN' });

const endpoint = '/allocation/purchase-order-batches';
const orderId = '22222222-2222-4222-8222-111111111111';
const requestCode = 'YC-20261221-0012';
const retailerName = 'Cửa hàng Bình An';
const current = {
  runId: '22222222-2222-4222-8222-222222222222', runCode: 'PB-0012-2', attemptNumber: 2,
  startedAt: '2026-12-21T06:00:06Z', cutoffAt: '2026-12-21T06:00:00Z', status: 'Succeeded',
};
const failed = {
  runId: '22222222-2222-4222-8222-333333333333', runCode: 'PB-0012-1', attemptNumber: 1,
  startedAt: '2026-12-21T02:00:01Z', cutoffAt: '2026-12-21T02:00:00Z', status: 'OutOfStock',
};
const path = (runId: string) => '/allocation/runs/' + runId + '/trace';
const milkA = { batchId: 'a', batchCode: 'LO-A', warehouseId: 'w1', warehouseCode: 'WH-BT' };
const milkB = { batchId: 'b', batchCode: 'LO-B', warehouseId: 'w2', warehouseCode: 'WH-DA' };
const yogurt = { batchId: 'c', batchCode: 'LO-C', warehouseId: 'w3', warehouseCode: 'WH-Q7' };

function batch(lot: typeof milkA, quantity: number, distance: number, hours: number): CheckedBatch {
  const arrival = '2026-12-21T17:00:00Z';
  const passed = hours >= 240;
  return { ...lot, availableQuantity: quantity, distanceMeters: distance, estimatedArrivalAt: arrival,
    expiresAt: new Date(Date.parse(arrival) + hours * 3600000).toISOString(),
    stage: 'Delivery', passed, reason: passed ? 'Eligible' : 'BelowMlor',
    requiredShelfLifeHours: 240, remainingShelfLifeHours: hours };
}

const milk: AllocationLineAudit = {
  lineId: 'l1', sku: 'SUA-01', orderedQuantity: 10, shortageQuantity: 0, mlorSource: 'ProductDefault', mlorRatio: 0.5,
  minimumLifeHours: 120, totalShelfLifeHours: 480, requiredShelfLifeHours: 240, deliveryDeadline: '2026-12-22',
  filters: [
    batch({ ...milkA, batchId: 'd', batchCode: 'LO-CAN-HAN' }, 7, 2000, 216),
    batch(milkA, 6, 2000, 288), batch(milkB, 8, 8000, 360),
  ],
  excluded: [{
    ...batch({ batchId: 'e', batchCode: 'LO-XA', warehouseId: 'w4', warehouseCode: 'WH-TD' }, 20, 23000, 384),
    stage: 'Distance', passed: false, reason: 'OutsideServiceRadius', remainingShelfLifeHours: null, requiredShelfLifeHours: null,
  }],
  scores: [
    { ...milkA, iteration: 1, rank: 1, remainingDemand: 10, shelfLifeScore: 0.8, distanceScore: 0.9, coverageScore: 0.6,
      weightedScore: 0.79, selected: true, selectedQuantity: 6 },
    { ...milkB, iteration: 1, rank: 2, remainingDemand: 10, shelfLifeScore: 0.5, distanceScore: 0.6, coverageScore: 0.8,
      weightedScore: 0.59, selected: false, selectedQuantity: 0 },
    { ...milkB, iteration: 2, rank: 1, remainingDemand: 4, shelfLifeScore: 0.5, distanceScore: 0.6, coverageScore: 1,
      weightedScore: 0.63, selected: true, selectedQuantity: 4 },
  ],
};

function snapshot(runId: string): AllocationAttemptTrace {
  const short = runId === failed.runId;
  const attempt = short ? failed : current;
  const second: AllocationLineAudit = {
    ...milk, lineId: 'l2', sku: 'CHUA-02', orderedQuantity: 3, shortageQuantity: short ? 3 : 0,
    excluded: [], totalShelfLifeHours: short ? null : 480, requiredShelfLifeHours: short ? null : 240,
    filters: short ? [] : [batch(yogurt, 4, 5000, 336)],
    scores: short ? [] : [{ ...yogurt, iteration: 1, rank: 1, remainingDemand: 3, shelfLifeScore: 0.6, distanceScore: 0.75,
      coverageScore: 1, weightedScore: 0.725, selected: true, selectedQuantity: 3 }],
  };
  return {
    ...attempt, requestCode, retailerName, orderId, serverReceivedAt: '2026-12-21T01:00:00Z',
    completedAt: short ? '2026-12-21T02:00:02Z' : '2026-12-21T06:00:07Z', approvedAt: null,
    failure: short ? 'Không có tồn kho khả dụng cho CHUA-02' : null, attempts: [current, failed],
    batchOrders: [
      ...short ? [] : [{ runId: 'other', requestCode: 'YC-20261221-0011', startedAt: '2026-12-21T06:00:02Z', status: 'Succeeded' }],
      { runId, requestCode, startedAt: attempt.startedAt, status: attempt.status },
    ],
    audit: {
      weights: { shelfLife: 0.5, distance: 0.3, coverage: 0.2, maximumDistanceMeters: 20000 },
      queuedAt: short ? '2026-12-21T01:00:01Z' : '2026-12-21T05:50:00Z', lockedPricing: false,
      lines: [milk, second],
      allocations: short ? [] : [
        { ...milkA, lineId: 'l1', quantity: 6, unitPrice: 100000, postPromotionUnitPrice: 90000, shelfLifeDiscountPerUnit: 5000,
          grossAmount: 600000, discountAmount: 90000, netAmount: 510000, pricingExplanation: 'Giảm thêm theo hạn sử dụng' },
        { ...milkB, lineId: 'l1', quantity: 4, unitPrice: 100000, postPromotionUnitPrice: 90000, shelfLifeDiscountPerUnit: 0,
          grossAmount: 400000, discountAmount: 40000, netAmount: 360000, pricingExplanation: null },
        { ...yogurt, lineId: 'l2', quantity: 3, unitPrice: 50000, postPromotionUnitPrice: 50000, shelfLifeDiscountPerUnit: 0,
          grossAmount: 150000, discountAmount: 0, netAmount: 150000, pricingExplanation: null },
      ],
    },
  };
}

async function setup(page: Page, mode: 'full' | 'legacy' | 'denied' | 'missing' = 'full') {
  const calls: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'allocation-test', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => route.fulfill({ json: { data: {
    viewer: { id: 'viewer', fullName: 'Nguyễn An', email: 'fixture@example.test', role: 'Operator',
      permissions: ['allocation', 'orders', ...(mode === 'denied' ? [] : ['api:PurchaseOrderBatches.Trace'])] },
    notifications: { items: [], unreadCount: 0, totalCount: 0 },
    entities: { orderReads: { items: [{ id: orderId, orderCode: 'SO-0012', retailerName, retailerCode: 'RT-001',
      createdAt: '2026-12-21T01:00:00Z', allocationRunId: current.runId, allocationState: 'Succeeded', lineCount: 2,
      totalCartons: 13, indicativeAmount: 1020000, status: 'AwaitingAllocationApproval' }],
    page: 1, pageSize: 20, totalCount: 1, totalPages: 1 } },
  } } }));
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const url = new URL(req.url()).pathname;
    if (url.endsWith(endpoint)) return route.fulfill({ json: [
      { cutoffAt: current.cutoffAt, canApprove: true, orders: [
        { runId: current.runId, orderId, requestCode, retailerName, status: 'AwaitingAllocationApproval',
          failure: null, proposedTotal: 1020000 },
      ] },
    ] });
    if (url.includes(endpoint + '/') && url.endsWith('/trace')) {
      const id = url.split('/').at(-2)!;
      calls.push(req.method() + ' ' + id);
      const run = snapshot(id);
      if (mode === 'legacy' && run.audit) {
        run.audit = { weights: run.audit.weights, allocations: null, queuedAt: null, lockedPricing: null,
          lines: [{ ...milk, excluded: null, orderedQuantity: null, mlorSource: null, mlorRatio: null,
            minimumLifeHours: null, requiredShelfLifeHours: null, deliveryDeadline: null, shortageQuantity: null }] };
      }
      if (mode === 'missing') run.audit = null;
      return route.fulfill({ json: run });
    }
    if (url.endsWith(endpoint + '/schedule')) return route.fulfill({ json: ['09:00', '13:00', '17:00'] });
    return route.fulfill({ json: [] });
  });
  return { calls, errors };
}

async function capture(page: Page, name: string) {
  if (process.env.E2E_CAPTURE_ALLOCATION === '1') await page.screenshot({ path: 'test-results/allocation-' + name + '.png', fullPage: true });
}

test('an allocation attempt explains the saved inputs, rejected lots, iterative ranking and final amounts', async ({ page }) => {
  const { calls, errors } = await setup(page);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/allocation');
  const link = page.getByRole('link', { name: 'Xem các bước phân bổ ' + requestCode });
  await expect(link).toHaveAttribute('href', path(current.runId));
  await expect(page.getByRole('link', { name: 'Xem các bước phân bổ SO-0012' })).toHaveAttribute('href', path(current.runId));
  await link.click();
  await expect(page).toHaveURL(path(current.runId));
  await expect(page.getByRole('link', { name: 'Xem đơn ' + requestCode })).toHaveAttribute('href', '/orders/' + orderId);
  const panel = page.getByRole('tabpanel');
  await expect(page.getByRole('tab', { name: 'Đợt xử lý' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel).toContainText('21/12/2026 13:00');
  await expect(panel).toContainText(requestCode + ' · Đang xem');
  await expect(panel.getByRole('link', { name: 'YC-20261221-0011' })).toHaveAttribute('href', path('other'));
  await capture(page, 'batch');
  await page.getByRole('button', { name: 'Bước tiếp theo' }).click();
  await expect(panel).toContainText('Điều kiện giao SUA-01');
  await expect(panel).toContainText('max(480 giờ × 50%, 120 giờ) = 240 giờ');
  await expect(panel).toContainText('22/12/2026');
  await page.getByRole('tab', { name: 'Nhu cầu' }).press('ArrowRight');
  const distant = panel.getByRole('row').filter({ hasText: 'LO-XA' });
  const expired = panel.getByRole('row').filter({ hasText: 'LO-CAN-HAN' });
  await expect(distant).toContainText('Vượt bán kính phục vụ');
  await expect(distant).toContainText('23.000');
  await expect(expired).toContainText('216 giờ < 240 giờ');
  await expect(expired).toContainText('Hạn dùng còn lại dưới ngưỡng');
  await capture(page, 'filters');
  await page.getByLabel('Kết quả kiểm tra').selectOption('fail');
  await expect(panel.getByRole('row')).toHaveCount(3);
  await expect(panel).not.toContainText('LO-A');
  await page.getByLabel('Kết quả kiểm tra').selectOption('pass');
  await expect(expired).toHaveCount(0);
  await expect(distant).toHaveCount(0);
  await page.getByRole('tab', { name: 'Chấm điểm' }).click();
  await expect(panel).toContainText('Chọn 6 thùng từ LO-A · còn thiếu 4 thùng');
  await expect(panel).toContainText('0,5 × 0,8 + 0,3 × 0,9 + 0,2 × 0,6 ≈ 0,79');
  await expect(panel).toContainText('0,2 điểm');
  await expect(panel.getByRole('row', { name: /LO-B/ })).toContainText('0,59');
  await page.getByText('So sánh điểm từng tiêu chí với lô khác').click();
  await expect(page.getByLabel('Lô đối chiếu')).toHaveValue(milkB.batchId);
  await expect(panel.getByRole('row', { name: /Đáp ứng.*0,12/ })).toContainText('-0,04');
  await expect(panel.getByRole('row', { name: /Hạn dùng.*0,4/ })).toContainText('+0,15');
  await capture(page, 'scores');
  await page.getByLabel('Lượt chọn lô').selectOption('2');
  await expect(panel).toContainText('Chọn 4 thùng từ LO-B · còn thiếu 0 thùng');
  await expect(panel.getByRole('row', { name: /LO-B/ })).toContainText('0,63');
  await page.getByLabel('Dòng hàng').selectOption('l2');
  await expect(page.getByLabel('Lượt chọn lô')).toHaveValue('1');
  await expect(panel).toContainText('Chọn 3 thùng từ LO-C');
  await expect(panel).not.toContainText('LO-B');
  await page.getByRole('tab', { name: 'Kết quả' }).click();
  await expect(panel).toContainText('150.000 VND cho CHUA-02');
  await page.getByLabel('Dòng hàng').selectOption('l1');
  await expect(panel).toContainText('1.000.000 VND − 130.000 VND = 870.000 VND cho SUA-01');
  await expect(panel).toContainText('Tổng cả đơn 1.020.000 VND');
  const price = panel.getByRole('row').filter({ hasText: '510.000 VND' });
  await expect(price).toContainText('90.000 VND');
  await expect(price).toContainText('5.000 VND');
  await capture(page, 'prices');
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 870 });
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click();
      expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'viewport ' + width).toBeTruthy();
      if (width === 320 && (await tab.innerText()).includes('Chấm điểm')) await capture(page, 'scores-phone');
    }
  }
  expect(calls).toEqual(['GET ' + current.runId]);
  expect(errors).toEqual([]);
});

test('a failed attempt restores its own evidence and shows no committed prices for the earlier successful line', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(path(current.runId));
  await page.getByRole('tab', { name: 'Kết quả' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('1.020.000 VND');
  await page.getByLabel('Lần phân bổ').selectOption(failed.runId);
  await expect(page).toHaveURL(path(failed.runId));
  await expect(page.getByText('Không có tồn kho khả dụng cho CHUA-02')).toBeVisible();
  await page.getByRole('tab', { name: 'Kết quả' }).click();
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText('CHUA-02 thiếu 3 thùng');
  await expect(panel).toContainText('hủy toàn bộ lựa chọn thử');
  await expect(panel).toContainText('LO-A');
  await expect(panel).not.toContainText('VND');
  await page.getByLabel('Dòng hàng').selectOption('l2');
  await page.getByRole('tab', { name: 'Chấm điểm' }).click();
  await expect(panel).toContainText('Không có lượt chấm điểm');
  expect(calls).toEqual(['GET ' + current.runId, 'GET ' + failed.runId]);
});

test('legacy attempts mark missing fields while preserving delivery checks and ranked lots', async ({ page }) => {
  await setup(page, 'legacy');
  await page.goto(path(current.runId));
  const panel = page.getByRole('tabpanel');
  await page.getByRole('tab', { name: 'Nhu cầu' }).click();
  await expect(panel).toContainText('Ngưỡng đã lưu là 240 giờ');
  await page.getByRole('tab', { name: 'Lọc lô' }).click();
  await expect(panel).toContainText('Không có danh sách lô bị loại');
  await expect(panel).toContainText('216 giờ < 240 giờ');
  await page.getByRole('tab', { name: 'Kết quả' }).click();
  await expect(panel).toContainText('chưa lưu chi tiết phân bổ và giá');
  await expect(panel).toContainText('LO-A');
  await expect(panel).not.toContainText('VND');
});

test('attempt without an audit only shows saved metadata', async ({ page }) => {
  await setup(page, 'missing');
  await page.goto(path(current.runId));
  await expect(page.getByText(/Chưa có dữ liệu từng bước/)).toBeVisible();
  await expect(page.getByLabel('Lần phân bổ')).toHaveValue(current.runId);
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test('trace permission gates both allocation links and direct requests', async ({ page }) => {
  const { calls } = await setup(page, 'denied');
  await page.goto('/allocation');
  await expect(page.getByText(requestCode, { exact: true })).toBeVisible();
  await expect(page.getByText('SO-0012', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Xem các bước phân bổ/ })).toHaveCount(0);
  await page.goto(path(current.runId));
  await expect(page.getByText('Bạn chưa có quyền xem chi tiết lần phân bổ.')).toBeVisible();
  expect(calls).toEqual([]);
});
