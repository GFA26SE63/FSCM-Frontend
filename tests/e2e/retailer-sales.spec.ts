import { expect, test } from '@playwright/test';

test('retailer details show the declarer and the approved sales owner', async ({ page }) => {
  const id = '951a84cb-41a1-4bb0-b990-2ae0b1351601';
  const retailer = {
    id, code: '10005012', name: 'Huy Hoang Market', status: 'Active',
    retailerType: 'ConvenienceStore', creditTermDays: 0, creditLimit: 0,
    declaredByUserId: 'sales-nam', declaredByName: 'Nguyễn Hải Nam',
    responsibleSalesName: 'Nguyễn Hải Nam', canSubmitForReview: true,
    salesHistory: [{
      salesUserId: 'sales-nam', salesName: 'Nguyễn Hải Nam', isActive: true,
      salesGroupCode: 'HCM-A', salesGroupName: 'Nhóm sales Thủ Đức',
      salesManagerName: 'Nguyễn Minh Quân', regionCode: 'HCM', regionName: 'Thành phố Hồ Chí Minh',
    }, {
      salesUserId: 'sales-tuan', salesName: 'Phạm Anh Tuấn', isActive: false,
      salesGroupCode: null, salesGroupName: null, salesManagerName: null, regionCode: null, regionName: null,
    }],
    mlorDeclarations: [],
    createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z',
  };
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'retailer-sales-test', remember: false, accessToken: 'test-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test-refresh', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/api/v1/**', route => route.fulfill({ json:
    route.request().url().endsWith('/auth/me')
      ? { id: 'admin', email: 'admin@example.test', fullName: 'Admin', role: 'Admin' }
      : [],
  }));
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (query.includes('retailerProfile(')) {
      const salesFields = query.match(/salesHistory\s*\{([^}]+)\}/)?.[1] ?? '';
      for (const field of ['salesGroupCode', 'salesGroupName', 'salesManagerName', 'regionCode', 'regionName']) {
        expect(salesFields).toContain(field);
      }
    }
    return route.fulfill({ json: { data: query.includes('query Viewer')
      ? { viewer: { id: 'admin', email: 'admin@example.test', fullName: 'Admin', role: 'Admin' } }
      : query.includes('retailerProfile(')
      ? { entities: { retailerProfile: retailer } }
      : query.includes('retailerCreditTermDays')
      ? { retailerCreditTermDays: [0, 7, 14, 30] }
      : { notifications: { items: [], unreadCount: 0, totalCount: 0 } },
    } });
  });

  await page.goto(`/retailers/${id}`);
  await expect(page.locator('.fv').filter({ has: page.getByText('Người khai báo', { exact: true }) }))
    .toContainText('Nguyễn Hải Nam');
  await page.getByRole('tab', { name: 'Thông tin sales quản lý' }).click();
  await expect(page.getByRole('row', { name: /Nguyễn Hải Nam/ })).toContainText('Hoạt động');
  await expect(page.getByRole('columnheader', { name: 'Nhóm sales', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Sales manager', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Khu vực', exact: true })).toBeVisible();
  const salesRow = page.getByRole('row', { name: /Nguyễn Hải Nam/ });
  await expect(salesRow).toContainText('HCM-A · Nhóm sales Thủ Đức');
  await expect(salesRow).toContainText('Nguyễn Minh Quân');
  await expect(salesRow).toContainText('HCM · Thành phố Hồ Chí Minh');
  const formerSalesRow = page.getByRole('row', { name: /Phạm Anh Tuấn/ });
  await expect(formerSalesRow).toContainText('Ngừng hoạt động');
  await expect(formerSalesRow).toContainText('Chưa phân nhóm');
  await expect(formerSalesRow).toContainText('Chưa phân công');
  await expect(formerSalesRow).toContainText('Chưa có thông tin');
  await expect(formerSalesRow).not.toContainText('Nguyễn Minh Quân');
  await expect(page.getByText('Chưa có thông tin sales quản lý.')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Lịch sử thay đổi' }).click();
  await expect(page.locator('.timeline-item').filter({ hasText: 'Khai báo hồ sơ nhà bán lẻ' }))
    .toContainText('Nguyễn Hải Nam');
  await page.reload();
  await page.getByRole('tab', { name: 'Thông tin sales quản lý' }).click();
  await expect(page.getByRole('row', { name: /Nguyễn Hải Nam/ })).toBeVisible();
});
