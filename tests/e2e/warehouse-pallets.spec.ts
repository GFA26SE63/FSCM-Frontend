import { expect, test, type Page } from '@playwright/test';

test.use({ video: 'off', ...(process.env.E2E_BROWSER_CHANNEL ? { channel: process.env.E2E_BROWSER_CHANNEL } : {}) });
const pallet = (code = 'P1', codes = ['C1', 'C2', 'C3']) => ({
  id: code, warehouseId: 'W1', code, version: 1, contentToken: `token-${code}`,
  cartons: codes.map(code => ({ code, batchId: 'B1', batchCode: 'BATCH', sku: 'SKU', status: 'Available', expirationDate: '2027-12-01' })),
});
const grants = ['warehouse-trace', 'warehouse-outbound', 'warehouse-transfers',
  ...['List', 'Detail', 'Create', 'Move', 'Label'].map(name => `api:WarehousePallets.${name}`),
  ...['PickingPallet', 'PickPallet', 'Post'].map(name => `api:WarehouseDocuments.${name}`)];

async function setup(page: Page, reason = 'Order', kind = 'Issue', permissions = grants, role = 'WarehouseKeeper', warehouseIds = ['W1']) {
  const work = { document: { id: 'D1', code: 'DOC-1', kind, reason, warehouseId: 'W1', destinationWarehouseId: reason === 'Transfer' ? 'W2' : null, sourceDocumentId: null, status: 'Open', version: 4, note: null, createdAt: '2026-12-01T00:00:00Z' },
    lines: [{ id: 'L1', sku: 'SKU', productName: 'Sản phẩm', batchCode: 'BATCH', sourceLotCode: 'BID-1', orderCode: reason === 'Order' ? 'SO-1' : null, quantity: 3, expirationDate: '2027-12-01' }], cartons: [], pallets: [] };
  const state = { failure: 0, work, documentReads: 0, calls: [] as { path: string; body: Record<string, unknown> }[], pageErrors: [] as string[] };
  page.on('pageerror', error => state.pageErrors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'pallet-test', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01', refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', async route => {
    const query = route.request().postDataJSON().query as string;
    if (query.includes('query Viewer')) return route.fulfill({ json: { data: { viewer: { id: 'keeper', fullName: 'Thủ kho', email: 'keeper@test.local', role, permissions, scope: { warehouseIds, regionIds: [], salesGroupIds: [], retailerIds: [] } } } } });
    if (query.includes('warehouseWorkReads')) state.documentReads++;
    const warehouses = [{ id: 'W1', code: 'WH1', name: 'Kho được giao', isActive: true, keepers: [] }, { id: 'W2', code: 'WH2', name: 'Kho khác', isActive: true, keepers: [] }];
    const data = query.includes('warehouseWorkReads') ? { warehouseWorkReads: [work] }
      : query.includes('factoryQrInventory') ? { factoryQrInventory: { items: [], page: 1, pageSize: 10, totalCount: 0 } }
      : query.includes('warehouseProfiles') ? { entities: { warehouseProfiles: warehouses } }
      : query.includes('WarehouseReads') ? { warehouseReads: warehouses }
      : query.includes('regionReads') ? { regionReads: [] }
      : { entities: { warehouseProfiles: warehouses, warehouses: { nodes: [], pageInfo: { hasNextPage: false } } } };
    await route.fulfill({ json: { data } });
  });
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const url = new URL(request.url()); const path = url.pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'keeper', fullName: 'Thủ kho', email: 'keeper@test.local', role, permissions, scope: { warehouseIds, regionIds: [], salesGroupIds: [], retailerIds: [] } } });
    if (request.method() === 'POST') {
      const body = request.postDataJSON(); state.calls.push({ path, body });
      if (state.failure) { const status = state.failure; state.failure = 0; return route.fulfill({ status, json: { title: 'Snapshot changed; scan again.' } }); }
      if (path === '/warehouse-pallets') return route.fulfill({ json: pallet('WPL-NEW', []) });
      if (path.endsWith('/move')) return route.fulfill({ json: pallet('P2') });
      if (path.endsWith('/pick-pallet')) return route.fulfill({ json: work });
    }
    if (path.endsWith('/picking-pallet')) return route.fulfill({ json: pallet() });
    if (path === '/warehouse-pallets/detail') return route.fulfill({ json: pallet(url.searchParams.get('code') ?? 'P1', url.searchParams.get('code') === 'P2' ? [] : ['C1', 'C2', 'C3']) });
    if (path === '/warehouse-pallets') return route.fulfill({ json: [pallet(), pallet('P2', [])].map(p => ({ ...p, cartonCount: p.cartons.length })) });
    return route.fulfill({ json: [] });
  });
  return state;
}

async function scan(page: Page, label: string, code: string) {
  const group = page.locator('.warehouse-pallet-scan').filter({ has: page.getByLabel(label, { exact: true }) });
  await group.getByLabel(label, { exact: true }).fill(code);
  await group.getByRole('button', { name: 'Đối chiếu mã', exact: true }).click();
}

for (const reason of ['Order', 'Transfer']) for (const kind of ['Picking', 'Issue']) {
  test(`${reason}/${kind}: full pallet preview requires confirmation and leaves carton scan available`, async ({ page }) => {
    const state = await setup(page, reason, kind);
    await page.goto('/warehouse-outbound/D1');
    await scan(page, 'Pallet cần lấy', 'P1');
    await expect(page.getByRole('button', { name: 'Kiểm tra & xác nhận lấy 3 thùng' })).toBeEnabled();
    expect(state.calls).toHaveLength(0);
    await page.getByRole('button', { name: 'Kiểm tra & xác nhận lấy 3 thùng' }).click();
    await page.getByRole('button', { name: 'Xác nhận lấy thùng', exact: true }).click();
    await expect.poll(() => state.calls.length).toBe(1);
    expect(state.calls[0].body).toMatchObject({ palletCode: 'P1', contentToken: 'token-P1', mode: 'Full', quantity: 3, excludedCartonCodes: [], expectedVersion: 4 });
    await expect(page.getByRole('button', { name: 'Ghi nhận thùng', exact: true })).toBeVisible();
    expect(state.pageErrors).toEqual([]);
  });
}

test('negative pick rejects duplicate/foreign retained cartons; stale response clears every scan', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/warehouse-outbound/D1'); await scan(page, 'Pallet cần lấy', 'P1');
  await page.getByRole('combobox', { name: 'Cách lấy', exact: true }).selectOption('Negative');
  await page.getByLabel('Số thùng cần lấy', { exact: true }).fill('2');
  await scan(page, 'Quét từng thùng giữ lại trên pallet', 'OTHER');
  await expect(page.getByRole('alert')).toContainText('không thuộc pallet');
  await scan(page, 'Quét từng thùng giữ lại trên pallet', 'C2');
  await scan(page, 'Quét từng thùng giữ lại trên pallet', 'C2');
  await expect(page.getByRole('alert')).toContainText('đã được quét');
  state.failure = 409;
  await page.getByRole('button', { name: 'Kiểm tra & xác nhận lấy 2 thùng' }).click();
  await page.getByRole('button', { name: 'Xác nhận lấy thùng', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Cách lấy', exact: true })).toHaveCount(0);
  await expect(page.getByText('Quét lại pallet và toàn bộ thùng giữ lại', { exact: false })).toBeVisible();
  expect(state.calls[0].body.excludedCartonCodes).toEqual(['C2']);
  await scan(page, 'Pallet cần lấy', 'P1');
  await expect(page.getByRole('combobox', { name: 'Cách lấy', exact: true })).toHaveValue('Full');
  expect(state.pageErrors).toEqual([]);
});

for (const reason of ['Order', 'Transfer']) {
  test(`${reason}: negative picking submits the exact retained identities`, async ({ page }) => {
    const state = await setup(page, reason);
    await page.goto('/warehouse-outbound/D1'); await scan(page, 'Pallet cần lấy', 'P1');
    await page.getByRole('combobox', { name: 'Cách lấy', exact: true }).selectOption('Negative');
    await page.getByLabel('Số thùng cần lấy', { exact: true }).fill('2');
    await scan(page, 'Quét từng thùng giữ lại trên pallet', 'C2');
    await page.getByRole('button', { name: 'Kiểm tra & xác nhận lấy 2 thùng' }).click();
    await expect(page.getByRole('dialog')).toContainText('Giữ lại: C2');
    await page.getByRole('button', { name: 'Xác nhận lấy thùng', exact: true }).click();
    await expect.poll(() => state.calls.length).toBe(1);
    expect(state.calls[0].body).toMatchObject({ mode: 'Negative', quantity: 2, excludedCartonCodes: ['C2'] });
    expect(state.pageErrors).toEqual([]);
  });
}

test('uncertain pick retry sends identical ID and snapshot while other scanning is locked', async ({ page }) => {
  const state = await setup(page); state.failure = 503;
  await page.goto('/warehouse-outbound/D1'); await scan(page, 'Pallet cần lấy', 'P1');
  await page.getByRole('button', { name: 'Kiểm tra & xác nhận lấy 3 thùng' }).click();
  await page.getByRole('button', { name: 'Xác nhận lấy thùng', exact: true }).click();
  await expect(page.getByLabel('Pallet cần lấy', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Thử lại yêu cầu lấy pallet', exact: true }).click();
  await expect.poll(() => state.calls.length).toBe(2);
  expect(state.calls[0]).toEqual(state.calls[1]);
  await expect(page.getByLabel('Pallet cần lấy', { exact: true })).toBeEnabled();
  expect(state.pageErrors).toEqual([]);
});

test('uncertain retry survives a background document status/version refresh', async ({ page }) => {
  await page.clock.install();
  const state = await setup(page); state.failure = 503;
  await page.goto('/warehouse-outbound/D1'); await scan(page, 'Pallet cần lấy', 'P1');
  await page.getByRole('button', { name: 'Kiểm tra & xác nhận lấy 3 thùng' }).click();
  await page.getByRole('button', { name: 'Xác nhận lấy thùng', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Thử lại yêu cầu lấy pallet', exact: true })).toBeVisible();
  state.work.document.status = 'Prepared'; state.work.document.version = 5;
  const before = state.documentReads;
  await page.clock.fastForward(16_000);
  await page.evaluate(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); });
  await expect.poll(() => state.documentReads).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Thử lại yêu cầu lấy pallet', exact: true }).click();
  await expect.poll(() => state.calls.length).toBe(2);
  expect(state.calls[0]).toEqual(state.calls[1]);
  expect(state.calls[1].body.expectedVersion).toBe(4);
  await expect(page.getByRole('button', { name: 'Thử lại yêu cầu lấy pallet', exact: true })).toHaveCount(0);
  expect(state.pageErrors).toEqual([]);
});

test('trace management scopes warehouse and confirms split/merge using two scanned snapshots', async ({ page }, testInfo) => {
  const state = await setup(page);
  await page.goto('/warehouse-trace');
  const warehouse = page.getByRole('combobox', { name: 'Kho thao tác pallet', exact: true });
  await expect(warehouse).toHaveValue('W1');
  await expect(warehouse.locator('option')).toHaveCount(2);
  await scan(page, 'Quét pallet nguồn', 'P1'); await scan(page, 'Quét pallet đích', 'P2');
  await scan(page, 'Quét từng thùng cần chuyển', 'C1');
  expect(state.calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Kiểm tra & xác nhận chuyển thùng' }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(() => state.calls.length).toBe(1);
  expect(state.calls[0].body).toMatchObject({ warehouseId: 'W1', sourceCode: 'P1', destinationCode: 'P2', sourceToken: 'token-P1', destinationToken: 'token-P2', cartonCodes: ['C1'], moveAll: false });
  await expect(page.getByLabel('Quét từng thùng cần chuyển', { exact: true })).toHaveCount(0);
  expect(state.pageErrors).toEqual([]);
  // The existing non-report shell retains a fixed sidebar. Check the panel's
  // layout breakpoints without treating the surrounding shell as a new feature.
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const columns = await page.locator('.warehouse-pallet-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(columns).toBe(width < 768 ? 1 : 2);
  }
  await page.screenshot({ path: testInfo.outputPath('pallet-management-desktop.png'), fullPage: true });
});

test('trace management creates safely after unknown outcome, moves all, and groups unassigned cartons', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/warehouse-trace');
  state.failure = 503;
  await page.getByRole('button', { name: 'Tạo pallet trống & in nhãn' }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await page.getByRole('button', { name: 'Thử lại yêu cầu pallet', exact: true }).click();
  await expect(page.getByText('WPL-NEW', { exact: true })).toBeVisible();
  expect(state.calls[0]).toEqual(state.calls[1]);
  await scan(page, 'Quét pallet nguồn', 'P1'); await scan(page, 'Quét pallet đích', 'P2');
  await page.getByRole('checkbox', { name: 'Chuyển toàn bộ 3 thùng nguồn sang đích' }).check();
  await page.getByRole('button', { name: 'Kiểm tra & xác nhận chuyển thùng' }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(() => state.calls.length).toBe(3);
  expect(state.calls[2].body).toMatchObject({ moveAll: true, cartonCodes: [] });
  await page.getByRole('checkbox', { name: 'Gom thùng chưa thuộc pallet lưu kho' }).check();
  await scan(page, 'Quét pallet đích', 'P2'); await scan(page, 'Quét từng thùng cần chuyển', 'UNASSIGNED');
  await page.getByRole('button', { name: 'Kiểm tra & xác nhận chuyển thùng' }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(() => state.calls.length).toBe(4);
  expect(state.calls[3].body).toMatchObject({ sourceCode: null, sourceToken: null, destinationCode: 'P2', cartonCodes: ['UNASSIGNED'], moveAll: false });
  expect(state.pageErrors).toEqual([]);
});

test('missing pallet permissions hide new actions', async ({ page }) => {
  await setup(page, 'Order', 'Issue', ['warehouse-trace', 'warehouse-outbound', 'api:WarehouseDocuments.Post']);
  await page.goto('/warehouse-outbound/D1');
  await expect(page.getByRole('heading', { name: 'Quét thùng xuất kho' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Soạn hàng theo pallet' })).toHaveCount(0);
  await page.goto('/warehouse-trace');
  await expect(page.getByRole('combobox', { name: 'Kho thao tác pallet', exact: true })).toHaveCount(0);
});

test('an Operator explicitly delegated pallet permissions can select any warehouse', async ({ page }) => {
  await setup(page, 'Order', 'Issue', grants, 'Operator', []);
  await page.goto('/warehouse-trace');
  const warehouse = page.getByRole('combobox', { name: 'Kho thao tác pallet', exact: true });
  await expect(warehouse.locator('option')).toHaveCount(3);
  await warehouse.selectOption('W2');
  await expect(page.getByLabel('Quét pallet nguồn', { exact: true })).toBeVisible();
  await expect(warehouse).toHaveValue('W2');
});

for (const screen of ['warehouse-trace', 'inventory']) {
  test(`${screen}: carton history stays visible and keyboard focus stays in the shared popup`, async ({ page }) => {
    await setup(page, 'Order', 'Issue', [...grants, 'inventory'], screen === 'inventory' ? 'Admin' : 'WarehouseKeeper');
    const carton = {
      cartonCode: 'CID-01', productionBatchCode: 'BID-01', stockBatchId: 'S1', stockBatchCode: 'KHO-01',
      warehouseId: 'W1', warehouseCode: 'WH1', warehouseName: 'Kho được giao',
      sku: 'SKU01', productName: 'Sản phẩm', unitsPerCarton: 12, status: 'Available', syncAttempts: 1,
      productionDate: '2026-12-01', expirationDate: '2027-01-01', receivedAt: '2026-12-01T00:00:00Z',
    };
    await page.route('**/graphql', async route => {
      const query = route.request().postDataJSON().query as string;
      if (query.includes('factoryQrInventory')) return route.fulfill({ json: { data: {
        factoryQrInventory: { items: [carton], page: 1, pageSize: 10, totalCount: 1 },
      } } });
      if (query.includes('qrLabelRead')) return route.fulfill({ json: { data: {
        qrLabelRead: { label: carton, events: [{ eventType: 'Received', warehouseCode: 'WH1', fromStatus: 'InTransit',
          toStatus: 'Available', occurredAt: carton.receivedAt, referenceCode: 'PNK-01' }] },
      } } });
      if (query.includes('factoryTrace(')) return route.fulfill({ json: { data: {
        factoryTrace: { sku: carton.sku, batch: { ...carton, code: 'BID-01' }, carton: { code: 'CID-01' },
          units: [], history: [], currentStock: [{ warehouseId: 'W1', cartonId: 'CID-01', status: 'Available' }] },
      } } });
      return route.fallback();
    });
    await page.setViewportSize({ width: 390, height: 680 });
    await page.goto('/' + screen);
    const trigger = screen === 'inventory' ? page.locator('.inventory-code') : page.locator('tr.clickable').filter({ hasText: 'CID-01' });
    await trigger.press('Enter');
    const popup = page.getByRole('dialog', { name: /Chi tiết thùng · CID-01/ });
    await expect(popup).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Đóng', exact: true })).toHaveCount(1);
    await expect(popup.getByText('WH1 · Nhập kho', { exact: true })).toBeVisible();
    await expect(popup.getByRole('cell', { name: 'WH1 · Kho được giao', exact: true })).toBeVisible();
    expect(await popup.locator('.tbl-wrap').first().evaluate(el => el.clientHeight)).toBeGreaterThan(30);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(popup.getByRole('button', { name: 'Đóng', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}
