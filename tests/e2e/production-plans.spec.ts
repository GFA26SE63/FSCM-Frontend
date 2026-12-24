import { test, expect, type Locator, type Page } from '@playwright/test';
import type { PlanDetail, PlanRun, PlanLine, PlanOrder, SkuAnalysis } from '../../src/features/production-plans/api';

test.use({ video: 'off', locale: 'vi-VN' });

async function preview(page: Page, name: string) {
  if (process.env.E2E_CAPTURE_PLANS !== '1') return;
  await page.setViewportSize({ width: 1440, height: name === 'week' ? 1140 : name === 'config' ? 1320 : 930 });
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'test-results/production-' + name + '.png' });
}

function tableByHeader(page: Page, header: string) {
  return page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: header, exact: true }) });
}

async function cellsByHeader(page: Page, anchor = 'Đã công bố (thùng)') {
  const headers = tableByHeader(page, anchor).getByRole('columnheader');
  await expect(headers.first()).toBeVisible();
  const names = await headers.allTextContents();
  return (row: Locator, header: string) => {
    expect(names).toContain(header);
    return row.getByRole('cell').nth(names.indexOf(header));
  };
}

const fixture = (): PlanDetail => {
  const run: PlanRun = {
    id: 'r1', status: 'Published', period: 'month', revision: 1, createdBy: 'Hệ thống', createdAt: '2026-12-01T01:00:00Z',
    historyStart: '2026-11-01', historyEnd: '2026-11-30', startDate: '2027-01-01', endDate: '2027-01-31',
    skuCount: 1, warehouseCount: 2, plannedCartons: 93, activeMonths: ['2027-01-01'], reviewedAt: null, reviewedBy: null,
    publishedAt: '2026-12-01T01:00:00Z', reason: null, rejectionReason: null,
  };
  const line: PlanLine = {
    month: run.startDate, historyMonth: run.historyStart, productId: 'p1', sku: 'SKU001', productName: 'Sữa tươi',
    warehouseId: 'wh1', warehouseCode: 'WH-HCM', warehouseName: 'Kho Hồ Chí Minh', orderCount: 7, orderedCartons: 30.5,
    plannedCartons: 31, suggestedCartons: 31, dailyCartons: Array(31).fill(1), previousCartons: null,
    publishedCartons: null, modifiedAt: null, modifiedBy: null, recalculated: false,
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
        plannedCartons: 124, activeMonths: [], createdBy: 'Nguyễn An', createdAt: '2026-12-14T05:00:00Z', publishedAt: null };
      plan.lines[0] = { ...plan.lines[0], previousCartons: 31, publishedCartons: 31, plannedCartons: 62,
        modifiedBy: plan.run.createdBy, modifiedAt: plan.run.createdAt, dailyCartons: Array(31).fill(2) };
      plan.lines[1].publishedCartons = 62;
    }
    if (path.endsWith('/approve')) plan.run = { ...plan.run, status: 'Published', activeMonths: [plan.run.startDate],
      reviewedBy: 'Nguyễn An', reviewedAt: '2026-12-14T05:00:00Z', publishedAt: '2026-12-14T05:00:00Z' };
    if (path.endsWith('/reject')) plan.run = { ...plan.run, status: 'Rejected', rejectionReason: request.postDataJSON().reason,
      reviewedBy: 'Nguyễn An', reviewedAt: '2026-12-14T05:00:00Z', publishedAt: null };
    return route.fulfill({ json: plan });
  });
  return actions;
}

test('history separates plan revisions, edits, publications and approval decisions', async ({ page }) => {
  const { run } = fixture();
  const original = { ...run, algorithmVersion: 2, forecastAsOf: '2026-11-30' };
  const pending = { ...original, activeMonths: [], reason: 'Bổ sung đơn hàng', createdBy: 'Trần Bình', publishedAt: null };
  const history: PlanRun[] = [
    { ...pending, id: 'r4', revision: 4, status: 'Pending', createdAt: '2026-12-13T03:15:00Z', plannedCartons: 124 },
    { ...pending, id: 'r3', revision: 3, status: 'Rejected', createdAt: '2026-12-11T01:00:00Z',
      reviewedAt: '2026-12-11T02:00:00Z', reviewedBy: 'Phạm Lan', rejectionReason: 'Kiểm tra lại năng lực kho' },
    { ...original, id: 'r2', revision: 2, createdAt: '2026-12-09T01:00:00Z', createdBy: 'Trần Bình',
      reviewedAt: '2026-12-09T17:30:00Z', publishedAt: '2026-12-09T17:30:00Z', reviewedBy: 'Lê Quân' },
    { ...original, status: 'Superseded', activeMonths: [] },
  ];
  await setup(page, 'Admin');
  await page.route('**/api/v1/production-plans', route => route.fulfill({ json: history }));
  await page.goto('/production-plans');
  const cell = await cellsByHeader(page, 'Phiên bản');
  const revision = (n: number) => page.getByRole('row').filter({ has: page.getByText('Bản ' + n, { exact: true }) });
  await expect(cell(revision(4), 'Phiên bản')).toContainText('Bản 4');
  await expect(cell(revision(4), 'Ngày chỉnh sửa')).toContainText(/13\/12\/2026\s*10:15/);
  for (const n of [3, 4]) {
    await expect(cell(revision(n), 'Ngày công bố')).toHaveText('—');
    await expect(cell(revision(n), 'Người duyệt')).toHaveText('—');
  }
  await expect(cell(revision(3), 'Trạng thái')).toContainText('Phạm Lan từ chối');
  await expect(cell(revision(2), 'Ngày công bố')).toContainText(/10\/12\/2026\s*00:30/);
  await expect(cell(revision(2), 'Người duyệt')).toContainText('Lê Quân');
  await expect(cell(revision(1), 'Ngày chỉnh sửa')).toHaveText('—');
  await expect(cell(revision(1), 'Ngày công bố')).toContainText(/01\/12\/2026\s*08:00/);
  await expect(cell(revision(1), 'Ngày công bố')).toContainText('Tự động');
  await expect(cell(revision(1), 'Người duyệt')).toHaveText('—');
  for (const width of [320, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
    expect(await page.locator('.plan-history .tbl-wrap').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  }
  await preview(page, 'review-history');
});

test('reviewers compare each warehouse against published quantities and identify the last editor', async ({ page }) => {
  const plan = fixture();
  plan.run = { ...plan.run, revision: 3, status: 'Pending', activeMonths: [], publishedAt: null, algorithmVersion: 2,
    skuCount: 2, plannedCartons: 124, reason: 'Giảm sản lượng tại Hà Nội', createdAt: '2026-12-13T03:15:00Z', createdBy: 'Phạm Lan' };
  const [south, north] = plan.lines;
  plan.lines = [
    { ...south, publishedCartons: 0, previousCartons: 0, modifiedBy: 'Trần Bình', modifiedAt: '2026-12-11T17:30:00Z' },
    { ...north, publishedCartons: 72, previousCartons: 72, modifiedBy: plan.run.createdBy, modifiedAt: plan.run.createdAt },
    { ...south, productId: 'p2', sku: 'SKU002', productName: 'Sữa chua uống', publishedCartons: 31 },
  ];
  await setup(page, 'Admin', plan, ['api:ProductionPlans.Analysis', 'api:ProductionPlans.Orders']);
  await page.goto('/production-plans/r1');
  const cell = await cellsByHeader(page);
  const hcm = page.getByRole('row', { name: /SKU001.*WH-HCM/ });
  const hn = page.getByRole('row', { name: /WH-HN/ });
  const untouched = tableByHeader(page, 'Đã công bố (thùng)').getByRole('row', { name: /SKU002/ });
  await expect(cell(hcm, 'Đã công bố (thùng)')).toHaveText('0');
  await expect(cell(hcm, 'Kế hoạch (thùng)')).toContainText('+31');
  await expect(cell(hcm, 'Người chỉnh sửa')).toContainText('Trần Bình');
  await expect(cell(hcm, 'Ngày chỉnh sửa')).toContainText(/12\/12\/2026\s*00:30/);
  await expect(cell(hn, 'Đã công bố (thùng)')).toHaveText('72');
  await expect(cell(hn, 'Kế hoạch (thùng)')).toContainText(/[−-]10/);
  await expect(cell(hn, 'Người chỉnh sửa')).toContainText('Phạm Lan');
  await expect(cell(hn, 'Ngày chỉnh sửa')).toContainText(/13\/12\/2026\s*10:15/);
  await expect(cell(untouched, 'Ngày chỉnh sửa')).toHaveText('—');
  await expect(cell(untouched, 'Người chỉnh sửa')).toHaveText('—');
  await preview(page, 'review-detail');
  for (const width of [320, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    if (width === 320 && process.env.E2E_CAPTURE_PLANS === '1') {
      await hcm.evaluate(el => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: 'test-results/production-review-mobile.png' });
    }
    expect(await page.locator('.plan-lines .tbl-wrap').evaluate(el => el.scrollWidth <= el.clientWidth), 'viewport ' + width).toBeTruthy();
  }
  await page.getByLabel('Chỉ xem dòng đã điều chỉnh (2)').check();
  await expect(untouched).toHaveCount(0);
  await expect(hcm).toBeVisible();
  await expect(hn).toBeVisible();
  await page.getByRole('combobox', { name: 'Kho', exact: true }).fill('WH-HN');
  await page.getByRole('option', { name: /WH-HN/ }).click();
  await expect(hcm).toHaveCount(0);
  await page.getByRole('button', { name: 'Duyệt kế hoạch' }).click();
  const confirmation = page.getByRole('dialog');
  await expect(confirmation).toContainText('2 dòng thay đổi trong toàn bộ kế hoạch');
  await expect(confirmation).toContainText('0 thùng → 31 thùng');
  await expect(confirmation).toContainText('72 thùng → 62 thùng');
  await expect(confirmation).not.toContainText('SKU002');
  await preview(page, 'review-approval');
  await page.getByRole('button', { name: 'Công bố cho nhà máy' }).click();
  await expect(page.getByText('Đã công bố', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await expect(cell(hcm, 'Đã công bố (thùng)')).toHaveText('0');
  await expect(cell(hcm, 'Người chỉnh sửa')).toContainText('Trần Bình');
});

test('editing a pending first plan does not invent a published quantity', async ({ page }) => {
  const plan = fixture();
  plan.run = { ...plan.run, revision: 2, status: 'Pending', activeMonths: [], publishedAt: null,
    plannedCartons: 102, reason: 'Bổ sung đơn mới', createdBy: 'Trần Bình' };
  plan.lines[0] = { ...plan.lines[0], previousCartons: 31, plannedCartons: 40, modifiedBy: plan.run.createdBy,
    modifiedAt: plan.run.createdAt, dailyCartons: [10, ...Array(30).fill(1)] };
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  const cell = await cellsByHeader(page);
  const row = page.getByRole('row', { name: /WH-HCM/ });
  await expect(cell(row, 'Đã công bố (thùng)')).toHaveText('—');
  await expect(row).toContainText('Trước 31');
  await expect(row).toContainText('+9');
});

test('operator inspects actual monthly figures and proposes a change without publishing it', async ({ page }) => {
  const actions = await setup(page, 'Operator');
  await page.goto('/production-plans');
  await expect(page.getByRole('link', { name: 'Kế hoạch sản xuất' }).first()).toBeVisible();
  await expect(page.getByLabel('Tháng sản xuất')).toHaveValue('2027-01');
  await expect(page.getByLabel('Tháng tham chiếu')).toHaveValue('2026-11');
  await expect(page.getByText(/Đổi kỳ tham chiếu không làm thay đổi dự báo/)).toHaveCount(0);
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
  const productionRows = tableByHeader(page, 'So với mức cao nhất').getByRole('row');
  await expect(productionRows.nth(1)).toContainText('9 thùng');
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
    await expect(productionRows.nth(1)).toContainText(cartons + ' thùng');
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

function rangeFixture(): PlanDetail {
  const plan = fixture();
  plan.run = { ...plan.run, period: 'range', startDate: '2026-12-30', endDate: '2027-01-02',
    historyStart: '2026-10-01', activeMonths: ['2026-12-01', '2027-01-01'], plannedCartons: 4, warehouseCount: 1 };
  const line = { ...plan.lines[0], plannedCartons: 2, suggestedCartons: 2 };
  plan.lines = [
    { ...line, month: '2026-12-01', historyMonth: plan.run.historyStart, dailyCartons: [...Array(29).fill(0), 1, 1] },
    { ...line, dailyCartons: [0, 2, ...Array(29).fill(0)] },
  ];
  return plan;
}

test('custom dates validate inclusive limits and keep the same bounds on rerun', async ({ page }) => {
  const actions = await setup(page, 'Admin', rangeFixture());
  await page.goto('/production-plans');
  await page.getByLabel('Kỳ sản xuất').selectOption('range');
  const start = page.getByLabel('Từ ngày');
  const end = page.getByLabel('Đến ngày');
  const history = page.getByLabel('Tháng tham chiếu đầu');
  const submit = page.getByRole('button', { name: 'Chạy lập kế hoạch' });
  await expect(start).toHaveAttribute('min', '2026-12-15');
  await end.fill('2026-12-15');
  await submit.click();
  await expect(page.getByRole('dialog')).toContainText('15/12/2026 – 15/12/2026');
  await page.keyboard.press('Escape');
  await start.fill('2026-12-30');
  await submit.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(end).toHaveAttribute('max', '2027-12-30');
  await end.fill('2027-12-31');
  await submit.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await end.fill('2027-12-30');
  await expect(history).toHaveValue('2025-11');
  await end.fill('2027-01-02');
  await expect(history).toHaveValue('2026-10');
  await expect(history).toHaveAttribute('max', '2026-10');
  await expect(page.getByRole('link', { name: '30/12/2026 – 02/01/2027 · Bản 1' })).toBeVisible();
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  }
  await preview(page, 'range');
  await submit.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('30/12/2026 – 02/01/2027');
  await expect(dialog).toContainText('Tháng 10/2026 – 11/2026');
  await dialog.getByRole('button', { name: 'Công bố cho nhà máy' }).click();
  await expect(page.getByRole('heading', { name: '30/12/2026 – 02/01/2027 · Bản 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Chạy lại' }).click();
  await dialog.getByRole('button', { name: 'Công bố cho nhà máy' }).click();
  await expect.poll(() => actions.length).toBe(2);
  for (const request of actions) expect(request).toEqual({ path: '/api/v1/production-plans',
    body: { period: 'range', startDate: '2026-12-30', endDate: '2027-01-02', historyStart: '2026-10-01' } });
});

test('custom dates trim padding, retain zero days, and allow edits this month before the range starts', async ({ page }) => {
  await setup(page, 'Operator', rangeFixture());
  await page.goto('/production-plans/r1');
  const calendar = page.getByRole('navigation', { name: 'Lịch theo tháng' });
  await expect(calendar.getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '29/12/2026 · Ngoài kỳ sản xuất' })).toBeDisabled();
  await calendar.getByRole('button', { name: 'Tháng 01/2027 2 thùng' }).click();
  await expect(page.getByRole('button', { name: '02/01/2027 · 1 SKU · 2 thùng' })).toHaveAttribute('aria-pressed', 'true');
  const view = page.getByLabel('Xem theo');
  await view.selectOption('day');
  const rows = page.getByRole('row');
  const totalRows = tableByHeader(page, 'So với mức cao nhất').getByRole('row');
  await expect(totalRows).toHaveCount(5);
  await expect(totalRows.nth(1)).toContainText('30/12/2026');
  await expect(totalRows.nth(3)).toContainText('0 thùng');
  await expect(totalRows.nth(4)).toContainText('02/01/2027');
  await view.selectOption('week');
  await expect(totalRows.nth(1)).toContainText('30/12/2026 – 02/01/2027');
  await expect(totalRows.nth(1)).toContainText('4 thùng');
  await page.getByLabel('Tháng sản xuất').selectOption('2026-12-01');
  await page.getByRole('button', { name: 'Điều chỉnh' }).click();
  const cartons = page.getByRole('spinbutton', { name: /WH-HCM/ });
  await expect(cartons).toHaveAttribute('max', '19998');
  await cartons.fill('19999');
  await expect(page.getByRole('button', { name: /Xem lại/ })).toBeDisabled();
  await page.goto('/production-plans/r1/trace');
  await page.getByRole('tab', { name: 'Chia theo ngày' }).click();
  await page.getByLabel('Tháng sản xuất').selectOption('2027-01-01');
  await page.getByLabel('Hiện cả ngày không sản xuất').check();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('01/01/2027');
  await expect(rows.nth(2)).toContainText('03/01/2027');
});

test('overlapping published ranges retain historical quantities and prevent accidental edits', async ({ page }) => {
  const plan = rangeFixture();
  plan.run.overriddenDates = ['2027-01-02'];
  plan.run.effectiveCartons = 7;
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  await expect(page.getByText('Đang áp dụng 3/4 ngày')).toBeVisible();
  await expect(page.locator('dt', { hasText: 'Lịch nhà máy' }).locator('..')).toContainText('7 thùng');
  await expect(page.getByText(/Tổng theo bộ lọc/)).toContainText('4 thùng');
  await expect(page.getByRole('button', { name: 'Điều chỉnh' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chạy lại' })).toBeVisible();
});

test('factory totals include a partial range replacement even when it reduces a whole month to zero', async ({ page }) => {
  const plan = fixture();
  plan.run.overriddenDates = ['2027-01-01', '2027-01-02'];
  plan.run.effectiveCartons = 0;
  plan.lines = plan.lines.map(l => ({ ...l, dailyCartons: [l.plannedCartons, ...Array(30).fill(0)] }));
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  await expect(page.locator('dt', { hasText: 'Lịch nhà máy' }).locator('..')).toContainText('0 thùng');
  await expect(page.getByText(/Tổng theo bộ lọc/)).toContainText('93 thùng');
  await page.getByText('Xem ngày đã được thay thế').click();
  await expect(page.getByText('01/01/2027, 02/01/2027')).toBeVisible();
});

test('annual plans show the factory total for just the days within that year', async ({ page }) => {
  const plan = fixture();
  const replacement = { ...rangeFixture().run, id: 'replacement' };
  plan.run = { ...plan.run, period: 'year', endDate: '2027-12-31', historyStart: '2025-01-01', historyEnd: '2025-12-31',
    activeMonths: Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0') + '-01'),
    overriddenDates: ['2027-01-01', '2027-01-02'], effectiveCartons: 89 };
  await setup(page, 'Admin', plan);
  await page.route('**/api/v1/production-plans', route => route.fulfill({ json: [plan.run, replacement] }));
  await page.goto('/production-plans/r1');
  await expect(page.locator('dt', { hasText: 'Lịch nhà máy' }).locator('..')).toContainText('89 thùng');
  await expect(page.getByText('Đang áp dụng 363/365 ngày')).toBeVisible();
  await expect(page.getByText(/Tổng theo bộ lọc/)).toContainText('93 thùng');
});

test('admin sees review actions only on a pending run', async ({ page }) => {
  const plan = fixture();
  plan.run.status = 'Pending';
  plan.run.publishedAt = null;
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

test('annual calendar shows all months and opens the daily SKU quantities for a later month', async ({ page }) => {
  const plan = fixture();
  plan.run = { ...plan.run, period: 'year', endDate: '2027-12-31', plannedCartons: 100 };
  plan.lines.push({ ...plan.lines[0], month: '2027-12-01', plannedCartons: 7,
    dailyCartons: [0, 7, ...Array(29).fill(0)] });
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');

  await expect(page.getByText('Cả năm 2027 · 1 SKU · 100 thùng')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Tổng số thùng cả năm' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Lịch theo tháng' });
  await expect(menu.getByRole('button')).toHaveCount(13);
  const december = menu.getByRole('button', { name: 'Tháng 12/2027 7 thùng' });
  await december.click();
  await expect(december).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('button')).toHaveCount(13);
  await expect(page.getByRole('button', { name: '02/12/2027 · 1 SKU · 7 thùng' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Tháng trước|Tháng sau/ })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 860 });
  const layout = await menu.evaluate(row => ({
    scrolls: row.scrollWidth > row.clientWidth,
    rows: new Set(Array.from(row.querySelectorAll('button'), item => item.getBoundingClientRect().top)).size,
  }));
  expect(layout).toEqual({ scrolls: true, rows: 1 });
  await menu.getByRole('button', { name: 'Tháng 11/2027 0 thùng' }).click();
  await expect(page.getByText('Ngày này không có sản lượng theo kế hoạch.')).toBeVisible();
  await menu.getByRole('button', { name: 'Tháng 01/2027 93 thùng' }).click();
  await expect(page.getByRole('button', { name: '01/01/2027 · 1 SKU · 3 thùng' })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: 'Cả năm 100 thùng' }).click();
  await expect(page.getByText('Cả năm 2027 · 1 SKU · 100 thùng')).toBeVisible();
});

test('an annual plan with production only in December still shows January through December of its year', async ({ page }) => {
  const plan = fixture();
  const december = '2026-12-01';
  plan.run = { ...plan.run, period: 'year', status: 'Pending', startDate: december, endDate: '2026-12-31',
    activeMonths: [], publishedAt: null, plannedCartons: 4 };
  plan.lines = [{ ...plan.lines[0], month: december, plannedCartons: 4,
    dailyCartons: [...Array(23).fill(0), 4, ...Array(7).fill(0)] }];
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');

  await expect(page.getByText('Cả năm 2026 · 1 SKU · 4 thùng')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tháng 01/2026 0 thùng' })).toBeVisible();
  await page.getByRole('button', { name: 'Tháng 12/2026 4 thùng' }).click();
  await expect(page.getByRole('button', { name: '24/12/2026 · 1 SKU · 4 thùng' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Tháng 12/2026 4 thùng' })).toHaveAttribute('aria-pressed', 'true');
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
    { ...january, id: 'pending', status: 'Pending', publishedAt: null, plannedCartons: 999, revision: 3 },
    { ...january, id: 'old', status: 'Superseded', plannedCartons: 300 },
    { ...january, id: 'other', startDate: '2028-01-01', plannedCartons: 800 }] }));
  await page.goto('/production-plans');
  await expect(page.getByRole('row', { name: /Năm 2027/ })).toContainText('Đang áp dụng 11/12 tháng');
  await page.getByRole('link', { name: /Năm 2027/ }).click();
  await expect(page.getByText('Bản năm', { exact: true }).locator('..')).toContainText('3.227 thùng');
  await expect(page.getByText('Lịch nhà máy', { exact: true }).locator('..')).toContainText('3.207 thùng');
  await expect(page.getByRole('link', { name: 'Tháng 01/2027 dùng 258 thùng thay 278 thùng' })).toHaveAttribute('href', '/production-plans/jan');
});

test('annual totals retain offsetting monthly edits and distinguish recalculated quantities', async ({ page }) => {
  const plan = fixture();
  plan.run = { ...plan.run, period: 'year', historyStart: '2025-01-01', historyEnd: '2025-12-31', endDate: '2027-12-31',
    status: 'Pending', activeMonths: [], revision: 3, publishedAt: null, algorithmVersion: 2,
    reason: 'Tính lại nhu cầu tháng sau', createdBy: 'Phạm Lan', createdAt: '2026-12-13T03:15:00Z',
    plannedCartons: 59, warehouseCount: 1 };
  const line = plan.lines[0];
  plan.lines = [
    { ...line, historyMonth: '2025-01-01', publishedCartons: 0, previousCartons: 0,
      modifiedAt: '2026-12-11T17:30:00Z', modifiedBy: 'Trần Bình' },
    { ...line, historyMonth: '2025-02-01', month: '2027-02-01', publishedCartons: 59, previousCartons: 59,
      plannedCartons: 28, suggestedCartons: 28, dailyCartons: Array(28).fill(1),
      modifiedAt: plan.run.createdAt, modifiedBy: plan.run.createdBy, recalculated: true },
  ];
  await setup(page, 'Admin', plan);
  await page.goto('/production-plans/r1');
  const cell = await cellsByHeader(page);
  const pair = page.getByRole('row', { name: /WH-HCM/ });
  await expect(cell(pair, 'Đã công bố (thùng)')).toHaveText('59');
  await expect(cell(pair, 'Kế hoạch (thùng)')).toContainText('59');
  await expect(cell(pair, 'Ngày chỉnh sửa')).toContainText(/13\/12\/2026\s*10:15/);
  await page.getByRole('button', { name: /Xem tháng của SKU001 tại WH-HCM/ }).click();
  await expect(page.getByRole('row', { name: /01\/2025/ })).toContainText('+31');
  const february = page.getByRole('row', { name: /02\/2025/ });
  await expect(february).toContainText(/[−-]31/);
  await expect(february).toContainText('Tự tính lại');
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
  await expect(tableByHeader(page, 'So với mức cao nhất').getByRole('row').nth(1)).toContainText('365 thùng');
});

test('admin can reject with a reason and rerun the same period and reference dates', async ({ page }) => {
  const plan = fixture();
  plan.run.status = 'Pending';
  plan.run.publishedAt = null;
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

function v2Fixture() {
  const plan = fixture();
  Object.assign(plan.run, { algorithmVersion: 2, forecastAsOf: '2026-11-30', reason: 'Bổ sung theo hợp đồng' });
  Object.assign(plan.lines[0], { orderCount: 2, orderedCartons: 46, previousCartons: 30, suggestedCartons: 30 });
  Object.assign(plan.lines[1], { orderCount: 1 });
  const [hcm, hn] = plan.lines;
  const march = { ...orderFixture(0), acceptedAt: '2026-03-15T01:00:00Z', cartons: 23 };
  const data: SkuAnalysis = {
    productId: 'p1', sku: hcm.sku, productName: hcm.productName, historyStart: '2024-12-01', historyEnd: '2026-11-30',
    history: [
      { ...hcm, month: '2026-03-01', orderCount: 1, orderedCartons: 23, orders: [march] },
      { ...hcm, month: '2026-11-01', orders: [orderFixture(1), orderFixture(82)] },
      { ...hn, month: '2026-11-01', orders: [{ ...orderFixture(82), cartons: 62 }] },
    ],
    lines: plan.lines.map(l => {
      const adjusted = l === hcm;
      const forecast = adjusted ? 32.5 : 62;
      const safetyCartons = adjusted ? 3 : 0;
      return {
        ...l, coveredByMonthlyPlan: false, stockAsOf: '2026-12-15',
        forecast: {
          forecast, method: 'trend', formula: 'Ước tính theo xu hướng', explanation: 'Đã kiểm tra các kỳ trước.',
          historyMonths: 9, activeMonths: 2, horizonMonths: 2, average6: 7.67, average12: 7.67, average24: 7.67,
          trendPercent: null, seasonalMonth: null, seasonalCartons: null, season: 'Tết',
          validationMonths: 3, wapePercent: 18.4, confidence: 'low',
          candidates: [{ method: 'trend', forecast, wapePercent: 18.4 }, { method: 'reference', forecast: l.orderedCartons, wapePercent: 40 }],
        },
        supply: {
          suggestedCartons: l.suggestedCartons, forecast, safetyCartons, safetyDays: adjusted ? 2 : 0, transitDays: 1,
          openingStock: adjusted ? 6 : 0, inboundCartons: adjusted ? 4 : 0, expiredCartons: adjusted ? 1 : 0,
          deferredCartons: 0, priorConsumption: adjusted ? 3 : 0, usableStock: adjusted ? 6 : 0,
          minimumRemainingDays: 15, shelfLifeDays: 180, netRequirement: adjusted ? 29.5 : 62, closingStock: adjusted ? 4.5 : 0,
          fixedProduction: adjusted ? 31 : null, warnings: [],
        },
        schedule: { workingDays: 31, transitDays: 1, lines: [
          { code: 'SX-01', cartons: l.plannedCartons, dailyCartons: l.dailyCartons, capacityPerDay: 100 },
        ], warnings: ['Cần đối chiếu lịch làm việc'] },
      };
    }),
  };
  return { plan, data };
}

test('V2 custom dates use the selected days for safety stock and line assignments', async ({ page }) => {
  const { plan, data } = v2Fixture();
  Object.assign(plan.run, { period: 'range', startDate: '2027-01-10', endDate: '2027-01-11', plannedCartons: 2, warehouseCount: 1 });
  const [line] = data.lines;
  data.lines = [line];
  const dailyCartons = [...Array(9).fill(0), 1, 1, ...Array(20).fill(0)];
  plan.lines = [{ ...plan.lines[0], dailyCartons, plannedCartons: 2, suggestedCartons: 2, previousCartons: null }];
  line.plannedCartons = line.suggestedCartons = 2;
  Object.assign(line.forecast, { monthlyForecast: 62, forecast: 4 });
  Object.assign(line.supply, { forecast: 4, safetyCartons: 4, netRequirement: 2, suggestedCartons: 2, fixedProduction: null });
  line.schedule = { ...line.schedule, workingDays: 2, lines: [{ code: 'SX-01', cartons: 2, dailyCartons, capacityPerDay: 100 }] };
  await setup(page, 'Admin', plan);
  await page.route('**/production-plans/r1/analysis?*', route => route.fulfill({ json: data }));
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: /Xem xu hướng.*WH-HCM/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Cách tính sản lượng' }).click();
  await expect(dialog).toContainText('Dự báo nhu cầu · 4 thùng');
  await expect(dialog).toContainText('Từ 15/12/2026 đến 09/01/2027');
  await expect(dialog).toContainText('4 × 2 ngày / 2 ngày đã chọn trong tháng');
  await dialog.getByText(/SX-01 · 2 thùng/).click();
  await expect(dialog.locator('.sku-days dt')).toHaveText(['Ngày 10', 'Ngày 11']);
});

test('planning trace connects source orders, method selection, net requirement and assigned days for one version', async ({ page }) => {
  const { plan, data } = v2Fixture();
  const [south] = data.lines;
  Object.assign(plan.lines[0], { modifiedBy: 'Phạm Lan', modifiedAt: '2026-12-10T05:00:00Z', publishedCartons: 28 });
  south.comparison = { period: 'year', revision: 2, previousSuggestedCartons: 38, previousPlannedCartons: 28,
    reasons: ['Tồn có thể sử dụng đã thay đổi.'] };
  const actions = await setup(page, 'Operator', plan, ['api:ProductionPlans.Analysis', 'api:ProductionPlans.Orders', 'orders']);
  const requests: URL[] = [];
  await page.route('**/production-plans/r1/analysis?*', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: data });
  });
  await page.goto('/production-plans');
  await page.getByRole('link', { name: 'Xem các bước', exact: true }).click();
  await expect(page).toHaveURL(/\/production-plans\/r1\/trace$/);
  await expect(page.getByRole('heading', { name: 'Các bước lập kế hoạch sản xuất' })).toBeVisible();
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText('Tháng đối chiếu 11/2026 · 46 thùng');
  await expect(panel).toContainText('3 đơn gốc · 69 thùng');
  await expect(panel.getByRole('link', { name: 'SO-202611-0082' })).toHaveAttribute('href', '/orders/root-82');
  await preview(page, 'trace-input');
  await page.getByRole('button', { name: 'Bước tiếp theo' }).click();
  await expect(panel.getByRole('row', { name: /Đã chọn/ })).toContainText('18,4%');
  await expect(panel.getByRole('row', { name: /Kỳ đối chiếu/ })).toContainText('40%');
  await expect(panel).toContainText('Đã kiểm tra các kỳ trước.');
  await preview(page, 'trace-forecast');
  await page.getByRole('tab', { name: 'So sánh dự báo' }).press('ArrowRight');
  await expect(panel).toContainText('32,5 + 3 − 6 → 29,5 thùng');
  await expect(panel).toContainText('30 thùng đề xuất');
  await page.getByRole('tab', { name: 'Xếp dây chuyền' }).click();
  await expect(panel).toContainText('Công suất dùng chung · 100 thùng/ngày');
  await expect(panel.getByRole('row').nth(1)).toContainText('SX-01 · 1 thùng');
  await expect(panel.getByRole('row').nth(1)).toContainText('02/01/2027');
  await preview(page, 'trace-schedule');
  await page.getByRole('tab', { name: 'Kết quả' }).click();
  await expect(panel).toContainText('Phạm Lan');
  await expect(panel).toContainText('28 → 31 thùng');
  await expect(panel).toContainText('Tồn có thể sử dụng đã thay đổi.');
  await page.getByRole('combobox', { name: 'Kho nhận' }).fill('WH-HN');
  await page.getByRole('option', { name: /WH-HN/ }).click();
  await expect(panel).not.toContainText('Phạm Lan');
  await page.getByRole('tab', { name: 'Cân đối tồn kho' }).click();
  await expect(panel).toContainText('62 thùng đề xuất');
  await page.getByRole('tab', { name: 'Đơn đầu vào' }).click();
  await expect(panel).toContainText('1 đơn gốc · 62 thùng');
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click();
      expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'viewport ' + width).toBeTruthy();
      if (width === 320 && process.env.E2E_CAPTURE_PLANS === '1' && (await tab.innerText()).includes('Xếp dây chuyền')) {
        await page.screenshot({ path: 'test-results/production-trace-mobile.png' });
      }
    }
  }
  expect(requests.map(url => url.searchParams.get('productId'))).toEqual(['p1']);
  expect(actions).toEqual([]);
});

test('planning trace handles missing evidence, monthly overrides and incomplete schedules', async ({ page }) => {
  const { plan, data } = v2Fixture();
  plan.run.period = 'year';
  plan.run.endDate = '2027-12-31';
  plan.lines.push({ ...plan.lines[0], month: '2027-02-01' }, { ...plan.lines[0], productId: 'p2', sku: 'SKU002' });
  data.lines.push({ ...data.lines[0], month: '2027-02-01', coveredByMonthlyPlan: true });
  data.lines[0].schedule = { ...data.lines[0].schedule, blocked: true, unassignedCartons: 31, lines: [] };
  await setup(page, 'Admin', plan);
  let attempts = 0;
  await page.route('**/production-plans/r1/analysis?*', route => {
    if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: data });
  });
  await page.goto('/production-plans/r1');
  await page.getByRole('link', { name: 'Xem các bước lập kế hoạch' }).click();
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await page.getByRole('tab', { name: 'Xếp dây chuyền' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Chưa xếp được 31 thùng vào dây chuyền.');
  await page.getByLabel('Tháng sản xuất').selectOption('2027-02-01');
  await expect(page.getByText(/giữ 31 thùng và lịch của bản tháng/)).toBeVisible();
  await expect(page.getByRole('tabpanel')).not.toContainText('Chưa thể công bố');
  await page.getByRole('combobox', { name: 'SKU' }).fill('SKU002');
  await page.getByRole('option', { name: /SKU002/ }).click();
  await expect(page.getByLabel('Tháng sản xuất')).toHaveValue('2027-01-01');
  await expect(page.getByRole('tabpanel')).toContainText('Không có dữ liệu phân tích đã lưu');
  await expect(page.getByRole('tabpanel')).not.toContainText('SX-01');
  expect(attempts).toBe(3);
});

test('planning trace keeps V1 calculations and V2 permissions distinct', async ({ page }) => {
  const plan = fixture();
  const actions = await setup(page, 'Operator', plan, []);
  const requests: string[] = [];
  page.on('request', req => { if (/\/(analysis|orders)\?/.test(req.url())) requests.push(req.url()); });
  await page.goto('/production-plans/r1/trace');
  await page.getByRole('tab', { name: 'Tính đề xuất' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('30,5 thùng đã đặt');
  await expect(page.getByRole('tabpanel')).toContainText('Đề xuất tháng 01/2027 · 31 thùng');
  await expect(page.getByRole('tab', { name: 'So sánh dự báo' })).toHaveCount(0);
  plan.run.algorithmVersion = 2;
  await page.reload();
  await page.getByRole('tab', { name: 'So sánh dự báo' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Bạn chưa có quyền xem phân tích dự báo');
  await page.getByRole('tab', { name: 'Kết quả' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('93 thùng');
  expect(requests).toEqual([]);
  expect(actions).toEqual([]);
});

test('V2 scopes trends by warehouse, retailer, history and month, and counts a split order once', async ({ page }) => {
  const { plan, data } = v2Fixture();
  const actions = await setup(page, 'Operator', plan, ['api:ProductionPlans.Analysis', 'orders']);
  const requests: URL[] = [];
  await page.route('**/production-plans/r1/analysis?*', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: data });
  });
  await page.goto('/production-plans/r1');
  const trigger = page.getByRole('button', { name: /Xem xu hướng.*SKU001.*WH-HCM/ });
  await expect(trigger).toBeVisible();
  expect(requests).toHaveLength(0);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /Phân tích SKU001/ });
  await expect(dialog).toContainText('3 đơn gốc · 69 thùng');
  expect(Object.fromEntries(requests[0].searchParams)).toEqual({ productId: 'p1' });
  await expect(dialog).toContainText('+100%');
  await preview(page, 'sku-trend');
  await dialog.getByText(/So sánh 3 nhà bán lẻ/).click();
  await expect(dialog.getByRole('row', { name: /Cửa hàng 0.*100%/ })).toContainText('-100%');
  await dialog.getByRole('combobox', { name: 'Lịch sử mua' }).selectOption('6');
  await expect(dialog).toContainText('2 đơn gốc · 46 thùng');
  await dialog.getByRole('button', { name: /Tháng 10\/2026 · 0 thùng · 0 đơn/ }).click();
  await expect(dialog).toContainText('Không có đơn đã phân bổ');
  await dialog.getByRole('combobox', { name: 'Lịch sử mua' }).selectOption('24');
  await expect(dialog.getByRole('group', { name: /Lượng mua/ }).getByRole('button')).toHaveCount(24);
  await dialog.getByRole('combobox', { name: 'Nhà bán lẻ' }).fill('binh an');
  await dialog.getByRole('option', { name: /Bình An/ }).click();
  await expect(dialog).toContainText('1 đơn gốc · 43 thùng');
  await expect(dialog).toContainText('01/11/2026 00:30');
  await expect(dialog).toContainText('Đồng Nai');
  await expect(dialog.getByRole('link', { name: 'SO-202611-0082' })).toHaveAttribute('href', '/orders/root-82');
  await dialog.getByRole('combobox', { name: 'Kho phân tích' }).fill('tat ca');
  await dialog.getByRole('option', { name: 'Tất cả kho' }).click();
  await dialog.getByText(/So sánh 2 kho/).click();
  await expect(dialog.getByRole('row', { name: /WH-HN.*Phát sinh nhu cầu/ })).toContainText('62');
  await dialog.getByRole('button', { name: /Tháng 11\/2026 · 108 thùng · 2 đơn/ }).click();
  await expect(dialog).toContainText('2 đơn gốc · 108 thùng');
  await dialog.getByRole('searchbox').fill('dong nai');
  await expect(dialog).toContainText('1 đơn gốc · 105 thùng');
  await expect(dialog).toContainText('WH-HCM, WH-HN');
  await dialog.getByRole('button', { name: 'Cách tính sản lượng' }).click();
  await dialog.getByRole('button', { name: 'Cách tính tại WH-HCM' }).click();
  await expect(dialog).toContainText('Cần đối chiếu lịch làm việc');
  await expect(dialog).toContainText('6 tồn đầu + 4 đang về − 3 dùng trước kỳ');
  await expect(dialog).toContainText('32,5 × 2 ngày / 31 ngày');
  await expect(dialog).toContainText('32,5 + 3 − 6 → 29,5 thùng');
  await expect(dialog).toContainText('Đề xuất 30 thùng · Bản trước 30 thùng → Chốt 31 thùng · Bổ sung theo hợp đồng');
  await preview(page, 'sku-reason');
  await dialog.getByText('So sánh các phương pháp dự báo').click();
  await expect(dialog.getByRole('row', { name: /Kỳ đối chiếu/ })).toContainText('40%');
  await dialog.getByText(/Công suất 100 thùng/).click();
  await expect(dialog.getByText('Ngày 31', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  expect(requests).toHaveLength(1);
  expect(actions).toHaveLength(0);
});

test('V2 retries a failed request, shows filters on narrow screens and handles replaced annual months', async ({ page }) => {
  const { plan, data } = v2Fixture();
  const feb = '2027-02-01';
  Object.assign(data.lines[0].schedule, { blocked: true, unassignedCartons: 4 });
  plan.run = { ...plan.run, period: 'year', endDate: '2027-12-31', activeMonths: [feb] };
  plan.lines.push({ ...plan.lines[0], month: feb });
  data.lines.push({ ...data.lines[0], month: feb });
  await setup(page, 'Admin', plan);
  let fails = true;
  await page.route('**/production-plans/r1/analysis?*', route => {
    if (fails) { fails = false; return route.fulfill({ status: 503, json: {} }); }
    return route.fulfill({ json: data });
  });
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: /Xem xu hướng.*WH-HCM/ }).click();
  const dialog = page.getByRole('dialog', { name: /Phân tích SKU001/ });
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  const month = dialog.getByLabel('Tháng sản xuất');
  await expect(month).toHaveValue(feb);
  await month.selectOption('2027-01-01');
  await expect(dialog).toContainText('Nhà máy dùng bản tháng riêng');
  await dialog.getByRole('combobox', { name: 'Lịch sử mua' }).selectOption('24');
  expect(await dialog.locator('.modal-bd').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Cách tính sản lượng' }).click();
  await expect(dialog).toContainText('Công suất 100 thùng/ngày');
  await expect(dialog).toContainText('Chưa xếp được 4 thùng vào dây chuyền');
  expect(await dialog.locator('.modal-bd').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('operator cannot view a V2 SKU analysis without the analysis grant', async ({ page }) => {
  const { plan } = v2Fixture();
  await setup(page, 'Operator', plan);
  await page.goto('/production-plans/r1');
  await expect(page.getByRole('button', { name: /Xem 2 đơn.*WH-HCM/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Xem xu hướng/ })).toHaveCount(0);
});

for (const blocked of [false, true]) {
  test('V2 review ' + (blocked ? 'blocks approval but permits rejection' : 'requires warning acknowledgement'), async ({ page }) => {
    const { plan } = v2Fixture();
    Object.assign(plan.run, { status: 'Pending', publishedAt: null, activeMonths: [], blocked, warnings: ['Chưa xác nhận công suất'] });
    const actions = await setup(page, 'Admin', plan);
    await page.goto('/production-plans/r1');
    await expect(page.getByText('Chưa xác nhận công suất')).toBeVisible();
    const approve = page.getByRole('button', { name: 'Duyệt kế hoạch' });
    if (blocked) {
      await expect(approve).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Từ chối' })).toBeVisible();
      expect(actions).toHaveLength(0);
    } else {
      await approve.click();
      const submit = page.getByRole('button', { name: 'Công bố cho nhà máy' });
      await expect(submit).toBeDisabled();
      await page.getByRole('checkbox', { name: /Tôi đã xem các cảnh báo/ }).check();
      await submit.click();
      await expect.poll(() => actions.length).toBe(1);
    }
  });
}

test('V2 keeps saved calculations available while a missing order snapshot cannot generate trends', async ({ page }) => {
  const { plan, data } = v2Fixture();
  data.history[0].orders = null;
  await setup(page, 'Admin', plan);
  await page.route('**/production-plans/r1/analysis?*', route => route.fulfill({ json: data }));
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: /Xem xu hướng.*WH-HCM/ }).click();
  const dialog = page.getByRole('dialog', { name: /Phân tích SKU001/ });
  await expect(dialog).toContainText('Lịch sử thiếu chi tiết đơn hàng');
  await expect(dialog.getByRole('group', { name: /Lượng mua/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cách tính sản lượng' }).click();
  await expect(dialog).toContainText('Đã kiểm tra các kỳ trước.');
});

test('V2 distinguishes warning-only schedule gaps from an annual month already fixed by a separate plan', async ({ page }) => {
  const { plan, data } = v2Fixture();
  plan.run.period = 'year';
  plan.run.endDate = '2027-12-31';
  plan.run.activeMonths = ['2027-01-01'];
  const [manual, fixed] = data.lines;
  Object.assign(manual, { suggestedCartons: 32, coveredByMonthlyPlan: false });
  manual.forecast.average6 = 8;
  Object.assign(manual.supply, { openingStock: 8, inboundCartons: 0, expiredCartons: 0, priorConsumption: 4.3870967742,
    usableStock: 3.6129032258, netRequirement: 31.8870967742, suggestedCartons: 32 });
  manual.schedule = { ...manual.schedule, blocked: false, unassignedCartons: 4 };
  Object.assign(fixed, { month: '2027-02-01', warehouseCode: manual.warehouseCode, warehouseId: manual.warehouseId,
    warehouseName: manual.warehouseName, coveredByMonthlyPlan: true, plannedCartons: 51 });
  Object.assign(plan.lines[1], { ...plan.lines[0], month: fixed.month, suggestedCartons: 62, plannedCartons: 51 });
  Object.assign(fixed.supply, { fixedProduction: 51, usableStock: 0.1234567 });
  fixed.schedule.lines[0].cartons = 51;
  fixed.forecast.lastClosedCartons = 62;
  fixed.stockAsOf = fixed.month;
  fixed.comparison = { period: 'month', revision: 4, previousPlannedCartons: 51, previousSuggestedCartons: 68,
    reasons: ['Đã công bố kế hoạch tháng.'] };
  await setup(page, 'Admin', plan);
  await page.route('**/production-plans/r1/analysis?*', route => route.fulfill({ json: data }));
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: /Xem xu hướng.*WH-HCM/ }).click();
  const dialog = page.getByRole('dialog', { name: /Phân tích SKU001/ });
  await dialog.getByRole('button', { name: 'Cách tính sản lượng' }).click();
  await expect(dialog).toContainText('Cần kiểm tra trước khi duyệt. Chưa xếp được 4 thùng');
  await expect(dialog).not.toContainText('Chưa thể công bố');
  await expect(dialog).toContainText('Từ 15/12/2026 đến 31/12/2026');
  await expect(dialog).toContainText('8 thùng/tháng');
  await expect(dialog).toContainText('Ước tính dùng 4,387 thùng trước kỳ');
  await expect(dialog).toContainText('Chốt 31 thùng · Bổ sung theo hợp đồng');
  await dialog.getByLabel('Tháng sản xuất').selectOption(fixed.month);
  await expect(dialog).toContainText('51 thùng của kế hoạch tháng 02/2027');
  await expect(dialog).toContainText('Khi tính tồn cuối kỳ, FSCM thay sản lượng của từng ngày trùng');
  await expect(dialog).toContainText('So với kế hoạch tháng · Bản 4');
  await expect(dialog).toContainText('Kế hoạch theo bản tháng · 51 → 51 thùng (không đổi)');
  await expect(dialog).toContainText('Đề xuất khi lập bản năm · 68 → 62 thùng (giảm 6 thùng)');
  await expect(dialog).toContainText('Tồn đầu kỳ chuyển từ cuối tháng 01/2027');
  await expect(dialog).toContainText('Lịch và sản lượng kế hoạch lấy từ bản tháng');
  await expect(dialog).toContainText('Kế hoạch sản xuất theo bản tháng · 51 thùng');
  await expect(dialog).toContainText('62 thùng đề xuất');
  await expect(dialog).not.toContainText('Chốt 51 thùng');
  await expect(dialog).not.toContainText('Bổ sung theo hợp đồng');
  await expect(dialog).toContainText('0,123 thùng');
  await dialog.getByRole('checkbox', { name: /Hiện đầy đủ/ }).check();
  await expect(dialog).toContainText('0,1234567 thùng');
});

test('V2 compares a month against its annual baseline, independently of the reference period', async ({ page }) => {
  const { plan, data } = v2Fixture();
  plan.run.historyStart = '2025-01-01';
  plan.run.historyEnd = '2025-01-31';
  const line = data.lines[0];
  plan.run.startDate = line.month = line.stockAsOf = '2027-03-01';
  plan.run.endDate = '2027-03-31';
  plan.run.activeMonths = [line.month];
  plan.lines = plan.lines.map(l => ({ ...l, month: line.month, historyMonth: plan.run.historyStart }));
  line.supply.priorConsumption = 0;
  line.supply.openingStock = 3;
  line.forecast.lastClosedCartons = 46;
  line.forecast.candidates = [{ method: 'trend', forecast: 32.5, wapePercent: 18.4 },
    { method: 'lastClosed', forecast: 46, wapePercent: 32.3 }];
  line.comparison = { period: 'year', revision: 2, previousSuggestedCartons: 38, previousPlannedCartons: 28,
    reasons: ['Tồn có thể sử dụng đã thay đổi.', 'Điều chỉnh theo hợp đồng.'] };
  await setup(page, 'Admin', plan);
  await page.route('**/production-plans/r1/analysis?*', route => route.fulfill({ json: data }));
  await page.goto('/production-plans/r1');
  await page.getByRole('button', { name: /Xem xu hướng.*WH-HCM/ }).click();
  const dialog = page.getByRole('dialog', { name: /Phân tích SKU001/ });
  await dialog.getByRole('button', { name: 'Cách tính sản lượng' }).click();
  await expect(dialog).toContainText('So với kế hoạch năm · Bản 2');
  await expect(dialog).toContainText('Tồn đầu kỳ chuyển từ cuối tháng 02/2027.');
  await expect(dialog).toContainText('kế hoạch theo khoảng ngày được công bố gần nhất');
  await expect(dialog).toContainText('ưu tiên bản tháng đã công bố, sau đó đến bản năm đang áp dụng');
  await expect(dialog).toContainText('Kế hoạch · 28 → 31 thùng (tăng 3 thùng)');
  await expect(dialog).toContainText('Đề xuất · 38 → 30 thùng (giảm 8 thùng)');
  await expect(dialog).toContainText('Tồn có thể sử dụng đã thay đổi.');
  await dialog.getByText('So sánh các phương pháp dự báo').click();
  await expect(dialog).toContainText('Tháng đã chốt gần nhất (11/2026) có 46 thùng.');
  await expect(dialog.getByRole('row', { name: /Tháng đã chốt gần nhất/ })).toContainText('32,3%');
  await expect(dialog).toContainText('Kỳ tham chiếu đã chọn chỉ dùng để đối chiếu và tra đơn.');
});
