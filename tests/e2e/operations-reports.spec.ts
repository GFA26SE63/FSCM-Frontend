import { expect, test } from '@playwright/test';

test('operator filters reports, opens redemption details, exports Excel and switches reports', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'report-session', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  const requests: URL[] = [];
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'op', email: 'op@test.local', fullName: 'Report Operator', role: 'Operator',
      permissions: ['reports', 'api:BusinessReports.Loyalty', 'api:BusinessReports.Promotions'],
    } });
    if (url.pathname.endsWith('/regions')) return route.fulfill({ json: [{ id: 'region-hcm', name: 'Hồ Chí Minh' }] });
    if (!url.pathname.startsWith('/api/v1/reports/')) return route.fulfill({ json: [] });
    requests.push(url);

    const pageNumber = Number(url.searchParams.get('page') || 1);
    const pageSize = Number(url.searchParams.get('pageSize') || 10);

    if (url.pathname.endsWith('/loyalty')) {
      return route.fulfill({
        json: {
          fromDate: '2026-11-01', toDate: '2026-11-27', tab: url.searchParams.get('tab') || 'redemptions', scope: 'Toàn hệ thống',
          summary: {
            totalRedemptions: 1, pendingRedemptions: 0, completedRedemptions: 1, overdueRedemptions: 0,
            redeemedPointsCompleted: 200, giftsDeliveredQuantity: 2, periodEarnedPoints: 500,
            periodUsedPoints: 200, periodExpiredPoints: 0, periodNetPointChange: 300,
            currentAvailablePoints: 800, currentHeldPoints: 0, activeCardCount: 1,
          },
          redemptions: {
            totalCount: 1, page: pageNumber, pageSize,
            items: [{
              id: 'red-1', createdAt: '2026-11-12T01:00:00Z', retailerId: 'r-1', retailerCode: 'RT01',
              retailerName: 'Cửa hàng An Phú', regionName: 'Hồ Chí Minh', programCode: 'LP01', programName: 'Loyalty',
              rewardCode: 'GIFT01', rewardName: 'Bình nước', quantity: 2, redeemedPoints: 200, status: 'Completed',
              approvedByName: 'Nguyễn Văn Duyệt',
            }],
          },
          ledger: { totalCount: 0, page: pageNumber, pageSize, items: [] },
          balances: { totalCount: 0, page: pageNumber, pageSize, items: [] },
          notes: ['Dữ liệu kiểm thử'],
        },
      });
    }

    if (url.pathname.endsWith('/promotions')) {
      return route.fulfill({
        json: {
          fromDate: '2026-11-01', toDate: '2026-11-27', scope: 'Toàn hệ thống',
          summary: {
            appliedOrderCount: 1, completedOrderCount: 1, totalQuantity: 10, grossAmount: 1000000,
            campaignDiscountAmount: 100000, shelfLifeDiscountAmount: 0, totalDiscountAmount: 100000,
            netAmount: 900000, completedNetAmount: 900000, completedDiscountAmount: 100000, effectiveDiscountRatePercent: 10,
          },
          byProgram: [{
            programCode: 'KM01', programName: 'Tháng 11', discountType: 'Campaign', orderCount: 1, completedOrderCount: 1,
            totalQuantity: 10, grossAmount: 1000000, discountAmount: 100000, campaignDiscountAmount: 100000,
            shelfLifeDiscountAmount: 0, netAmount: 900000, completedDiscountAmount: 100000, completedNetAmount: 900000,
            discountRatePercent: 10,
          }],
          items: { totalCount: 0, page: pageNumber, pageSize, items: [] },
          notes: [],
        },
      });
    }

    return route.fulfill({ json: {} });
  });

  await page.goto('/reports?kind=financial');
  await expect(page.getByText('Tài khoản của bạn không có quyền xem báo cáo này.')).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Danh mục chức năng', exact: true });
  await expect(menu.getByRole('link', { name: 'Báo cáo tài chính & dòng tiền', exact: true })).toHaveCount(0);
  expect(requests).toHaveLength(0);

  await page.goto('/reports');
  await expect(menu.getByRole('link', { name: 'Báo cáo khuyến mãi & HSD', exact: true })).toHaveClass(/\bactive\b/);
  await expect.poll(() => requests.at(-1)?.pathname).toBe('/api/v1/reports/promotions');
  await menu.getByRole('link', { name: 'Báo cáo Loyalty & đổi quà', exact: true }).click();
  await expect(page.locator('.page-title')).toHaveText('Báo cáo Loyalty & đổi quà');
  await page.getByRole('button', { name: /Bình nước/ }).click();
  await expect(page.getByText('Nguyễn Văn Duyệt', { exact: true })).toBeVisible();
  await page.getByLabel('Đóng', { exact: true }).click();

  await page.locator('label.lbl', { hasText: 'Khu vực' }).locator('select').selectOption('region-hcm');
  await expect.poll(() => requests.at(-1)?.searchParams.get('regionId')).toBe('region-hcm');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Xuất Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  const exportedTabs = requests.filter(url => url.pathname.endsWith('/loyalty') && url.searchParams.get('pageSize') === '200');
  expect(exportedTabs.map(url => url.searchParams.get('tab')).sort()).toEqual(['balances', 'ledger', 'redemptions']);
  expect(exportedTabs.every(url => url.searchParams.get('regionId') === 'region-hcm')).toBe(true);

  await menu.getByRole('link', { name: 'Báo cáo khuyến mãi & HSD', exact: true }).click();
  await expect(page).toHaveURL(/\/reports\?kind=promotions$/);
  await expect(page.getByRole('columnheader', { name: /Tổng giảm/ })).toBeVisible();
});

test('warehouse keeper filters warehouse reports by an assigned region without reading the region catalog', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'keeper-report-session', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  const requests: URL[] = [];
  const emptyPage = { totalCount: 0, page: 1, pageSize: 10, items: [] };
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'keeper', email: 'keeper@test.local', fullName: 'Thủ kho', role: 'WarehouseKeeper',
      permissions: ['reports', 'api:BusinessReports.InventoryRisk', 'api:BusinessReports.Fulfillment'],
      scopeLabels: { regions: [{ id: 'region-hcm', code: 'HCM', name: 'Hồ Chí Minh' }], warehouses: [], salesGroups: [], retailers: [] },
    } });
    if (url.pathname.endsWith('/regions')) return route.fulfill({ status: 403, json: {} });
    if (url.pathname.startsWith('/api/v1/reports/')) return route.fulfill({ json: {
      summary: { nearExpiryBatchCount: 0, expiredUnsoldBatchCount: 0, activeLockCount: 0, writeOffDocCount: 0 },
      expiry: emptyPage, locks: emptyPage, disposals: emptyPage, shipments: emptyPage, drivers: emptyPage,
      notes: [], scope: 'Kho được phân công',
    } });
    return route.fulfill({ json: [] });
  });

  for (const kind of ['inventory-risk', 'fulfillment']) {
    await page.goto(`/reports?kind=${kind}`);
    const regions = page.getByRole('combobox', { name: 'Khu vực', exact: true });
    await expect(regions.locator('option')).toHaveText(['Tất cả khu vực', 'Hồ Chí Minh']);
    await regions.selectOption('region-hcm');
    await expect.poll(() => requests.some(url => url.pathname.endsWith(`/reports/${kind}`) &&
      url.searchParams.get('regionId') === 'region-hcm')).toBe(true);
  }
  expect(requests.some(url => url.pathname.endsWith('/regions'))).toBe(false);
});
