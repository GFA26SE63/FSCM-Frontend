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

test('KPI stays inside its columns and displays API ratios correctly at desktop and mobile widths', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'kpi-layout-session', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  const metrics = [
    { code: 'successfulOrders', name: 'Đơn thành công', unit: 'order', target: 100, actual: 80, completionRate: 0.8, weight: 0.25, weightedScore: 0.2 },
    { code: 'retailersServed', name: 'Điểm bán đã phục vụ', unit: 'retailer', target: 50, actual: 30, completionRate: 0.6, weight: 0.25, weightedScore: 0.15 },
    { code: 'newRetailers', name: 'Điểm bán mới', unit: 'retailer', target: 10, actual: 10, completionRate: 1, weight: 0.25, weightedScore: 0.25 },
    { code: 'promotionRevenueRatio', name: 'Tỷ lệ khuyến mãi trên doanh thu', unit: 'ratio', target: 0.05, actual: 0.1, completionRate: 0.5, weight: 0.25, weightedScore: 0.125 },
  ];
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'kpi-op', email: 'op@test.local', fullName: 'Report Operator', role: 'Operator',
      permissions: ['kpi', 'api:Reports.SalesKpis'],
    } });
    if (path.endsWith('/sales-kpis')) return route.fulfill({ json: {
      fromDate: '2026-11-01', toDate: '2026-11-27', configurationVersion: 1,
      configurationEffectiveFrom: '2026-11-01T00:00:00Z', scope: 'Toàn hệ thống',
      entries: [{
        salesUserId: 'sales-1', salesGroupId: 'group-1', salesUserName: 'Trần Quốc Duy',
        salesGroupCode: 'SG-BD-01', salesGroupName: 'Sales Bình Dương - Khu vực Dĩ An và Thuận An',
        overallCompletionRate: 0.725, recognizedRevenue: 123456789000, metrics, orders: [],
      }, {
        salesUserId: 'sales-2', salesGroupId: 'group-1', salesUserName: 'Đỗ Minh Thư',
        salesGroupCode: 'SG-BD-01', salesGroupName: 'Sales Bình Dương',
        overallCompletionRate: 1, recognizedRevenue: 123456789, metrics, orders: [],
      }],
    } });
    if (path.endsWith('/sales-ranking')) return route.fulfill({ json: { entries: [], scope: 'Toàn hệ thống' } });
    if (path.endsWith('/best-selling-products')) return route.fulfill({ json: { entries: [], scope: 'Toàn hệ thống', quantityUnit: 'carton', criterion: 'Quantity' } });
    return route.fulfill({ json: [] });
  });

  await page.setViewportSize({ width: 1223, height: 768 });
  await page.goto('/kpi');
  const table = page.locator('.kpi-table .tbl');
  const first = table.getByRole('row', { name: /Trần Quốc Duy/ });
  await expect(first).toContainText('72,5%');
  await expect(first).toContainText('Chưa đạt');
  await expect(table.getByRole('row', { name: /Đỗ Minh Thư/ }).getByText('Đạt', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xuất Excel', exact: true })).toHaveCount(1);
  await expect(table.getByRole('columnheader', { name: 'Mục tiêu doanh thu' })).toHaveCount(0);

  for (const width of [1223, 390]) {
    await page.setViewportSize({ width, height: 768 });
    expect(await first.locator('td').evaluateAll(cells => cells.every(cell => {
      const rect = cell.getBoundingClientRect();
      return Array.from(cell.querySelectorAll('strong, button, .chip')).every(child => {
        const content = child.getBoundingClientRect();
        return content.left >= rect.left && content.right <= rect.right;
      });
    }))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  await first.getByRole('button', { name: 'Xem đơn hàng' }).click();
  await expect(page.getByRole('dialog')).toContainText('72,5%');
  await page.getByLabel('Đóng', { exact: true }).click();
  await first.getByRole('button', { name: 'Trần Quốc Duy' }).click();
  await expect(page.getByText('≤ 5%', { exact: true })).toBeVisible();
  await expect(page.getByText('10%', { exact: true })).toBeVisible();
  await page.goto('/kpi');
  for (const [tab, column] of [['Xếp hạng nhân viên bán hàng', 'Doanh thu ghi nhận'], ['Sản phẩm bán chạy', 'Doanh thu thuần điều chỉnh']]) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await expect(page.getByRole('columnheader', { name: column, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test('business and warehouse report tables stay within the page on small screens', async ({ page }) => {
  const reports = [
    ['financial', 'Financial', 'Mã đơn', [['Biên nhận thực thu', 'Mã biên nhận'], ['Hoàn tiền', 'Mã hoàn']]],
    ['receivables', 'Receivables', 'Hạn thanh toán', [['Tổng hợp theo Nhà bán lẻ', 'Nợ quá hạn']]],
    ['promotions', 'Promotions', 'Tổng giảm', [['Chi tiết các đơn hàng áp dụng', 'Tiền giảm']]],
    ['loyalty', 'Loyalty', 'Điểm đổi', [['Sổ biến động điểm', 'Biến động'], ['Số dư & Thẻ Nhà bán lẻ', 'Điểm khả dụng']]],
    ['claims', 'Claims', 'SL yêu cầu / duyệt', []],
    ['fulfillment', 'Fulfillment', 'Đúng ETA', [
      ['Tài xế & Phương tiện', 'Tài xế'], ['Soạn hàng', 'Phiếu soạn'],
      ['Nhập kho Nhà máy', 'Mã phiếu'], ['Luân chuyển Nội bộ', 'Ngày yêu cầu'],
    ]],
    ['inventory-risk', 'InventoryRisk', 'Tồn / Khả dụng', [['Khóa tồn kho & Cách ly', 'SL khóa'], ['Biên bản tiêu hủy', 'Mã phiếu hủy']]],
  ] as const;
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'report-layout-session', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  const requestErrors: string[] = [];
  page.on('pageerror', error => requestErrors.push(error.message));
  const empty = { totalCount: 0, page: 1, pageSize: 10, items: [] };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'audit-admin', email: 'admin@test.local', fullName: 'Report Admin', role: 'Admin',
      permissions: ['dashboard', 'reports', 'warehouse-report', 'kpi', 'api:Reports.SalesKpis', ...reports.map(([, grant]) => `api:BusinessReports.${grant}`)],
    } });
    if (path.endsWith('/warehouses')) return route.fulfill({ json: [
      { id: 'wh-1', regionId: 'region-1', code: 'WH-LONG', name: 'Kho thử nghiệm có tên dài' },
    ] });
    if (path.endsWith('/dashboard')) return route.fulfill({ json: {
      role: 'Admin', asOf: '2026-11-27T00:00:00Z', fromDate: '2026-11-01', toDate: '2026-11-27',
      scope: { isGlobal: true, hasAssignments: true, description: 'Toàn hệ thống', regions: [], warehouses: [], salesGroups: [] },
      cards: [], ordersByStatus: [], revenueByDay: [], debtAging: [], inventory: [], expiryRisks: [],
      workItems: [], customers: [], topProducts: [], health: null, notes: [],
      salesTeam: [
        { id: 'rep-1', groupId: 'group-1', groupCode: 'SG01', name: 'Người có dữ liệu', completedOrders: 5, retailersServed: 3, revenue: 5000000, kpiCompletion: 72.5 },
        { id: 'rep-2', groupId: 'group-1', groupCode: 'SG01', name: 'Người chưa có đơn', completedOrders: 0, retailersServed: 0, revenue: 0, kpiCompletion: null },
      ],
    } });
    if (path.endsWith('/warehouse-logistics')) return route.fulfill({ json: {
      fromDate: '2026-11-01', toDate: '2026-11-27', top: 10, topProducts: [{
        productId: 'prod-1', sku: 'SKU001', name: 'Sản phẩm có tên dài dùng cho báo cáo', rank: 1, soldQuantity: 5,
      }], warehouses: [{
        id: 'wh-1', regionId: 'region-1', code: 'WH-LONG', name: 'Kho thử nghiệm có tên dài',
        products: [{
          productId: 'prod-1', sku: 'SKU001', name: 'Sản phẩm có tên dài dùng cho báo cáo', rank: 1,
          onHand: 15, valid: 10, nearExpiry: 5, expired: 0, locked: 0, disposed: 0,
          factoryReceipt: 4, transferReceipt: 0, salesIssue: 5, transferIssue: 0,
        }],
      }],
    } });
    if (path.startsWith('/api/v1/reports/')) return route.fulfill({ json: {
      summary: { shipmentCount: 1, deliveredShipmentCount: 1, onTimeRatePercent: 83.3, fillRatePercent: 90.5 },
      items: empty, orders: empty, receipts: empty, refunds: empty, invoices: empty, customers: empty,
      expiry: empty, locks: empty, disposals: empty, shipments: empty, drivers: empty,
      redemptions: empty, ledger: empty, balances: empty, picking: empty, transfers: empty, inbound: empty,
      byWarehouse: [], byProgram: [], buckets: [], scope: 'Phạm vi kiểm thử', notes: [],
    } });
    return route.fulfill({ json: [] });
  });

  await page.setViewportSize({ width: 390, height: 768 });
  for (const [kind, , header, tabs] of reports) {
    await page.goto(`/reports?kind=${kind}`);
    const table = page.locator('.report-table .tbl');
    await expect(table.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), kind).toBeLessThanOrEqual(390);
    if (kind === 'fulfillment') {
      await expect(page.getByText('83,3%', { exact: true })).toBeVisible();
      await expect(page.getByText('90,5%', { exact: true })).toBeVisible();
    }
    for (const [tab, column] of tabs) {
      await page.locator('.report-tabs-row').getByText(tab).click();
      await expect(table.getByRole('columnheader', { name: column, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${kind}: ${tab}`).toBeLessThanOrEqual(390);
    }
  }

  await page.goto('/warehouse-report');
  await expect(page.getByText(/Top 10 SKU · Đơn vị thùng/)).toBeVisible();
  const menuButton = page.getByRole('main').getByRole('button', { name: 'Danh mục', exact: true });
  const navigation = page.getByRole('navigation', { name: 'Danh mục chức năng', exact: true });
  await expect(navigation).toBeHidden();
  await menuButton.click();
  await expect(navigation).toBeVisible();
  await menuButton.press('Escape');
  await expect(navigation).toBeHidden();
  await page.getByRole('tab', { name: /So sánh SKU × Kho/ }).click();
  await expect(page.locator('.wr-table-wrap').getByText('SKU001', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Bảng chi tiết Kho/ }).click();
  await expect(page.locator('.wr-table-wrap').getByText('SKU001', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'warehouse-report').toBeLessThanOrEqual(390);
  await page.goto('/dashboard');
  await page.getByRole('tab', { name: 'Kinh doanh', exact: true }).click();
  await expect(page.getByText('Chưa có điểm', { exact: true })).toBeVisible();
  const kpiLink = page.getByRole('link', { name: 'KPI của Người có dữ liệu · 72,5%' });
  await expect(kpiLink).toHaveAttribute('href', /fromDate=2026-11-01&toDate=2026-11-27/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'dashboard').toBeLessThanOrEqual(390);
  expect(requestErrors).toEqual([]);
});
