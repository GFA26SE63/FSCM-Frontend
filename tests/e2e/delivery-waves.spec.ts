import { expect, test } from '@playwright/test';

test('staff adjusts and approves forecast waves without promising a price', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const plan = { salesOrderId:id, isDemandOrder:true, parentSalesOrderId:null, planId:'plan', status:'AwaitingApproval',
    warehouses:[{id:'wh',code:'WH1',name:'Kho 1'}], demandLines:[{productId:'p',sku:'SKU-FORECAST',productName:'Forecast product',orderedQuantity:20,planningQuantity:20,proposedCancelledQuantity:0}],
    version:1, note:null, orderedQuantity:20, receivedQuantity:0, remainingQuantity:20,
    waves:[{id:'wave',sequence:1,warehouseId:'wh',warehouseCode:'WH1',deliveryDate:'2026-12-20',status:'Planned',
      executionOrderId:null,documentCode:null,executionStatus:null,officialAmount:null,paymentStatus:null,version:1,
      lines:[{productId:'p',sku:'SKU-FORECAST',quantity:20,sourceKey:'production:1',sourceKind:'Production'}]}] };
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id:'wave-test',remember:false,accessToken:'test-token',accessTokenExpiresAt:'2099-01-01',
    refreshToken:'test-refresh',refreshTokenExpiresAt:'2099-01-01',
  })));
  await page.route('**/api/v1/**', route => {
    if (route.request().url().includes('/delivery-plan')) {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON();
        expect(body.expectedVersion).toBe(1);
        expect(body.waves).toHaveLength(2);
        expect(body.waves.flatMap((w: {lines:{quantity:number}[]}) => w.lines).reduce((n:number,l:{quantity:number}) => n+l.quantity,0)).toBe(20);
        plan.version++; plan.waves = body.waves.map((w: object,i:number) => ({...plan.waves[0],...w,id:`wave${i}`,sequence:i+1}));
      }
      if (route.request().url().endsWith('/approve')) { plan.status = 'Approved'; plan.version++; }
      return route.fulfill({json:plan});
    }
    return route.fulfill({json:[]});
  });
  await page.route('**/graphql', route => {
    const {query} = route.request().postDataJSON();
    if (query.includes('query Viewer')) return route.fulfill({json:{data:{viewer:{id:'admin',email:'admin@example.test',fullName:'Admin',role:'Admin',permissions:['orders']}}}});
    if (query.includes('query OrderRead(')) return route.fulfill({json:{data:{entities:{orderRead:{
      id,orderCode:'SO-WAVES',isDemandOrder:true,status:'Allocating',retailerName:'QA retailer',createdByUserId:'admin',
      lines:[{id:'line',productId:'p',sku:'SKU-FORECAST',productName:'Forecast product',quantity:20,allocationFragments:[],allocations:[]}],
      shipments:[],history:[],version:1,finalPricePendingAllocation:true,
    }}}}});
    return route.fulfill({json:{data:{notifications:{items:[],unreadCount:0,totalCount:0},entities:{users:{nodes:[]}}}}});
  });
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading',{name:'Kế hoạch giao nhiều đợt'})).toBeVisible();
  await page.getByRole('button',{name:'Chi tiết đợt 1',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Chi tiết đợt giao 1'})).toBeVisible();
  await expect(page.getByText('Kế hoạch sản xuất dự kiến',{exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('link',{name:/Xem DO/})).toHaveCount(0);
  await page.getByRole('button',{name:'Điều chỉnh lịch',exact:true}).click();
  await page.getByRole('button',{name:'Tách',exact:true}).click();
  await expect(page.getByRole('region',{name:'Bảng đợt bản nháp'}).locator('tbody tr')).toHaveCount(2);
  await page.getByRole('region',{name:'Bảng đợt bản nháp'}).locator('tbody tr').last().getByRole('button',{name:'Bỏ đợt',exact:true}).click();
  await expect(page.getByText('SKU-FORECAST: 10 thùng',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Thêm đợt giao',exact:true}).click();
  const editor = page.getByRole('dialog',{name:'Chỉnh đợt giao',exact:true});
  await editor.getByLabel('Kho xuất').fill('WH1');
  await editor.getByRole('option', { name: 'WH1 · Kho 1' }).click();
  await editor.getByLabel('Ngày giao dự kiến').fill('2026-12-20');
  await editor.getByLabel('SKU-FORECAST · Forecast product').fill('10');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Bỏ thay đổi đợt giao?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor.getByLabel('SKU-FORECAST · Forecast product')).toHaveValue('10');
  await expect(editor.getByLabel('Kho xuất')).toHaveValue('WH1 · Kho 1');
  await editor.getByRole('button',{name:'Áp dụng vào bản nháp',exact:true}).click();
  await expect(page.getByText('Đã bố trí hết nhu cầu còn lại.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Lưu phương án và giữ nguồn',exact:true}).click();
  await expect(page.getByRole('region',{name:'Bảng đợt giao'}).locator('tbody tr')).toHaveCount(2);
  await page.getByRole('button',{name:'Duyệt và gửi lịch cho retailer',exact:true}).click();
  await expect(page.getByText('Chờ retailer xác nhận lịch',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

test('retailer reads shortage terms and must explicitly acknowledge the current version', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const plan = { salesOrderId: id, isDemandOrder: true, planId: 'plan', status: 'Approved', version: 4,
    orderedQuantity: 20, remainingQuantity: 20, receivedQuantity: 0, waves: [], termsAcknowledgement: 'version-4-terms',
    proposedCancelledQuantity: 5, shortageReason: 'Thiếu nguồn trong hạn nhận',
    terms: { latestArrivalDate: '2026-12-22', minimumDeliveryCartons: 5, maximumDeliveries: 3, bookingRequired: true, holdHours: 24, expiryAction: 'AwaitDecision' },
    demandLines: [{ productId: 'p', sku: 'SKU-SHORTAGE', proposedCancelledQuantity: 5 }] };
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id:'retailer-wave-test',remember:false,accessToken:'test-token',accessTokenExpiresAt:'2099-01-01',refreshToken:'test-refresh',refreshTokenExpiresAt:'2099-01-01' })));
  let confirmed = false;
  await page.route('**/api/v1/**', route => {
    if (route.request().url().endsWith('/delivery-plan/confirm')) {
      expect(route.request().postDataJSON()).toEqual({ expectedVersion: 4, termsAcknowledgement: 'version-4-terms' });
      confirmed = true; plan.status = 'Confirmed'; plan.version++;
    }
    return route.fulfill({ json: route.request().url().includes('/delivery-plan') ? plan : [] });
  });
  await page.route('**/graphql', route => {
    const {query} = route.request().postDataJSON();
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: { id: 'retailer', role: 'Retailer', permissions: ['orders'], email: 'retailer@example.test', fullName: 'Retailer' } } } });
    if (query.includes('query OrderRead(')) return route.fulfill({ json: { data: { entities: { orderRead: {
      id, orderCode:'SO-TERMS', isDemandOrder:true, status:'Allocating', retailerName:'QA retailer', createdByUserId:'retailer',
      lines:[], shipments:[], history:[], version:1, finalPricePendingAllocation:true } } } } });
    return route.fulfill({ json:{data:{notifications:{items:[],unreadCount:0,totalCount:0},entities:{users:{nodes:[]}}}} });
  });
  await page.goto(`/orders/${id}`);
  const confirm = page.getByRole('button', { name: 'Đồng ý lịch giao dự kiến', exact: true });
  await expect(confirm).toBeDisabled();
  await expect(page.getByText('SKU-SHORTAGE: đề xuất hủy 5 thùng.', { exact: true })).toBeVisible();
  await expect(page.getByText('2026-12-22', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Điều chỉnh lịch', exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: /Tôi đã xem lịch/ }).check();
  await confirm.click();
  await expect(page.getByText('Retailer đã xác nhận lịch', { exact: true })).toBeVisible();
  expect(confirmed).toBe(true);
});
