import { expect, test } from '@playwright/test';

test('staff adjusts and approves forecast waves without promising a price', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const plan = { salesOrderId:id, isDemandOrder:true, parentSalesOrderId:null, planId:'plan', status:'AwaitingApproval',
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
  await expect(page.getByText('Chưa chốt lô và giá',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:/Xem DO/})).toHaveCount(0);
  await page.getByRole('button',{name:'Điều chỉnh lịch',exact:true}).click();
  await page.getByRole('button',{name:'Tách đợt',exact:true}).click();
  await expect(page.locator('input[type=number]')).toHaveCount(2);
  await page.getByRole('button',{name:'Lưu phương án',exact:true}).click();
  await expect(page.getByRole('region',{name:/Đợt giao/})).toHaveCount(2);
  await page.getByRole('button',{name:'Duyệt và gửi lịch cho retailer',exact:true}).click();
  await expect(page.getByText('Chờ retailer xác nhận lịch',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});
