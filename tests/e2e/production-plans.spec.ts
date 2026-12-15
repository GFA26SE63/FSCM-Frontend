import { test, expect, type Page } from '@playwright/test';
import type { PlanDetail, PlanRun, PlanLine, PlanOrder } from '../../src/features/production-plans/api';

test.use({ video: 'off', locale: 'vi-VN' });

async function preview(page: Page, name: string) {
  if (process.env.E2E_CAPTURE_PLANS !== '1') return;
  await page.setViewportSize({ width: 1440, height: name === 'week' ? 1140 : name === 'config' ? 1320 : 930 });
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'test-results/production-' + name + '.png' });
}

const fixture = (): PlanDetail => {
  const run: PlanRun = {
    id: 'r1', status: 'Published', period: 'month', revision: 1, createdBy: 'Hệ thống', createdAt: '2026-12-01T01:00:00Z',
    historyStart: '2026-11-01', historyEnd: '2026-11-30', startDate: '2027-01-01', endDate: '2027-01-31',
    skuCount: 1, warehouseCount: 2, plannedCartons: 93, activeMonths: ['2027-01-01'], reviewedAt: null, reviewedBy: null,
    reason: null, rejectionReason: null,
  };
  const line: PlanLine = {
    month: run.startDate, historyMonth: run.historyStart, productId: 'p1', sku: 'SKU001', productName: 'Sữa tươi',
    warehouseId: 'wh1', warehouseCode: 'WH-HCM', warehouseName: 'Kho Hồ Chí Minh', orderCount: 7, orderedCartons: 30.5,
    plannedCartons: 31, suggestedCartons: 31, dailyCartons: Array(31).fill(1), previousCartons: null,
  };
  return { run, lines: [line, {
    ...line, warehouseId: 'wh2', warehouseCode: 'WH-HN', warehouseName: 'Kho Hà Nội', orderCount: 4,
    plannedCartons: 62, suggestedCartons: 62, orderedCartons: 62, dailyCartons: Array(31).fill(2),
  }] };
};

async function setup(page: Page, role: 'Admin' | 'Operator', plan = fixture(), grants = ['api:ProductionPlans.Orders', 'orders']) {
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+07:00'));
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'plans', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => route.fulfill({ json: { data: { viewer: {
    id: 'test', email: 'test@test.local', fullName: 'Nguyễn An', role,
    permissions: ['production-plans', 'api:ProductionPlans.Generate', 'api:ProductionPlans.Adjust', ...grants],
  } } } }));
  const actions: { path: string; body: unknown }[] = [];
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!path.includes('/production-plans')) return route.fulfill({ json: [] });
    if (request.method() === 'GET') return route.fulfill({ json: path.endsWith('/production-plans') ? [plan.run] : plan });
    actions.push({ path, body: request.postDataJSON() });
    if (path.endsWith('/adjust')) {
      plan.run = { ...plan.run, id: 'r2', revision: 2, status: 'Pending', reason: 'Tăng đơn',
        plannedCartons: 124, activeMonths: [], createdBy: 'Nguyễn An' };
      plan.lines[0] = { ...plan.lines[0], previousCartons: 31, plannedCartons: 62, dailyCartons: Array(31).fill(2) };
    }
    if (path.endsWith('/approve')) plan.run = { ...plan.run, status: 'Published', activeMonths: [plan.run.startDate] };
    if (path.endsWith('/reject')) plan.run = { ...plan.run, status: 'Rejected', rejectionReason: request.postDataJSON().reason };
    return route.fulfill({ json: plan });
  });
  return actions;
}

test('operator inspects actual monthly figures and proposes a change without publishing it', async ({ page }) => {
  const actions = await setup(page, 'Operator');
  await page.goto('/production-plans');
  await expect(page.getByRole('link', { name: 'Kế hoạch sản xuất' }).first()).toBeVisible();
  await expect(page.getByLabel('Tháng sản xuất')).toHaveValue('2027-01');
  await expect(page.getByLabel('Tháng tham chiếu')).toHaveValue('2026-11');
  await preview(page, 'history');
  await page.getByRole('link', { name: /Tháng 01\/2027/ }).click();
  const row = page.getByRole('row', { name: /WH-HCM/ });
  await expect(row).toContainText('30,5');
  await expect(row.getByRole('button', { name: /Xem 7 đơn/ })).toBeVisible();
  await page.getByText('Cách tính sản lượng và số đơn').click();
  await expect(page.getByText(/làm tròn lên/)).toBeVisible();
  await expect(page.getByText(/đơn bán hàng gốc .* giờ Việt Nam/)).toBeVisible();
  await expect(page.getByText(/đếm mỗi SO một lần .* đơn giao hàng/)).toBeVisible();
  await expect(page.getByText(/xuất hàng ngay trong ngày sản xuất.*ngày hôm sau/)).toBeVisible();
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  }
  await page.getByLabel('Xem theo').selectOption('week');
  await expect(page.getByRole('row').nth(1)).toContainText('9 thùng');
  await preview(page, 'week');
  await page.getByRole('combobox', { name: 'SKU', exact: true }).fill('sua tuoi');
  await page.getByRole('option', { name: /SKU001/ }).click();
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  const warehouse = page.getByRole('combobox', { name: 'Kho', exact: true });
  await warehouse.fill('ho chi minh');
  await page.getByRole('option', { name: /WH-HCM/ }).click();
  await warehouse.fill('ha noi');
  await page.keyboard.press('Escape');
  await expect(warehouse).toHaveValue('WH-HCM · Kho Hồ Chí Minh');
  for (const [unit, cartons] of [['day', 1], ['week', 3], ['month', 31], ['year', 31], ['sku', 31]] as const) {
    await page.getByLabel('Xem theo').selectOption(unit);
    await expect(page.getByRole('row').nth(1)).toContainText(cartons + ' thùng');
  }
  await page.getByRole('button', { name: 'Điều chỉnh' }).click();
  const cartons = page.getByRole('spinbutton', { name: /WH-HCM/ });
  await cartons.fill('-1');
  await expect(page.getByRole('button', { name: /Xem lại/ })).toBeDisabled();
  await cartons.fill('62');
  await page.getByRole('button', { name: /Xem lại/ }).click();
  const submit = page.getByRole('button', { name: 'Gửi duyệt' });
  await expect(submit).toBeDisabled();
  await page.getByLabel(/Lý do điều chỉnh/).fill('Tăng đơn');
  await submit.click();
  await expect(page).toHaveURL(/\/production-plans\/r2$/);
  await expect(page.getByText('Chờ duyệt', { exact: true })).toBeVisible();
  await preview(page, 'proposal');
  await expect(page.getByRole('button', { name: 'Duyệt kế hoạch' })).toHaveCount(0);
  expect(actions).toEqual([{ path: '/api/v1/production-plans/r1/adjust',
    body: { changes: [{ month: '2027-01-01', productId: 'p1', warehouseId: 'wh1', plannedCartons: 62 }], reason: 'Tăng đơn' } }]);
});

test('admin confirms generation of next year with a completed reference year', async ({ page }) => {
  const actions = await setup(page, 'Admin');
  await page.goto('/production-plans');
  await page.getByLabel('Kỳ sản xuất').selectOption('year');
  await page.getByRole('button', { name: 'Chạy lập kế hoạch' }).click();
  await expect(page.getByRole('dialog')).toContainText('Năm 2027');
  expect(actions).toHaveLength(0);
  await page.getByRole('button', { name: 'Công bố cho nhà máy' }).click();
  await expect.poll(() => actions.length).toBe(1);
  expect(actions[0]).toEqual({ path: '/api/v1/production-plans',
    body: { period: 'year', startDate: '2027-01-01', historyStart: '2025-01-01' } });
});

test('admin sees review actions only on a pending run', async ({ page }) => {
  const plan = fixture();
  plan.run.status = 'Pending';
  plan.run.activeMonths = [];
  const actions = await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: 'Từ chối' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Từ chối' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Duyệt kế hoạch' }).click();
  await page.getByRole('button', { name: 'Công bố cho nhà máy' }).click();
  await expect(page.getByText('Đã công bố', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Duyệt kế hoạch' })).toHaveCount(0);
  expect(actions).toEqual([{ path: '/api/v1/production-plans/r1/approve', body: {} }]);
});

test('annual totals replace January once using the published month only', async ({ page }) => {
  const plan = fixture();
  const january = { ...plan.run, id: 'jan', plannedCartons: 258 };
  const activeMonths = Array.from({ length: 11 }, (_, i) => '2027-' + String(i + 2).padStart(2, '0') + '-01');
  plan.run = { ...plan.run, period: 'year', endDate: '2027-12-31', plannedCartons: 3227, activeMonths };
  plan.lines = [{ ...plan.lines[0], plannedCartons: 100 }, { ...plan.lines[1], plannedCartons: 178 },
    { ...plan.lines[0], month: '2027-02-01', plannedCartons: 2949 }];
  await setup(page, 'Admin', plan);
  await page.route('**/api/v1/production-plans', route => route.fulfill({ json: [plan.run, january,
    { ...january, id: 'pending', status: 'Pending', plannedCartons: 999, revision: 3 },
    { ...january, id: 'old', status: 'Superseded', plannedCartons: 300 },
    { ...january, id: 'other', startDate: '2028-01-01', plannedCartons: 800 }] }));
  await page.goto('/production-plans');
  await expect(page.getByRole('row', { name: /Năm 2027/ })).toContainText('Đang áp dụng 11/12 tháng');
  await page.getByRole('link', { name: /Năm 2027/ }).click();
  await expect(page.getByText('Bản năm', { exact: true }).locator('..')).toContainText('3.227 thùng');
  await expect(page.getByText('Lịch nhà máy', { exact: true }).locator('..')).toContainText('3.207 thùng');
  await expect(page.getByRole('link', { name: 'Tháng 01/2027 dùng 258 thùng thay 278 thùng' })).toHaveAttribute('href', '/production-plans/jan');
});

test('annual breakdown keeps order counts separate by warehouse and locks overridden months', async ({ page }) => {
  const plan = fixture();
  const months = Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0') + '-01');
  plan.run = {
    ...plan.run, period: 'year', historyStart: '2025-01-01', historyEnd: '2025-12-31',
    endDate: '2027-12-31', plannedCartons: 1095, activeMonths: months.slice(1),
  };
  plan.lines = months.flatMap((month, index) => plan.lines.map((line, wh) => {
    const days = new Date(2027, index + 1, 0).getDate();
    const cartons = days * (wh + 1);
    return { ...line, month, historyMonth: month.replace('2027', '2025'), dailyCartons: Array(days).fill(wh + 1),
      orderedCartons: cartons, suggestedCartons: cartons, plannedCartons: cartons };
  }));
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  const pair = page.getByRole('row', { name: /WH-HCM/ });
  await expect(pair.getByRole('button', { name: /Xem 84 đơn/ })).toBeVisible();
  await expect(pair).toContainText('365');
  await preview(page, 'year');
  await page.getByRole('button', { name: /Xem tháng của SKU001 tại WH-HCM/ }).click();
  await expect(page.getByText('01/2025 → 01/2027')).toBeVisible();
  await page.getByRole('button', { name: 'Điều chỉnh' }).click();
  await expect(page.getByRole('spinbutton', { name: /01\/2027/ })).toHaveCount(0);
  await expect(page.getByRole('spinbutton', { name: /02\/2027/ })).toBeVisible();
  await page.getByRole('button', { name: 'Hủy chỉnh sửa' }).click();
  await page.getByLabel('Xem theo').selectOption('week');
  await expect(page.getByRole('row', { name: /01\/02\/2027 – 07\/02\/2027/ })).toContainText('7 thùng');
  await page.getByLabel('Xem theo').selectOption('year');
  await expect(page.getByRole('row').nth(1)).toContainText('365 thùng');
});

test('admin can reject with a reason and rerun the same period and reference dates', async ({ page }) => {
  const plan = fixture();
  plan.run.status = 'Pending';
  plan.run.activeMonths = [];
  const actions = await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: 'Từ chối' }).click();
  await page.getByLabel(/Lý do từ chối/).fill('Cần cập nhật dữ liệu');
  await page.getByRole('dialog').getByRole('button', { name: 'Từ chối' }).click();
  await expect(page.getByText('Bị từ chối', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Điều chỉnh' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chạy lại' }).click();
  await page.getByRole('button', { name: 'Công bố cho nhà máy' }).click();
  await expect.poll(() => actions.length).toBe(2);
  expect(actions).toEqual([
    { path: '/api/v1/production-plans/r1/reject', body: { reason: 'Cần cập nhật dữ liệu' } },
    { path: '/api/v1/production-plans', body: { period: 'month', startDate: '2027-01-01', historyStart: '2026-11-01' } },
  ]);
});

for (const role of ['Admin', 'Operator'] as const) {
  test(role + ' saves only permitted background job settings', async ({ page }) => {
    await setup(page, role);
    const config = [
      { key: 'jobs.date_tracker', value: { enabled: true, timeZone: 'Asia/Ho_Chi_Minh', runAtLocalTime: '08:00' } },
      { key: 'jobs.inventory_outbox', value: { enabled: true, pollIntervalSeconds: 15, batchSize: 4 } },
      { key: 'jobs.order_deadline', value: { enabled: true, pollIntervalMinutes: 2, prepaidPaymentWindowDays: 3 } },
      { key: 'jobs.allocation_recovery', value: { enabled: true } },
      { key: 'jobs.production_planning', value: { enabled: true, period: 'month' } },
    ];
    await page.route('**/graphql', route => route.fulfill({ json: { data: {
      viewer: { id: 'user', fullName: 'Nguyễn An', role, email: 'plan@test.local', permissions: ['config'] },
      businessConfigurations: config, deliverySchedule: { dispatchSlotsLocalTime: [], preparationMinutes: 1, bufferMinutes: 1 },
      currentTransitTable: { bands: [] }, transitTableHistory: [],
    } } }));
    const writes: { key: string; value: unknown }[][] = [];
    await page.route('**/api/v1/configurations/batch', route => {
      writes.push(route.request().postDataJSON().entries);
      return route.fulfill({ status: 204 });
    });
    await page.goto('/config');
    await page.getByRole('tab', { name: 'Lô hàng & sản xuất' }).click();
    const toggle = page.getByRole('switch', { name: /Tự động lập/ });
    if (role === 'Admin') {
      await expect(toggle).toBeChecked();
      const period = page.getByLabel('Kỳ lập kế hoạch tự động');
      await expect(period).toHaveValue('month');
      await period.selectOption('year');
      await expect(page.getByText(/FSCM lập kế hoạch năm tới/)).toBeVisible();
      await preview(page, 'config');
      await toggle.click();
      await expect(period).toBeDisabled();
    } else await expect(toggle).toHaveCount(0);
    await page.getByRole('button', { name: 'Lưu cấu hình tác vụ nền' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].filter(s => s.key === 'jobs.production_planning')).toEqual(role === 'Admin'
      ? [{ key: 'jobs.production_planning', value: { enabled: false, period: 'year' } }] : []);
    expect(writes[0]).toContainEqual(config[0]);
    expect(writes[0]).not.toContainEqual(config[2]);
  });
}

function orderFixture(i: number): PlanOrder {
  return {
    orderId: 'root-' + i, orderCode: 'SO-202611-' + String(i).padStart(4, '0'),
    acceptedAt: '2026-10-31T17:30:00Z', retailerCode: 'RT-' + i,
    retailerName: i === 82 ? 'Cửa hàng Bình An' : 'Cửa hàng ' + i,
    region: i === 82 ? 'Đồng Nai' : 'Bình Tân', cartons: i === 82 ? 43 : 3,
  };
}

test('monthly order count opens matching original SOs with local dates, filtering, pagination and order links', async ({ page }) => {
  const plan = fixture();
  Object.assign(plan.lines[0], { orderCount: 83, orderedCartons: 289 });
  Object.assign(plan.lines[1], { orderCount: 0, orderedCartons: 0 });
  const actions = await setup(page, 'Operator', plan);
  const requests: URL[] = [];
  await page.route('**/production-plans/r1/orders?*', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: { reconstructed: true, orders: Array.from({ length: 83 }, (_, i) => orderFixture(i)) } });
  });
  await page.goto('/production-plans/r1');
  const count = page.getByRole('button', { name: /Xem 83 đơn.*WH-HCM/ });
  await expect(count).toBeVisible();
  await expect(page.getByRole('row', { name: /WH-HN/ }).getByRole('button')).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await count.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /Đơn hàng đối chiếu.*11\/2026/ });
  await expect(dialog).toContainText('83 đơn · 289 thùng');
  await expect(dialog).toContainText('tổng số liệu vẫn khớp');
  await expect(dialog).toContainText('01/11/2026 00:30');
  await expect(dialog).toContainText('Hiển thị 1–10 / 83');
  expect(Object.fromEntries(requests[0].searchParams)).toEqual({ month: '2027-01-01', productId: 'p1', warehouseId: 'wh1' });
  await preview(page, 'orders');
  await dialog.getByRole('button', { name: 'Trang sau' }).click();
  await expect(dialog).toContainText('Hiển thị 11–20 / 83');
  const search = dialog.getByRole('searchbox');
  await search.fill('dong nai');
  await expect(dialog).toContainText('Hiển thị 1–1 / 1');
  await expect(dialog).toContainText('1 đơn · 43 thùng');
  await expect(dialog).toContainText('Cửa hàng Bình An');
  await expect(dialog).toContainText('RT-82');
  await expect(dialog.getByRole('link', { name: 'SO-202611-0082' })).toHaveAttribute('href', '/orders/root-82');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 710 });
    if (width <= 390) expect(await dialog.locator('tbody tr').first().evaluate(el => el.offsetWidth)).toBeGreaterThan(width - 100);
    if (width === 390 && process.env.E2E_CAPTURE_PLANS === '1') await page.screenshot({ path: 'test-results/production-orders-phone.png' });
    expect(await dialog.evaluate(el => [el, ...el.querySelectorAll('.modal-bd, .tbl-wrap')].every(x => x.scrollWidth <= x.clientWidth + 1))).toBeTruthy();
  }
  await search.fill('Không có đơn này');
  await expect(dialog).toContainText('Không tìm thấy đơn phù hợp');
  await search.fill('binh an');
  await expect(dialog).toContainText('43 thùng');
  // Chromium clears an active search on the first Escape.
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(count).toBeFocused();
  expect(requests).toHaveLength(1);
  expect(actions).toHaveLength(0);
});

test('history request failure can be retried, reconstructed differences are identified and order links respect access', async ({ page }) => {
  await setup(page, 'Operator', fixture(), ['api:ProductionPlans.Orders']);
  let attempt = 0;
  await page.route('**/production-plans/r1/orders?*', route => {
    if (++attempt === 1) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    return route.fulfill({ json: { reconstructed: true, orders: [orderFixture(0)] } });
  });
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: /Xem 7 đơn/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Không tải được đơn hàng');
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(dialog).toContainText('7 đơn · 30,5 thùng');
  await expect(dialog).toContainText('Danh sách hiện có 1 đơn · 3 thùng');
  await expect(dialog).toContainText('SO-202611-0000');
  await expect(dialog.getByRole('link')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toHaveCount(0);
});

test('without a source order grant the count remains text', async ({ page }) => {
  await setup(page, 'Operator', fixture(), ['orders']);
  await page.goto('/production-plans/r1');
  const row = page.getByRole('row', { name: /WH-HCM/ });
  await expect(row.getByRole('cell', { name: '7', exact: true })).toBeVisible();
  await expect(row.getByRole('button')).toHaveCount(0);
});

test('annual pair omits month, filters the changed subset, and sends the production month when selected', async ({ page }) => {
  const plan = fixture();
  Object.assign(plan.run, { period: 'year', historyStart: '2025-01-01', historyEnd: '2025-12-31', endDate: '2027-12-31' });
  plan.lines = Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, '0');
    return { ...plan.lines[0], month: '2027-' + m + '-01', historyMonth: '2025-' + m + '-01',
      previousCartons: i === 4 || i === 7 ? 0 : null, orderCount: 1, orderedCartons: 3 };
  });
  const orders = plan.lines.map((l, i) => ({ ...orderFixture(i), acceptedAt: l.historyMonth + 'T08:00:00+07:00' }));
  await setup(page, 'Admin', plan);
  const params: URLSearchParams[] = [];
  await page.route('**/production-plans/r1/orders?*', route => {
    const q = new URL(route.request().url()).searchParams;
    params.push(q);
    return route.fulfill({ json: { reconstructed: false, orders: q.has('month') ? [orders[4]] : orders } });
  });
  await page.goto('/production-plans/r1');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: /Xem 12 đơn/ }).click();
  await expect(dialog).toContainText('Hiển thị 1–10 / 12');
  expect(params[0].has('month')).toBe(false);
  await page.keyboard.press('Escape');
  await page.getByLabel(/Chỉ xem dòng đã điều chỉnh/).check();
  await page.getByRole('button', { name: /Xem 2 đơn/ }).click();
  await expect(dialog).toContainText('Hiển thị 1–2 / 2');
  await expect(dialog).toContainText('01/05/2025');
  await expect(dialog).toContainText('01/08/2025');
  await expect(dialog).not.toContainText('Danh sách hiện có');
  await page.keyboard.press('Escape');
  await page.getByLabel('Tháng sản xuất').selectOption('2027-05-01');
  await page.getByRole('button', { name: /Xem 1 đơn/ }).click();
  await expect(dialog).toContainText('Hiển thị 1–1 / 1');
  expect(params.at(-1)?.get('month')).toBe('2027-05-01');
});
