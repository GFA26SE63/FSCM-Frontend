const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function source(name, mocks = {}) {
  const file = path.join(__dirname, '../src/features/orders/delivery-waves', name + '.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => mocks[name] ?? require(name), mod.exports, mod);
  return mod.exports;
}

const { groupQuote, matchingInvoices, hasInvalidShelfLife } = source('billing');

test('grouped SKU keeps each wave price and shows backorder estimates separately from scheduled quantities', () => {
  const line = { productId: 'a', sku: 'A', quantity: 3, sourceKind: 'Inventory', deliveryDate: '2027-01-02', projectedAmount: 300, mlorEligible: true };
  const lines = [line, { ...line, quantity: 2, projectedAmount: 170 }, { ...line, sourceKind: 'Unscheduled', deliveryDate: null, mlorEligible: false },
    { ...line, sku: 'B', productId: 'b' }];
  const groups = groupQuote(lines);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0], { sku: 'A', quantity: 8, pending: 3, projectedAmount: 770, lines: lines.slice(0, 3) });
  assert.equal(hasInvalidShelfLife({ lines }), false);
  assert.equal(hasInvalidShelfLife({ lines: [{ ...line, mlorEligible: false }] }), true);
  assert.equal(hasInvalidShelfLife({ lines: [] }), false);
  assert.equal(hasInvalidShelfLife(null), false);
});

test('invoice search by DO, SKU, invoice code or lot retains all the original accepted lines', () => {
  const first = { documentCode: 'DO-01', invoiceCode: 'INV-A', lines: [
    { sku: 'SKU-100', batchCode: 'ABC' }, { sku: 'SKU-100', batchCode: 'XYZ' },
  ] };
  const second = { documentCode: 'DO-02', invoiceCode: 'INV-B', lines: [{ sku: 'SKU-200', batchCode: 'PQR' }] };
  for (const term of [' do-01 ', 'INV-a', 'sku-100', 'xyz']) {
    assert.deepEqual(matchingInvoices([first, second], term), [first]);
  }
  assert.deepEqual(matchingInvoices([first, second], 'unrelated'), []);
});

test('legacy order has no billing. One page status call sends repeated ids', async () => {
  const calls = [];
  const http = { get: async (path, config) => { calls.push([path, config?.params.toString()]); return { status: 204, data: '' }; } };
  const { deliveryPlanApi } = source('api', { '@/shared/api/http': { http } });
  assert.equal(await deliveryPlanApi.billing('legacy'), null);
  await deliveryPlanApi.statuses(['first', 'second']);
  assert.deepEqual(calls, [['/orders/legacy/delivery-plan/billing', undefined], ['/orders/delivery-plan/billing/statuses', 'ids=first&ids=second']]);
});
