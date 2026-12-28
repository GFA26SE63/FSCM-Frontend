import { expect, test } from '@playwright/test';

test.use({ video: 'off', locale: 'vi-VN' });

const claim = (code: string, extra: object) => ({
  id: code, code, requestType: 'Complaint', issueType: 'Damaged', orderCode: `SO-${code}`, retailerName: 'Đại lý', retailerCode: 'DL-1',
  productName: 'Sữa', sku: 'SKU-1', requestedQuantity: 1, expectedQuantity: 3, actualQuantity: 2, adjustmentAmount: 0,
  createdAt: '2026-12-27T00:00:00Z', settlementMethod: 'DebtOffset', status: 'Open', reviewStatus: 'UnderReview',
  evidenceRequestReason: 'Chụp rõ nhãn thùng', evidenceSuppliedAt: null, ...extra,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('fscm.portal.session.v1', JSON.stringify({
    id: 'evidence', remember: false, accessToken: 'test', accessTokenExpiresAt: '2099-01-01',
    refreshToken: 'test', refreshTokenExpiresAt: '2099-01-01',
  })));
  await page.route('**/graphql', route => route.fulfill({ json: { data: {
    viewer: { id: 'test', email: 'test@test.local', fullName: 'Nguyễn An', role: 'Admin', permissions: ['complaints'] },
    entities: { complaintReads: [
      claim('KN-1', { reviewStatus: 'Submitted', evidenceRequestReason: null }),
      claim('KN-2', {}),
      claim('KN-3', { evidenceSuppliedAt: '2026-12-28T03:15:00Z' }),
    ] },
    complaintEvidenceReads: [],
  } } }));
});

test('staff can tell answered evidence requests from unanswered ones', async ({ page }) => {
  const read = page.waitForRequest(request => request.url().endsWith('/graphql') && request.postData()?.includes('query ComplaintReads') === true);
  await page.goto('/complaints');
  expect((await read).postData()).toContain('evidenceSuppliedAt');
  await expect(page.getByRole('row').filter({ hasText: 'KN-1' })).toContainText('Chờ xử lý');
  await expect(page.getByRole('row').filter({ hasText: 'KN-2' }).locator('.chip.tone-warn')).toHaveText('Chờ bổ sung bằng chứng');
  await expect(page.getByRole('row').filter({ hasText: 'KN-3' }).locator('.chip.tone-info')).toHaveText('Đã bổ sung, chờ xem lại');
  if (process.env.E2E_CAPTURE_EVIDENCE) await page.screenshot({ path: `${process.env.E2E_CAPTURE_EVIDENCE}/list.png` });

  await page.goto('/complaints/KN-2');
  await expect(page.getByText('Đã yêu cầu bổ sung bằng chứng:')).toBeVisible();

  await page.goto('/complaints/KN-3');
  await expect(page.getByText(/Nhà bán lẻ đã bổ sung bằng chứng lúc .*28\/12\/2026/)).toBeVisible();
  await expect(page.getByText('Nội dung đã yêu cầu: Chụp rõ nhãn thùng')).toBeVisible();
  await expect(page.getByText('Đã yêu cầu bổ sung bằng chứng:')).toHaveCount(0);
  if (process.env.E2E_CAPTURE_EVIDENCE) await page.screenshot({ path: `${process.env.E2E_CAPTURE_EVIDENCE}/detail.png` });
});
