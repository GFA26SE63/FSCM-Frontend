import { expect, test, type Page } from '@playwright/test';

const so = '11111111-1111-4111-8111-111111111111';
const firstDo = '22222222-2222-4222-8222-222222222222';
const secondDo = '33333333-3333-4333-8333-333333333333';

async function mount(page: Page, scenario: 'quote' | 'unfit' | 'delivered' | 'draft') {
  const delivered = scenario === 'delivered';
  const lines = [1, 2].map(i => ({
    waveId: 'wave' + i, productId: 'p', sku: 'SKU-MILK', sourceKind: i === 1 ? 'Inventory' : 'Production',
    quantity: 10, productionDate: '2026-12-10', expirationDate: '2027-01-09', deliveryDate: '2026-12-2' + i,
    baseUnitPrice: 100000, ceilingUnitPrice: 90000, projectedAmount: 900000, remainingPercent: i === 1 ? 63.33 : 60,
    mlorEligible: scenario !== 'unfit' || i === 1,
  }));
  const invoices = delivered ? [firstDo, secondDo].map((id, i) => ({
    id: 'inv' + i, invoiceCode: 'INV-' + (i + 1), executionOrderId: id, documentCode: 'DO-' + (i + 1),
    issuedAt: '2026-12-2' + (i + 1) + 'T04:00:00Z', status: 'Issued', paymentMethod: i ? 'Credit' : 'Prepaid',
    paymentStatus: i ? 'Unpaid' : 'Paid', dueDate: i ? '2027-01-21' : null,
    amount: i ? 720000 : 900000, paidAmount: i ? 0 : 900000, outstandingAmount: i ? 720000 : 0, creditAmount: 0,
    lines: [{ productId: 'p', sku: 'SKU-MILK', batchCode: 'MILK-' + (i + 1), quantity: i ? 9 : 10, remainingPercent: i ? 55 : 72,
      ceilingUnitPrice: 90000, actualUnitPrice: i ? 80000 : 100000, unitPrice: i ? 80000 : 90000, amount: i ? 720000 : 900000 }],
  })) : [];
  const billing = { salesOrderCode: 'SO-99', purchaseOrderCode: delivered ? 'PO-99' : null, quoteStatus: delivered ? 'Accepted' : 'Issued',
    paymentStatus: delivered ? 'PartiallyPaid' : 'Unpaid', fulfillmentStatus: delivered ? 'PartiallyDelivered' : 'Scheduled',
    quotedAmount: 1800000, invoicedAmount: delivered ? 1620000 : 0, paidAmount: delivered ? 900000 : 0,
    outstandingAmount: delivered ? 720000 : 0, creditAmount: 0, lines, invoices };
  if (scenario === 'draft') Object.assign(billing, { quoteStatus: 'Draft', quotedAmount: 0, fulfillmentStatus: 'Planning' });
  const plan = { salesOrderId: so, isDemandOrder: true, planId: 'plan', status: delivered ? 'Confirmed' : 'Approved',
    version: 4, orderedQuantity: 20, remainingQuantity: delivered ? 1 : 20, receivedQuantity: delivered ? 19 : 0,
    termsAcknowledgement: 'version-4', billing,
    waves: lines.map((line, i) => ({ id: line.waveId, sequence: i + 1, warehouseId: 'wh', warehouseCode: 'WH-01',
      deliveryDate: line.deliveryDate, status: delivered ? 'Delivered' : 'Planned', lines: [line],
      executionOrderId: invoices[i]?.executionOrderId, documentCode: invoices[i]?.documentCode,
      executionStatus: delivered ? 'Delivered' : null })) };
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'billing-test', remember: false, accessToken: 'test-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test-refresh', refreshTokenExpiresAt: '2099-01-01' })));
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/delivery-plan/confirm')) {
      expect(route.request().postDataJSON()).toEqual({ expectedVersion: 4, termsAcknowledgement: 'version-4' });
      plan.status = 'Confirmed';
      billing.quoteStatus = 'Accepted';
      billing.purchaseOrderCode = 'PO-99';
      plan.version++;
    }
    if (url.pathname.endsWith('/' + firstDo + '/delivery-plan'))
      return route.fulfill({ json: { ...plan, isDemandOrder: false, parentSalesOrderId: so, waves: [] } });
    return route.fulfill({ json: url.pathname.includes('/delivery-plan') ? plan : [] });
  });
  await page.route('**/graphql', route => {
    const { query, variables } = route.request().postDataJSON();
    if (query.includes('query OrderBillingStatuses(')) {
      expect(variables.ids).toEqual([so]);
      return route.fulfill({ json: { data: { orderBillingStatuses: [{ id: so, ...billing, deliveryAmount: null }] } } });
    }
    const child = variables?.id === firstDo;
    const order = { id: child ? firstDo : so, orderCode: child ? 'DO-1' : 'SO-99', isDemandOrder: !child,
      parentSalesOrderId: child ? so : null, deliveryWaveId: child ? lines[0].waveId : null, status: child ? 'Delivered' : 'Allocating',
      retailerName: 'QA retailer', createdByUserId: 'retailer', createdAt: '2026-12-15T01:00:00Z', lines: [],
      warehouseProgress: [], shipments: [], history: [], version: 1, finalAmount: 0, finalPricePendingAllocation: true };
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: { id: 'retailer', role: 'Retailer',
      permissions: ['orders'], email: 'retailer@example.test', fullName: 'Retailer' } } } });
    if (query.includes('query OrderRead(')) return route.fulfill({ json: { data: { entities: { orderRead: order } } } });
    if (query.includes('query OrdersPage')) return route.fulfill({ json: { data: { entities: { page: { totalCount: 1,
      pageInfo: { hasNextPage: false, hasPreviousPage: false }, nodes: [{ ...order, retailerNameSnapshot: 'QA retailer' }] } } } } });
    return route.fulfill({ json: { data: { notifications: { items: [], unreadCount: 0, totalCount: 0 }, entities: { users: { nodes: [] } } } } });
  });
}

test('retailer reviews one grouped SKU over two delivery dates then accepts a versioned quote', async ({ page }) => {
  await mount(page, 'quote');
  await page.goto('/orders/' + so);
  const accept = page.getByRole('button', { name: 'Xác nhận lịch giao và báo giá' });
  await expect(accept).toBeDisabled();
  await page.getByRole('button', { name: 'Chi tiết báo giá theo SKU' }).click();
  const popup = page.getByRole('dialog');
  await expect(popup.locator('summary')).toHaveCount(1);
  await expect(popup.locator('summary')).toContainText('1.800.000 VND');
  await expect(popup.locator('tbody tr')).toHaveCount(2);
  await expect(popup.getByText('22/12/2026')).toBeVisible();
  await expect(popup.getByText('63,33%')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: /Tôi đã xem lịch/ }).check();
  await accept.click();
  await expect(page.getByText('SO-99 · PO-99')).toBeVisible();
});

test('scheduled source under the minimum shelf life blocks acceptance', async ({ page }) => {
  await mount(page, 'unfit');
  await page.goto('/orders/' + so);
  await page.getByRole('checkbox', { name: /Tôi đã xem lịch/ }).check();
  await expect(page.getByRole('button', { name: 'Xác nhận lịch giao và báo giá' })).toBeDisabled();
  await expect(page.getByText(/Có nguồn hàng dưới hạn sử dụng tối thiểu/)).toBeVisible();
});

test('draft SO displays a pending quote and sends fulfillment to the paginated GraphQL query', async ({ page }) => {
  await mount(page, 'draft');
  const request = page.waitForRequest(r => r.url().endsWith('/graphql') && !!r.postData()?.includes('query OrdersPage'));
  await page.goto('/orders?status=Planning');
  const { variables, query } = (await request).postDataJSON();
  expect(variables.fulfillmentStatus).toBe('Planning');
  expect(query).not.toContain('status: { eq:');
  await expect(page.getByRole('cell', { name: '— Chưa báo giá', exact: true })).toBeVisible();
});

test('one status request per SO page, invoice per DO, and no sibling invoice on the DO page', async ({ page }) => {
  await mount(page, 'delivered');
  await page.goto('/orders');
  await expect(page.getByText('Đã giao một phần')).toBeVisible();
  await expect(page.getByText('Đã thu một phần')).toBeVisible();
  await expect(page.getByRole('cell', { name: '1.800.000 VND Báo giá đã chốt', exact: true })).toBeVisible();
  await page.getByText('SO-99', { exact: true }).click();
  await page.getByRole('button', { name: 'Xem hóa đơn nội bộ (2)' }).click();
  const popup = page.getByRole('dialog');
  await popup.getByRole('searchbox').fill('milk-2');
  await expect(popup.locator('summary')).toHaveCount(1);
  await expect(popup.locator('summary')).toContainText('720.000 VND');
  await expect(popup.getByText('21/01/2027')).toBeVisible();
  await popup.getByRole('searchbox').fill('inv-1');
  await expect(popup.getByText('Áp trần PO')).toBeVisible();
  await popup.getByRole('link', { name: 'DO-1' }).click();
  await page.getByRole('button', { name: 'Xem hóa đơn nội bộ (1)' }).click();
  await expect(popup.getByText('MILK-1')).toBeVisible();
  await expect(popup.getByText(/INV-2/)).toHaveCount(0);
});

test('bank transfer can settle part of an invoiced DO but legacy debts require full settlement', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'operator-billing', remember: false, accessToken: 'test-token', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test-refresh', refreshTokenExpiresAt: '2099-01-01' })));
  const debt = { orderId: firstDo, orderCode: 'DO-1', status: 'Unpaid', deliveredDate: '2026-12-21', orderStatus: 'Delivered',
    orderPaymentMethod: 'Credit', adjustedAmount: 900000, outstandingAmount: 900000, confirmedAmount: 0, version: 4,
    retailerName: 'QA retailer', hasDeliveryInvoice: true, invoiceCode: 'INV-1' };
  const legacy = { ...debt, orderId: secondDo, orderCode: 'OLD-2', hasDeliveryInvoice: false, invoiceCode: null };
  const prepaid = { ...debt, orderId: 'third', orderCode: 'DO-3', invoiceCode: 'INV-3', orderPaymentMethod: 'Prepaid',
    status: 'PartiallyPaid', confirmedAmount: 800000, outstandingAmount: 100000 };
  const prepayments = [
    prepaid,
    { ...prepaid, orderId: 'fourth', orderCode: 'DO-4', invoiceCode: 'INV-4', status: 'Overdue' },
    { ...prepaid, orderId: 'fifth', orderCode: 'DO-5', invoiceCode: null, hasDeliveryInvoice: false },
    { ...prepaid, orderId: 'sixth', orderCode: 'DO-6', invoiceCode: 'INV-6', status: 'Unpaid' },
    { ...prepaid, orderId: 'seventh', orderCode: 'DO-7', invoiceCode: 'INV-7', orderStatus: 'Delivering' },
    { ...prepaid, orderId: 'eighth', orderCode: 'DO-8', invoiceCode: 'INV-8', outstandingAmount: 0 },
  ];
  let calls = 0;
  await page.route('**/api/v1/**', route => {
    if (!route.request().url().endsWith('/collect')) return route.fulfill({ json: [] });
    calls++;
    expect(route.request().url()).toContain(firstDo);
    expect(route.request().postDataJSON()).toMatchObject({ receivedAmount: 300000, expectedVersion: 4, collectionMethod: 'BankTransfer' });
    Object.assign(debt, { status: 'PartiallyPaid', confirmedAmount: 300000, outstandingAmount: 600000, version: 5 });
    return route.fulfill({ json: debt });
  });
  await page.route('**/graphql', route => {
    const { query } = route.request().postDataJSON();
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: { id: 'operator', role: 'Operator',
      permissions: ['debts', 'api:Payments.Collect'], email: 'operator@example.test', fullName: 'Operator' } } } });
    if (query.includes('query ReceivablesPage')) return route.fulfill({ json: { data: { receivablesPage: {
      items: [debt, ...prepayments, legacy], page: 1, pageSize: 20, totalCount: 8, totals: {} } } } });
    return route.fulfill({ json: { data: { notifications: { items: [], unreadCount: 0, totalCount: 0 }, entities: { users: { nodes: [] } } } } });
  });
  await page.goto('/debts');
  const action = page.getByRole('button', { name: 'Ghi nhận đã thu' });
  const popup = page.getByRole('dialog');
  await expect(action).toHaveCount(4);
  await action.nth(1).click();
  await expect(popup.getByText(/Thu phần chênh lệch còn thiếu/)).toBeVisible();
  await expect(popup.getByText(/INV-3/)).toBeVisible();
  await page.keyboard.press('Escape');
  await action.nth(2).click();
  await expect(popup.getByText(/INV-4/)).toBeVisible();
  await page.keyboard.press('Escape');
  await action.last().click();
  await popup.getByLabel(/Mã giao dịch ngân hàng/).fill('BANK-01');
  await popup.getByLabel(/Số tiền trên giao dịch/).fill('300000');
  await popup.getByRole('button', { name: 'Xác nhận đã thu đủ' }).click();
  await expect(popup.getByText('Số tiền phải khớp khoản cần đối soát.')).toBeVisible();
  await page.keyboard.press('Escape');
  await action.first().click();
  await popup.getByLabel(/Mã giao dịch ngân hàng/).fill('BANK-02');
  await popup.getByLabel(/Số tiền trên giao dịch/).fill('900001');
  await popup.getByRole('button', { name: 'Xác nhận số tiền đã thu' }).click();
  await expect(popup.getByText(/không vượt dư nợ của hóa đơn/)).toBeVisible();
  await popup.getByLabel(/Số tiền trên giao dịch/).fill('300000');
  await expect(popup.getByText('600.000 VND')).toBeVisible();
  await popup.getByRole('button', { name: 'Xác nhận số tiền đã thu' }).click();
  await expect(popup).toHaveCount(0);
  expect(calls).toBe(1);
});
