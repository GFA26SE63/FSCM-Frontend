const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load() {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/orders/delivery-waves/planEditing.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('module', 'exports', code)(mod, mod.exports); return mod.exports;
}
const stock = { productId: 'sku1', sku: 'SKU001', quantity: 10, sourceKind: 'Inventory', sourceKey: 'Inventory:batch' };
const plan = { waves: [{ id: 'original', warehouseId: 'w1', deliveryDate: '2026-12-15', lines: [stock] }],
  demandLines: [{ productId: 'sku1', sku: 'SKU001', planningQuantity: 10, proposedCancelledQuantity: 0 }] };

test('draft preparation retains wave identity and excludes executed/cancelled waves', () => {
  const rows = load().editableDeliveryWaves({ ...plan, waves: [...plan.waves,
    { ...plan.waves[0], id: 'do', executionOrderId: 'do' }, { ...plan.waves[0], id: 'history', status: 'Cancelled' }] });
  assert.equal(rows.length, 1); assert.equal(rows[0].id, 'original');
});
test('removing a draft delivery returns its quantity to unassigned demand', () => {
  const f = load();
  assert.equal(f.unassignedDeliveryLines(plan, [], []).find(l => l.productId === 'sku1').quantity, 10);
  assert.equal(f.unassignedDeliveryLines(plan, plan.waves, []).length, 0);
});
test('splitting preserves original identity, total quantities and does not duplicate confirmed booking', () => {
  const parts = load().splitDraftDelivery({ ...plan.waves[0], booking: { status: 'Confirmed', reference: 'B1' } });
  assert.equal(parts[0].id, 'original'); assert.equal(parts[1].id, undefined);
  assert.equal(parts.flatMap(p => p.lines).reduce((sum, l) => sum + l.quantity, 0), 10);
  assert.notEqual(parts[1].booking?.status, 'Confirmed'); assert.ok(!parts[1].booking?.reference);
});
test('proposed shortage cancellation remains separate from existing delivered/DO demand', () => {
  const missing = load().unassignedDeliveryLines(plan, [], [{ productId: 'sku1', quantity: 4 }]);
  assert.equal(missing[0].quantity, 6);
});
test('over-assignment is reported as a negative balance rather than silently increasing demand', () => {
  const missing = load().unassignedDeliveryLines(plan, [{ ...plan.waves[0], lines: [{ ...stock, quantity: 11 }] }], []);
  assert.equal(missing[0].quantity, -1);
});
