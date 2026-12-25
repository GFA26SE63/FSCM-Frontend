import { expect, test, type Page } from '@playwright/test';

async function openKpi(page: Page, role: 'Admin' | 'Operator') {
  const viewer = {
    id: 'viewer', fullName: 'Nguyễn Minh', email: 'viewer@example.test', role,
    permissions: ['kpi', 'api:Reports.SalesKpis', 'api:Reports.MonthlySalesKpis'],
  };
  const rows = [
    {
      salesUserId: '1', salesName: 'Lê Bảo Trân', salesGroupId: '1', groupName: 'Dĩ An',
      revenue: 105000000, revenueTarget: 100000000, revenueAttainment: 1.05,
      submittedRetailers: 6, approvedRetailers: 4, approvedRetailerTarget: 8, referralAttainment: 0.5, canEdit: true,
    },
    {
      salesUserId: '2', salesName: 'Trần Quốc Duy', salesGroupId: '2', groupName: 'Thủ Dầu Một',
      revenue: 0, revenueTarget: null, revenueAttainment: null,
      submittedRetailers: 0, approvedRetailers: 0, approvedRetailerTarget: null, referralAttainment: null, canEdit: true,
    },
  ];
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'kpi-test', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => {
    const empty = { totalCount: 0, nodes: [] };
    return route.fulfill({ json: { data: { viewer, entities: { all: empty, unread: empty } } } });
  });
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: viewer });
    if (url.pathname.endsWith('/monthly-sales-kpis')) {
      return route.fulfill({ json: url.searchParams.get('month') === '2021-02-01' ? [] : rows });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/kpi');
  await expect(page.getByText('Lê Bảo Trân', { exact: true })).toBeVisible();
}

test('monthly goals show uncapped ratios and remain usable on narrow screens', async ({ page }) => {
  await openKpi(page, 'Admin');
  const table = page.locator('.monthly-kpi .tbl-wrap');
  await expect(table).toContainText('105%');
  await expect(table).toContainText('50%');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await table.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  const search = page.getByRole('searchbox', { name: 'Tìm nhân viên hoặc nhóm' });
  await search.fill('thu dau mot');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Trạng thái giao chỉ tiêu').selectOption('assigned');
  await expect(page.getByText(/Không tìm thấy kết quả/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xuất Excel' })).toBeDisabled();
  await page.getByLabel('Trạng thái giao chỉ tiêu').selectOption('unassigned');
  const assign = page.getByRole('button', { name: /Giao chỉ tiêu cho Trần Quốc Duy/ });
  await assign.click();
  await expect(page.getByRole('dialog')).toContainText('Thủ Dầu Một');
  await page.keyboard.press('Escape');
  await expect(assign).toBeFocused();
  await page.getByLabel('Tháng KPI', { exact: true }).fill('2021-02');
  await expect(page.getByText('Chưa có dữ liệu cho tháng này.')).toBeVisible();
  await page.getByRole('button', { name: 'Tháng trước' }).click();
  await expect(page.getByLabel('Tháng KPI', { exact: true })).toHaveValue('2021-01');
  await expect(table.locator('tbody tr')).toHaveCount(2);
});

test('read-only users can filter and export but cannot assign or edit goals', async ({ page }) => {
  await openKpi(page, 'Operator');
  await expect(page.locator('.monthly-kpi tbody button')).toHaveCount(0);
  await page.getByLabel('Trạng thái giao chỉ tiêu').selectOption('assigned');
  await expect(page.locator('.monthly-kpi tbody tr')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Xuất Excel' })).toBeEnabled();
});
