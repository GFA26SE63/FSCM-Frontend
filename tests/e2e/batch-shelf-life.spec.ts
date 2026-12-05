import { expect, test } from '@playwright/test';

test('opening a newly produced 90-day batch shows 100% remaining shelf life', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-04T18:00:00Z')); // Dec 5 in Vietnam.
  const batchId = '11111111-1111-4111-8111-111111111111';
  const productId = '22222222-2222-4222-8222-222222222222';
  const warehouseId = '33333333-3333-4333-8333-333333333333';
  const batch = {
    id: batchId, batchId, batchCode: 'BATCH-90-DAYS', productId, warehouseId,
    sku: 'SKU001', productName: 'Sữa chua', warehouseCode: 'WH-DA', warehouseName: 'Kho Dĩ An',
    productionDate: '2026-12-05', expirationDate: '2027-03-05', shelfLifeHours: 90 * 24,
    expiryStatus: 'Valid', stockStatus: 'InStock', onHandQuantity: 100,
    reservedQuantity: 0, lockedQuantity: 0, availableQuantity: 100,
    hasLockRequiringResolution: false, version: 1, updatedAt: '2026-12-05T00:00:00Z',
  };
  const pageInfo = { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null };
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'batch-expiry-test', remember: false, accessToken: 'test-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test-refresh', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/api/v1/**', route => route.fulfill({ json: [] }));
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (query.includes('query Viewer')) {
      return route.fulfill({ json: { data: { viewer: { id: 'admin', email: 'admin@example.test', fullName: 'Admin', role: 'Admin' } } } });
    }
    if (query.includes('batchInventoryRead(')) {
      expect(query).toContain('shelfLifeHours');
      return route.fulfill({ json: { data: { batchInventoryRead: batch } } });
    }
    if (query.includes('ProductCatalogForBatches')) {
      expect(query).toContain('shelfLifeHours');
      return route.fulfill({ json: { data: { entities: { products: { pageInfo, nodes: [{ id: productId, sku: 'SKU001', name: 'Sữa chua', shelfLifeHours: 90 * 24, nearDateThresholdHours: 168 }] } } } } });
    }
    return route.fulfill({ json: { data: {
      entities: { page: { nodes: [batch], totalCount: 1, pageInfo }, inventoryBalances: { nodes: [{ batchId, physicalQuantity: 100, reservedQuantity: 0, availableQuantity: 100 }], pageInfo } },
      inventoryHistoryReads: [], inventoryLockReads: [], qrLabelReads: [], warehouseReads: [],
      factoryQrInventory: { items: [], totalCount: 0, page: 1, pageSize: 50 },
      notifications: { items: [], unreadCount: 0, totalCount: 0 },
    } } });
  });
  await page.goto('/batches');
  await page.getByRole('row').filter({ hasText: batch.batchCode }).click();
  await expect(page.locator('.fv').filter({ has: page.getByText('Hạn sử dụng', { exact: true }) }))
    .toContainText('05/03/2027 · còn 90 ngày (100% tổng hạn dùng)');
});
