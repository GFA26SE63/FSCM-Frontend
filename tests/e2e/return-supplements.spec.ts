import { expect, test, type Page } from '@playwright/test';

test.use({ video: 'off', locale: 'vi-VN' });

const reason = 'Khách hẹn trả sau';
const carton = (qrCode: string, disposition: string | null, posted: boolean) => ({
  qrCode, quantity: 1, inspectedQuantity: disposition ? 1 : null, disposition, posted, note: null, location: null,
});
const base = { warehouseId: 'wh', collectionRetryAt: null, postedAt: null, original: null, supplements: [] as object[] };

/** One return of four cartons, two already received; writes move it forward like the Backend does. */
async function mockWarehouse(page: Page, operations: string[], role = 'Admin', request: object = {}) {
  const writes: { path: string; body: unknown }[] = [];
  let closure: object | null = null;
  let extra: Record<string, unknown> | undefined;
  const receipts = () => {
    const posted = extra?.status === 'Posted';
    return [{ ...base, id: 'original', code: 'PNK-TRA-1', sourceKind: 'Claim', sourceId: 'claim', closure, status: closure ? 'Posted' : 'AwaitingSupplement', version: posted ? 4 : 3,
      expectedQuantity: 4, receivedQuantity: posted ? 3 : 2, createdAt: '2026-12-20T01:00:00Z', firstPostedAt: '2026-12-20T02:00:00Z',
      discrepancyReason: reason, cartons: [carton('C1', 'Accepted', true), carton('C2', 'Accepted', true)],
      supplements: extra ? [{ receiptId: 'extra', code: extra.code, number: 1, status: extra.status, receivedQuantity: extra.receivedQuantity,
        discrepancyReason: reason, postedAt: extra.postedAt }] : [] }, ...(extra ? [extra] : [])];
  };
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'returns', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => route.fulfill({ json: { data: {
    viewer: { id: 'test', email: 'test@test.local', fullName: 'Nguyễn An', role,
      permissions: ['warehouse-inbound', 'complaints', 'api:WarehouseDocuments.ListReturns', 'api:WarehouseDocuments.InspectReturn',
        'api:WarehouseDocuments.PostReturn', ...operations] },
    receivingReasonOptions: { quarantineReasons: [], quarantineLocations: [],
      discrepancyReasons: [{ label: 'Thất lạc', enabled: true }, { label: reason, enabled: true }] },
    warehouseReturnReads: receipts(),
    disposalReasonOptions: [],
    entities: { warehouseReads: [{ id: 'wh', code: 'KV', name: 'Kho miền Nam' }],
      complaintReads: [{ id: 'claim', code: 'KN-1', requestType: 'Return', issueType: 'Return', orderCode: 'SO-1', retailerName: 'Đại lý',
        retailerCode: 'DL-1', productName: 'Sữa', sku: 'SKU-1', requestedQuantity: 4, approvedQuantity: 4, adjustmentAmount: 100000,
        createdAt: '2026-12-19T00:00:00Z', status: 'Approved', resolutionType: 'Replacement', replacementStatus: 'Approved',
        warehouseReceiptRequired: true, warehouseReturnId: 'original', warehouseReturnCode: 'PNK-TRA-1',
        warehouseReturnStatus: 'AwaitingSupplement', warehouseReturnReceivedQuantity: 2, warehouseReturnVersion: 3, ...request }] },
    complaintEvidenceReads: [],
  } } }));
  await page.route('**/api/v1/warehouse-documents/returns/**', route => {
    const path = new URL(route.request().url()).pathname.split('/returns/')[1];
    if (path.endsWith('/collection-photo')) return route.fulfill({ json: { url: null } });
    writes.push({ path, body: route.request().postDataJSON() });
    if (path.endsWith('/close-collection')) {
      closure = { evidence: null, ...route.request().postDataJSON(), closedAt: '2026-12-28T03:00:00Z' };
      return route.fulfill({ json: receipts()[0] });
    }
    if (path.endsWith('/supplements')) extra ??= { ...base, id: 'extra', code: 'PNK-TRA-1-BS1', sourceKind: 'ClaimSupplement', status: 'Open',
      version: 1, expectedQuantity: 2, receivedQuantity: 0, createdAt: '2026-12-28T01:00:00Z',
      original: { receiptId: 'original', code: 'PNK-TRA-1', claimId: 'claim', number: 1 },
      cartons: [carton('C3', null, false), carton('C4', null, false)] };
    else if (path.endsWith('/inspect')) extra = { ...extra, version: 2, cartons: [carton('C3', 'Accepted', false), carton('C4', null, false)] };
    else extra = { ...extra, version: 3, status: 'Posted', receivedQuantity: 1, postedAt: '2026-12-28T02:00:00Z',
      cartons: [carton('C3', 'Accepted', true), carton('C4', 'Missing', false)] };
    return route.fulfill({ json: extra });
  });
  return writes;
}

const openSupplement = 'api:WarehouseDocuments.OpenReturnSupplement';

for (const width of [375, 1280]) {
  test(`receives missing cartons on a supplement linked to its original receipt at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const writes = await mockWarehouse(page, [openSupplement]);
    await page.goto('/warehouse-inbound/original?source=Return&tab=todo');
    await expect(page.getByText('2/4 thùng', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Quét hoặc nhập tem')).toHaveCount(0);
    await page.getByRole('button', { name: 'Nhận bổ sung hàng thu hồi' }).click();

    const dialog = page.getByRole('dialog', { name: 'Nhận bổ sung hàng thu hồi' });
    await expect(dialog.getByText('Bổ sung lần 1 cho phiếu gốc PNK-TRA-1')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Ghi sổ phiếu bổ sung (0 thùng)' })).toBeDisabled();
    await dialog.getByLabel('Quét hoặc nhập tem').fill('C3');
    await dialog.getByRole('button', { name: 'Lưu tem' }).click();
    await expect(dialog.getByLabel('Lý do vẫn còn thiếu')).toHaveValue(reason);
    await expect(dialog.locator('input[type="datetime-local"]')).toHaveCount(0);
    if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/supplement-${width}.png` });
    await dialog.getByRole('button', { name: 'Ghi sổ phiếu bổ sung (1 thùng)' }).click();
    await expect(dialog).toBeHidden();

    expect(writes[0]).toEqual({ path: 'original/supplements', body: { expectedVersion: 3 } });
    expect(writes[2]).toEqual({ path: 'extra/post', body: { expectedVersion: 2, discrepancyReason: reason } });
    // The original keeps its own numbers and cartons.
    await expect(page.getByText('Còn 1 thùng chờ nhận bổ sung.', { exact: false })).toBeVisible();
    await expect(page.getByText('2/4 thùng', { exact: true })).toBeVisible();
    await expect(page.getByText('C3', { exact: true })).toHaveCount(0);
    const history = page.getByRole('row').filter({ hasText: 'Bổ sung lần 1' });
    await expect(history).toContainText('28/12/2026');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy();
    if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/original-${width}.png`, fullPage: true });

    await history.getByRole('link', { name: 'PNK-TRA-1-BS1' }).click();
    await expect(page.getByText('Phiếu nhận bổ sung · PNK-TRA-1-BS1')).toBeVisible();
    await expect(page.getByText('1/2 thùng', { exact: true })).toBeVisible();
    await expect(page.getByText('C3', { exact: true })).toBeVisible();
    if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/child-${width}.png`, fullPage: true });
    await page.getByRole('link', { name: 'PNK-TRA-1', exact: true }).click();
    await expect(page.getByText('Thu hồi và nhận bổ sung')).toBeVisible();
  });
}

test('the supplement action needs its permission', async ({ page }) => {
  await mockWarehouse(page, [], 'WarehouseKeeper');
  await page.goto('/warehouse-inbound/original?source=Return&tab=todo');
  await expect(page.getByText('Thu hồi và nhận bổ sung')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhận bổ sung hàng thu hồi' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chốt thu hồi' })).toHaveCount(0);
});

test('the request shows how much was collected and why the replacement waits', async ({ page }) => {
  await mockWarehouse(page, [openSupplement]);
  await page.goto('/complaints/KN-1');
  await page.getByRole('tab', { name: 'Thu hồi & nhập trả' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Thu hồi & nhập trả' });
  await expect(panel.getByText('Còn thiếu hàng, chờ kho nhận bổ sung')).toBeVisible();
  await expect(panel.getByRole('link', { name: 'PNK-TRA-1' })).toHaveAttribute('href', '/warehouse-inbound/original?source=Return&tab=todo');
  if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/request.png`, fullPage: true });
  await page.getByRole('tab', { name: 'Giao bù / đổi' }).click();
  await expect(page.getByText('Chờ thu hồi đủ hoặc chốt thu hồi. Chưa thể soạn hàng đổi.')).toBeVisible();
});

for (const width of [375, 1280]) {
  test(`an administrator closes a short exchange for the full quantity at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const writes = await mockWarehouse(page, [openSupplement]);
    await page.goto('/warehouse-inbound/original?source=Return&tab=todo');
    await page.getByRole('button', { name: 'Chốt thu hồi' }).click();
    const dialog = page.getByRole('dialog', { name: 'Chốt thu hồi' });
    await expect(dialog.getByRole('radio', { name: 'Đổi đủ 4 thùng' })).toBeChecked();
    await expect(dialog.getByLabel(/Bằng chứng/)).toHaveCount(0);
    const confirm = dialog.getByRole('button', { name: 'Xác nhận chốt' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Lý do chốt').fill('Thất lạc khi vận chuyển');
    if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/close-${width}.png` });
    await confirm.click();
    await expect(dialog).toBeHidden();
    expect(writes).toEqual([{ path: 'original/close-collection',
      body: { expectedVersion: 3, decision: 'ApprovedQuantity', reason: 'Thất lạc khi vận chuyển' } }]);
    await expect(page.getByText('Xử lý theo đủ 4 thùng được duyệt.')).toBeVisible();
    await expect(page.getByText('Đã chốt thu hồi, thiếu 2 thùng')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nhận bổ sung hàng thu hồi' })).toHaveCount(0);
    if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/closed-${width}.png`, fullPage: true });
  });
}

test('money needs an explicit cause, and paying for uncollected goods needs evidence', async ({ page }) => {
  const writes = await mockWarehouse(page, [openSupplement], 'Admin',
    { resolutionType: 'FinancialAdjustment', replacementStatus: null, approvedSettlementMethod: 'DebtOffset' });
  await page.goto('/complaints/KN-1');
  await page.getByRole('tab', { name: 'Thu hồi & nhập trả' }).click();
  await page.getByRole('button', { name: 'Chốt thu hồi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Chốt thu hồi' });
  const lost = dialog.getByRole('radio', { name: /thất lạc sau đó: tính tiền 4 thùng, 100.000 VND/ });
  const kept = dialog.getByRole('radio', { name: /Khách không trả phần còn lại: tính tiền 2 thùng, khoảng 50.000 VND/ });
  await expect(lost).not.toBeChecked();
  await expect(kept).not.toBeChecked();
  const confirm = dialog.getByRole('button', { name: 'Xác nhận chốt' });
  await dialog.getByLabel('Lý do chốt').fill('Đã đối chiếu biên bản');
  await expect(confirm).toBeDisabled();
  await kept.check();
  await expect(confirm).toBeEnabled();
  await lost.check();
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Bằng chứng khách đã giao đủ').fill('BBBG-01');
  if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/close-money.png` });
  await confirm.click();
  await expect(dialog).toBeHidden();
  expect(writes[0].body).toEqual({ expectedVersion: 3, decision: 'ApprovedQuantity', reason: 'Đã đối chiếu biên bản', evidence: 'BBBG-01' });
});

test('exchanging goods that never came back needs evidence', async ({ page }) => {
  await mockWarehouse(page, [], 'Admin', { warehouseReturnReceivedQuantity: 0 });
  await page.goto('/complaints/KN-1');
  await page.getByRole('tab', { name: 'Thu hồi & nhập trả' }).click();
  await page.getByRole('button', { name: 'Chốt thu hồi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Chốt thu hồi' });
  await dialog.getByLabel('Lý do chốt').fill('Hàng hỏng, đã hủy tại cửa hàng');
  await expect(dialog.getByRole('button', { name: 'Xác nhận chốt' })).toBeDisabled();
  await dialog.getByRole('radio', { name: 'Không đổi và đóng hồ sơ, vì khách không trả hàng' }).check();
  await expect(dialog.getByRole('button', { name: 'Xác nhận chốt' })).toBeEnabled();
});

test('the lists show each receipt on its own and link both ways', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockWarehouse(page, [openSupplement]);
  const cell = (disposition: string, qrCode: string) => ({ ...carton(qrCode, disposition, true), location: 'Khu cách ly' });
  const complete = [
    { ...base, id: 'original', code: 'PNK-TRA-1', sourceKind: 'Claim', sourceId: 'claim', closure: null, status: 'Posted', version: 4,
      expectedQuantity: 2, receivedQuantity: 2, createdAt: '2026-12-28T01:00:00Z', firstPostedAt: '2026-12-28T02:00:00Z', postedAt: '2026-12-28T03:00:00Z',
      discrepancyReason: reason, cartons: [cell('Quarantined', 'C1')],
      supplements: [{ receiptId: 'extra', code: 'PNK-TRA-2', number: 1, status: 'Posted', receivedQuantity: 1, discrepancyReason: null, postedAt: '2026-12-28T03:00:00Z' }] },
    { ...base, id: 'extra', code: 'PNK-TRA-2', sourceKind: 'ClaimSupplement', sourceId: 'link', closure: null, status: 'Posted', version: 3,
      expectedQuantity: 1, receivedQuantity: 1, createdAt: '2026-12-28T02:30:00Z', firstPostedAt: '2026-12-28T03:00:00Z', postedAt: '2026-12-28T03:00:00Z',
      original: { receiptId: 'original', code: 'PNK-TRA-1', claimId: 'claim', number: 1 }, cartons: [cell('Quarantined', 'C2')] },
  ];
  await page.route('**/graphql', async route => {
    if (!route.request().postData()?.includes('warehouseReturnReads')) return route.fallback();
    return route.fulfill({ json: { data: { warehouseReturnReads: complete } } });
  });
  await page.goto('/warehouse-inbound?source=Return&tab=history');
  const numbers = async (source: RegExp) => (await page.locator('tbody tr').filter({ hasText: source }).getByRole('cell').allInnerTexts()).slice(3, 7);
  await expect(page.locator('tbody tr').filter({ hasText: /Trả hoặc thu hồi/ })).toBeVisible();
  expect(await numbers(/Trả hoặc thu hồi/)).toEqual(['2', '1', '1', '1']);
  expect(await numbers(/Bổ sung lần 1 cho/)).toEqual(['1', '1', '0', '1']);
  await expect(page.locator('tbody tr').filter({ hasText: /Trả hoặc thu hồi/ })).toContainText('09:00 28/12/2026');
  if (process.env.E2E_CAPTURE_RETURNS) await page.screenshot({ path: `${process.env.E2E_CAPTURE_RETURNS}/list.png` });
  await page.locator('tbody tr').filter({ hasText: /Trả hoặc thu hồi/ }).getByRole('link', { name: 'PNK-TRA-2' }).click();
  await expect(page.getByText('Phiếu nhận bổ sung · PNK-TRA-2')).toBeVisible();
  await expect(page.getByText('1/1 thùng', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'PNK-TRA-1', exact: true }).click();
  await expect(page.getByText('1/2 thùng', { exact: true })).toBeVisible();
  await expect(page.getByText(reason)).toBeVisible();
});
