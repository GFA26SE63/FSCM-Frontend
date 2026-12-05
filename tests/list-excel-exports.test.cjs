const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = (...parts) => fs.readFileSync(path.resolve(__dirname, '..', 'src', 'features', ...parts), 'utf8');

test('custom operational lists provide real Excel exports', () => {
  for (const source of [
    page('warehouse-work', 'index.tsx'),
    page('batchpromo', 'pages', 'BatchPromoPage.tsx'),
    page('gifts', 'pages', 'GiftsPage.tsx'),
    page('categories', 'pages', 'CategoriesPage.tsx'),
  ]) {
    assert.match(source, /downloadExcel\(/);
    assert.match(source, /Xuất Excel/);
  }
});

test('refunds use the shared table export for existing refund records', () => {
  const source = page('refunds', 'pages', 'RefundsPage.tsx');
  assert.match(source, /<DataTable\s+title="Hồ sơ hoàn tiền"/);
  assert.doesNotMatch(source, /exportObligations|Khoản cần tạo hồ sơ hoàn|excelFileName/);
});

test('batches relies on the single shared DataTable Excel control', () => {
  const source = page('batches', 'pages', 'BatchesPage.tsx');
  assert.doesNotMatch(source, /handleExportExcel/);
  assert.doesNotMatch(source, /actions=\{\s*<Button[^>]*>\s*Xuất Excel/);
});
