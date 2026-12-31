import { expect, test } from '@playwright/test';
import type { ReturnReasonConfig } from '../../src/features/config/types';

test.use({ video: 'off', locale: 'vi-VN' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'config', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => route.fulfill({ json: { data: {
    viewer: { id: 'test', email: 'test@test.local', fullName: 'Nguyễn An', role: 'Admin', permissions: ['config', 'complaints'] },
    businessConfigurations: [], currentTransitTable: { bands: [] }, transitTableHistory: [],
    deliverySchedule: { dispatchSlotsLocalTime: [], preparationMinutes: 1, bufferMinutes: 1 },
    receivingReasonSettingsRead: { quarantineReasons: [], quarantineLocations: [], discrepancyReasons: [{ label: 'Nhà máy giao thiếu', enabled: true }],
      returnDiscrepancyReasons: [{ label: 'Nhà bán lẻ chưa bàn giao đủ', enabled: true }] },
    inventoryLockReasonOptions: [], disposalReasonSettings: [], replenishmentReasonSettings: [],
    entities: { complaintReads: [{ id: 'id', code: 'KN-1', requestType: 'Return', issueType: 'Return',
      orderCode: 'SO-1', retailerName: 'Đại lý', retailerCode: 'DL-1', productName: 'Sữa', sku: 'SKU-1',
      requestedQuantity: 1, expectedQuantity: 3, actualQuantity: 2, adjustmentAmount: 100000, createdAt: '2026-12-22T00:00:00Z',
      reasonName: 'Rách nhãn', requestedHandlingName: 'Đổi thùng mới', requestedHandling: 'Replacement',
      orderPaymentMethod: 'Prepaid', settlementMethod: 'CashRefund', status: 'Open' }] },
    complaintEvidenceReads: [],
  } } }));
});

test('a requested replacement is visible when reviewing a prepaid return', async ({ page }) => {
  const read = page.waitForRequest(request => request.url().endsWith('/graphql') && request.postData()?.includes('query ComplaintReads') === true);
  await page.goto('/complaints/KN-1');
  expect((await read).postData()).toContain('requestedHandlingName');
  await expect(page.getByText('Rách nhãn')).toBeVisible();
  await expect(page.getByText('Đổi thùng mới')).toBeVisible();
  await expect(page.getByText('Chưa duyệt')).toBeVisible();
  await page.getByRole('button', { name: 'Xử lý', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Rách nhãn')).toBeVisible();
  await expect(dialog.getByText('Đổi thùng mới')).toBeVisible();
});

test('admin edits the reason tree and handles stale versions without overwriting a newer configuration', async ({ page }) => {
  let current: ReturnReasonConfig = { version: 2, reasons: [{
    code: 'Shortage', name: 'Thiếu hàng', requestType: 'Complaint', issueType: 'Shortage', isActive: true,
    options: [{ code: 'Replacement', name: 'Giao bù hàng' }, { code: 'DebtOffset', name: 'Cấn trừ công nợ' }],
  }] };
  const saves: ReturnReasonConfig[] = [];
  await page.route('**/api/v1/complaints/reasons/config', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: current });
    const draft = route.request().postDataJSON();
    saves.push(draft);
    if (draft.version !== current.version) return route.fulfill({ status: 409, json: { code: 'complaint_reasons_changed' } });
    current = { ...draft, version: current.version + 1 };
    return route.fulfill({ json: current });
  });
  await page.goto('/config');
  await page.getByRole('tab', { name: 'Xử lý hàng' }).click();
  await page.getByRole('tab', { name: 'Lý do hoàn hàng' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Lý do hoàn hàng' });
  const save = panel.getByRole('button', { name: 'Lưu', exact: true });
  await expect(save).toBeDisabled();
  await panel.getByRole('switch', { name: 'Áp dụng lý do Thiếu hàng' }).click();
  await panel.getByRole('button', { name: 'Thêm lý do' }).click();
  await panel.getByLabel('Lý do', { exact: true }).last().fill('Rách nhãn');
  const row = panel.getByRole('region', { name: 'Rách nhãn' });
  await row.getByLabel('Nhóm yêu cầu').selectOption({ label: 'Trả hàng' });
  await save.click();
  await expect(row.getByRole('alert')).toContainText('Chọn ít nhất một hình thức xử lý');
  expect(saves).toHaveLength(0);
  await row.getByRole('checkbox', { name: /Đổi hàng/ }).check();
  await row.getByLabel('Tên hiển thị của Đổi hàng').fill(' Đổi thùng mới ');
  await row.getByRole('checkbox', { name: /Đổi hàng/ }).uncheck();
  await row.getByRole('checkbox', { name: /Đổi hàng/ }).check();
  await row.getByRole('checkbox', { name: /Hoàn tiền/ }).check();
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  }
  await save.click();
  await expect(save).toBeDisabled();
  expect(saves[0].version).toBe(2);
  expect(saves[0].reasons[0].isActive).toBe(false);
  expect(saves[0].reasons[1]).toEqual({
    code: expect.stringMatching(/^[a-zA-Z0-9_-]{1,64}$/), requestType: 'Return', issueType: 'Return', name: 'Rách nhãn', isActive: true,
    options: [{ code: 'Replacement', name: 'Đổi thùng mới' }, { code: 'CashRefund', name: 'Hoàn tiền' }],
  });
  await expect(row.getByLabel('Tên hiển thị của Đổi hàng')).toHaveValue('Đổi thùng mới');
  if (process.env.E2E_CAPTURE_REASONS === '1') {
    await page.mouse.move(0, 0);
    await page.screenshot({ path: 'test-results/return-reasons.png', fullPage: true });
  }
  await row.getByRole('switch').click();
  current = { ...current, version: 4 };
  await save.click();
  await expect(panel.getByText(/Cấu hình đã thay đổi/)).toBeVisible();
  expect(saves[1].version).toBe(3);
  await expect(row.getByRole('switch')).not.toBeChecked();
  await expect(save).toBeDisabled();
  await panel.getByRole('button', { name: 'Tải lại cấu hình' }).click();
  await expect(row.getByRole('switch')).toBeChecked();
  await expect(save).toBeDisabled();
});

test('admin edits return discrepancy reasons separately and the reason tabs stay on one scrolling row', async ({ page }) => {
  const saves: unknown[] = [];
  await page.route('**/api/v1/configurations/batch', route => {
    saves.push(route.request().postDataJSON());
    return route.fulfill({ json: [] });
  });
  await page.goto('/config');
  await page.getByRole('tab', { name: 'Xử lý hàng' }).click();
  const tab = page.getByRole('tab', { name: 'Lý do chênh lệch nhập trả' });
  const factoryTab = page.getByRole('tab', { name: 'Lý do chênh lệch nhận hàng' });
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    const row = await tab.evaluate(el => {
      const list = el.parentElement!;
      const tabs = [...list.children] as HTMLElement[];
      return { oneRow: new Set(tabs.map(item => item.offsetTop)).size === 1, previous: el.previousElementSibling?.textContent,
        scrolls: list.scrollWidth > list.clientWidth, pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
    });
    expect(row).toEqual({ oneRow: true, previous: 'Lý do chênh lệch nhận hàng', scrolls: true, pageFits: true });
  }
  await tab.click();
  const panel = page.getByRole('tabpanel', { name: 'Lý do chênh lệch nhập trả' });
  const reasons = panel.getByRole('textbox', { name: 'Lý do chênh lệch nhập trả' });
  await expect(reasons).toHaveValue('Nhà bán lẻ chưa bàn giao đủ');
  await panel.getByRole('button', { name: 'Thêm lý do' }).click();
  await reasons.last().fill('Thất lạc khi thu hồi');
  await panel.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect.poll(() => saves).toEqual([{ entries: [{ key: 'receiving.return_discrepancy_reasons', value: [
    { label: 'Nhà bán lẻ chưa bàn giao đủ', enabled: true }, { label: 'Thất lạc khi thu hồi', enabled: true },
  ] }] }]);
  if (process.env.E2E_CAPTURE_REASONS === '1') await page.screenshot({ path: 'test-results/return-discrepancy-reasons.png' });
  await factoryTab.click();
  await expect(page.getByRole('textbox', { name: 'Lý do chênh lệch nhận hàng' })).toHaveValue('Nhà máy giao thiếu');
});
