import { expect, test, type Page } from '@playwright/test';
import type { Stocktake } from '../../src/features/stocktakes/types';

test.use({ video: 'off', ...(process.env.E2E_BROWSER_CHANNEL ? { channel: process.env.E2E_BROWSER_CHANNEL } : {}) });
const operations = ['List', 'Warehouses', 'Candidates', 'Get', 'Create', 'SaveCounts', 'Submit', 'Refresh', 'Cancel'];
const fixture = (): Stocktake => ({
  id: 'st-1', code: 'KK-001', warehouseId: 'wh-1', warehouseName: 'Kho được giao', status: 'Draft', version: 1,
  createdByUserId: 'keeper', createdByName: 'Thủ kho', createdAt: '2026-11-29T01:00:00Z', snapshotAt: '2026-11-29T01:00:00Z',
  submittedAt: null, reviewedAt: null, reviewedByName: null, note: 'Đếm cuối tháng', reviewNote: null,
  lineCount: 2, differenceCount: 0, lines: [
    { id: 'legacy', batchId: 'b-1', batchCode: 'LEGACY-01', sku: 'SKU-01', productName: 'Sữa hộp', expirationDate: '2027-11-29',
      systemQuantity: 2, reservedQuantity: 0, lockedQuantity: 0, actualQuantity: null, difference: null,
      reason: null, qrTracked: false, stale: false, labels: [] },
    { id: 'qr', batchId: 'b-2', batchCode: 'QR-01', sku: 'SKU-02', productName: 'Nước ngọt', expirationDate: '2027-11-29',
      systemQuantity: 2, reservedQuantity: 1, lockedQuantity: 0, actualQuantity: null, difference: null,
      reason: null, qrTracked: true, stale: false, labels: [
        { id: 'q-1', qrCode: 'CARTON-01', quantity: 1, status: 'Picked', counted: false, recoverable: false },
        { id: 'q-2', qrCode: 'CARTON-02', quantity: 1, status: 'Available', counted: false, recoverable: false },
      ] },
  ],
});

async function setup(page: Page, role = 'WarehouseKeeper', initialStatus: Stocktake['status'] = 'Draft', grants = operations) {
  const document = fixture(); document.status = initialStatus;
  type RequestBody = { operationId?: string; batchIds?: string[]; expectedVersion?: number; note?: string;
    lines: { lineId: string; actualQuantity: number | null; reason: string | null; countedLabelIds: string[] }[] };
  const calls: { method: string; path: string; body: RequestBody }[] = [];
  const state = { document, calls, conflict: false, failCreate: false, createStatus: 503 };
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'stocktakes-session', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const url = new URL(request.url()); const path = url.pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ json: {
      id: 'keeper', email: 'stocktake@test.local', fullName: 'Thủ kho', role,
      permissions: ['stocktakes', ...grants.map(value => `api:Stocktakes.${value}`)],
    } });
    if (!path.includes('/stocktakes')) return route.fulfill({ json: [] });
    const body = request.postDataJSON();
    calls.push({ method: request.method(), path, body });
    if (path.endsWith('/warehouses')) return route.fulfill({ json: [{ id: 'wh-1', code: 'WH01', name: 'Kho được giao' }] });
    if (path.endsWith('/candidates')) {
      expect(url.searchParams.get('warehouseId')).toBe('wh-1');
      return route.fulfill({ json: document.lines.map(line => ({ ...line, physicalQuantity: line.systemQuantity })) });
    }
    if (request.method() === 'GET') {
      return route.fulfill({ json: path.endsWith('/st-1') ? document : { items: [document], totalCount: 1, page: 1, pageSize: 10 } });
    }
    if (state.conflict) {
      state.conflict = false;
      document.lines[0].stale = true;
      return route.fulfill({ status: 409, json: { title: 'Tồn kho đã thay đổi. Cần làm mới và kiểm đếm lại.' } });
    }
    if (request.method() === 'POST' && path.endsWith('/stocktakes')) {
      if (state.failCreate) { state.failCreate = false; return route.fulfill({ status: state.createStatus, json: { title: 'Tạm thời không kết nối được' } }); }
      return route.fulfill({ json: document });
    }
    if (path.endsWith('/counts')) {
      for (const input of body.lines) {
        const line = document.lines.find(item => item.id === input.lineId)!;
        line.actualQuantity = input.actualQuantity;
        line.reason = input.reason;
        line.labels.forEach(label => { label.counted = input.countedLabelIds.includes(label.id); });
      }
    }
    if (path.endsWith('/submit')) document.status = 'Submitted';
    if (path.endsWith('/approve')) document.status = 'Approved';
    if (path.endsWith('/reject')) { document.status = 'Rejected'; document.reviewNote = body.note; }
    if (path.endsWith('/cancel')) document.status = 'Cancelled';
    if (path.endsWith('/refresh')) {
      document.status = 'Draft';
      document.lines.forEach(line => { line.actualQuantity = null; line.reason = null; line.stale = false; line.labels.forEach(label => { label.counted = false; }); });
    }
    document.version++;
    return route.fulfill({ json: document });
  });
  await page.goto('/stocktakes');
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).waitFor();
  return state;
}

test('keeper creates with scoped warehouse batches and retries the same creation operation', async ({ page }) => {
  const state = await setup(page); state.failCreate = true;
  await page.getByRole('button', { name: 'Tạo phiếu kiểm kê', exact: true }).click();
  await page.getByLabel('Kho kiểm kê', { exact: true }).selectOption('wh-1');
  await page.getByRole('checkbox', { name: /LEGACY-01/ }).check();
  await page.getByRole('button', { name: 'Tạo phiếu', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Tạm thời không kết nối');
  await page.getByRole('button', { name: 'Thử tạo lại', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('KK-001');
  const creates = state.calls.filter(call => call.method === 'POST' && call.path.endsWith('/stocktakes'));
  expect(creates).toHaveLength(2);
  expect(creates[0].body).toEqual(creates[1].body);
  expect(creates[0].body.batchIds).toEqual(['b-1']);
  expect(creates[0].body.operationId).toMatch(/^[a-f0-9-]{36}$/);
});

test('keeper saves incomplete counts then scans distinct labels and submits using the newly saved version', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(0);
  await page.getByLabel('Thực đếm LEGACY-01').fill('0');
  await page.getByLabel('Lý do chênh lệch LEGACY-01').fill('Không còn hàng');
  await page.getByRole('button', { name: 'Lưu kiểm đếm', exact: true }).click();
  await expect.poll(() => state.calls.filter(call => call.path.endsWith('/counts')).length).toBe(1);
  expect(state.calls.find(call => call.path.endsWith('/counts'))!.body.lines).toEqual([
    { lineId: 'legacy', actualQuantity: 0, reason: 'Không còn hàng', countedLabelIds: [] },
    { lineId: 'qr', actualQuantity: null, reason: null, countedLabelIds: [] },
  ]);
  await page.getByLabel('Mã QR thùng', { exact: true }).fill('CARTON-01');
  await page.getByRole('button', { name: 'Ghi nhận QR', exact: true }).click();
  await page.getByLabel('Mã QR thùng', { exact: true }).fill('CARTON-01');
  await page.getByRole('button', { name: 'Ghi nhận QR', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('đã được kiểm đếm');
  await page.getByRole('checkbox', { name: /CARTON-02/ }).check();
  await page.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận gửi duyệt', exact: true }).click();
  await expect(page.getByRole('dialog').first()).toContainText('Chờ duyệt');
  const writes = state.calls.filter(call => call.method !== 'GET');
  expect(writes.map(call => call.path.split('/').at(-1))).toEqual(['counts', 'counts', 'submit']);
  expect(writes[1].body.lines[1]).toEqual({ lineId: 'qr', actualQuantity: 2, reason: null, countedLabelIds: ['q-1', 'q-2'] });
  expect(writes[2].body.expectedVersion).toBe(3);
  expect(page.url()).toContain('/stocktakes');
});

test('conflict prevents further writes until reload; refresh clears all counts before recount', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await page.getByLabel('Thực đếm LEGACY-01').fill('2');
  state.conflict = true;
  await page.getByRole('button', { name: 'Lưu kiểm đếm', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Tồn kho đã thay đổi');
  await expect(page.getByRole('button', { name: 'Lưu kiểm đếm', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Tải lại phiếu', exact: true }).click();
  await page.getByRole('button', { name: 'Làm mới và kiểm đếm lại', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('xóa toàn bộ');
  await page.getByRole('button', { name: 'Xác nhận kiểm đếm lại', exact: true }).click();
  await expect(page.getByLabel('Thực đếm LEGACY-01')).toHaveValue('');
  await expect(page.getByRole('checkbox', { name: /CARTON-01/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Hủy phiếu', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận hủy phiếu', exact: true }).click();
  await expect(page.getByRole('dialog').first()).toContainText('Đã hủy');
});

test('Admin rejects with mandatory reason', async ({ page }) => {
  await setup(page, 'Admin', 'Submitted');
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xác nhận từ chối', exact: true })).toBeDisabled();
  await page.getByLabel('Lý do từ chối', { exact: true }).fill('Kiểm đếm chưa đúng');
  await page.getByRole('button', { name: 'Xác nhận từ chối', exact: true }).click();
  await expect(page.getByRole('dialog').first()).toContainText('Kiểm đếm chưa đúng');
  await expect(page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(0);
});

test('Admin approves once and terminal document exposes no inventory actions', async ({ page }) => {
  const state = await setup(page, 'Admin', 'Submitted');
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await page.getByRole('button', { name: 'Phê duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận phê duyệt', exact: true }).click();
  await expect(page.getByRole('dialog').first()).toContainText('Đã duyệt');
  expect(state.calls.filter(call => call.path.endsWith('/approve'))).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Làm mới và kiểm đếm lại', exact: true })).toHaveCount(0);
});

test('client validation prevents incomplete submission and requires discrepancy reasons; QR zero is intentional', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận gửi duyệt', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('chưa kiểm đếm');
  expect(state.calls.filter(call => call.method !== 'GET')).toHaveLength(0);
  await page.getByLabel('Thực đếm LEGACY-01').fill('0');
  await page.getByRole('button', { name: 'Lưu kiểm đếm', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('lý do chênh lệch');
  expect(state.calls.filter(call => call.method !== 'GET')).toHaveLength(0);
  await page.getByLabel('Lý do chênh lệch LEGACY-01').fill('Không còn hàng');
  await page.getByRole('checkbox', { name: 'Xác nhận kiểm đếm QR-01 (kể cả 0 thùng)', exact: true }).check();
  await page.getByLabel('Lý do chênh lệch QR-01').fill('Không tìm thấy thùng');
  await page.getByRole('button', { name: 'Lưu kiểm đếm', exact: true }).click();
  await expect.poll(() => state.calls.filter(call => call.path.endsWith('/counts')).length).toBe(1);
  expect(state.calls.find(call => call.path.endsWith('/counts'))!.body.lines[1]).toEqual({
    lineId: 'qr', actualQuantity: 0, reason: 'Không tìm thấy thùng', countedLabelIds: [],
  });
});

test('creation validation errors allow correcting the request without locking the form forever', async ({ page }) => {
  const state = await setup(page); state.failCreate = true; state.createStatus = 400;
  await page.getByRole('button', { name: 'Tạo phiếu kiểm kê', exact: true }).click();
  await page.getByLabel('Kho kiểm kê', { exact: true }).selectOption('wh-1');
  await page.getByRole('checkbox', { name: /LEGACY-01/ }).check();
  await page.getByRole('button', { name: 'Tạo phiếu', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Tạm thời không kết nối');
  await expect(page.getByLabel('Kho kiểm kê', { exact: true })).toBeEnabled();
});

test('count popup stays within desktop and mobile viewports with reachable actions', async ({ page }, testInfo) => {
  await setup(page);
  await page.screenshot({ path: testInfo.outputPath('desktop-list.png') });
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await expect(page.getByLabel('Thực đếm LEGACY-01')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('desktop-detail.png') });
  await page.getByLabel('Thực đếm LEGACY-01').fill('2');
  await page.getByRole('checkbox', { name: /CARTON-01/ }).check();
  await page.getByLabel('Lý do chênh lệch QR-01').fill('Thiếu 1 thùng khi kiểm kê');
  await page.getByRole('region', { name: 'Lô QR-01', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('desktop-qr-detail.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await expect(page.getByRole('button', { name: 'Gửi duyệt', exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('mobile-legacy-detail.png') });
  await page.getByRole('region', { name: 'Lô QR-01', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('mobile-detail.png') });
});

test('Submit-only delegate submits saved counts without issuing a SaveCounts request', async ({ page }) => {
  const state = await setup(page, 'WarehouseKeeper', 'Draft', ['List', 'Warehouses', 'Get', 'Submit']);
  state.document.lines.forEach(line => { line.actualQuantity = 2; line.labels.forEach(label => { label.counted = true; }); });
  await page.getByRole('button', { name: 'Xem KK-001', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lưu kiểm đếm', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận gửi duyệt', exact: true }).click();
  await expect(page.getByRole('dialog').first()).toContainText('Chờ duyệt');
  expect(state.calls.filter(call => call.method !== 'GET').map(call => call.path)).toEqual(['/api/v1/stocktakes/st-1/submit']);
});
