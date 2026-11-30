const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');

test('financial report sends UI pagination to the server-side GraphQL report', () => {
  const view = read('features/reports/FinancialReportView.tsx');
  assert.match(view, /queryFn: \(\) => load\(tab, page, pageSize\)/);
  assert.match(view, /page: p,\s+pageSize: ps/);
  assert.match(read('features/reports/reportsGraphql.ts'), /financialReport\(query: \$query\)/);
  assert.ok(!view.includes('orderValueTotal'));
  assert.ok(!view.includes('writeOffValueTotal'));
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../src/features/reports/FinancialReportsPage.tsx')));
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../src/features/reports/orderValueTotal.ts')));
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../src/features/reports/writeOffValueTotal.ts')));
});

test('financial report exposes orders, receipts, refunds and Excel export', () => {
  const view = read('features/reports/FinancialReportView.tsx');
  assert.ok(view.includes("setTab('orders')"));
  assert.ok(view.includes("setTab('receipts')"));
  assert.ok(view.includes("setTab('refunds')"));
  assert.ok(view.includes('downloadExcel('));
});
