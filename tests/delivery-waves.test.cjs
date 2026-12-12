const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const file = path.join(__dirname, '../src/features/orders/delivery-waves/planEditing.ts');
function load() {
  const module = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(module, module.exports);
  return module.exports;
}
test('splitting a delivery wave preserves each source quantity and leaves execution untouched', () => {
  const { splitDeliveryWave } = load();
  const original = { warehouseId: 'w1', deliveryDate: '2026-12-15', lines: [
    { productId: 'p1', quantity: 5, sourceKey: 'production:1' },
    { productId: 'p2', quantity: 1, sourceKey: 'production:2' },
  ] };
  const parts = splitDeliveryWave(original);
  assert.equal(parts.length, 2);
  for (const line of original.lines) {
    assert.equal(parts.flatMap(x => x.lines).filter(x => x.sourceKey === line.sourceKey).reduce((sum, x) => sum + x.quantity, 0), line.quantity);
  }
  assert.deepEqual(original.lines.map(x => x.quantity), [5, 1]);
});
test('one-carton wave cannot create zero quantity split lines', () => {
  const { splitDeliveryWave } = load();
  const result = splitDeliveryWave({ lines: [{ productId: 'p1', quantity: 1 }] });
  assert.equal(result.length, 1);
  assert.equal(result[0].lines[0].quantity, 1);
});

test('mixed stock and production split into independent source groups before quantity splitting', () => {
  const { splitDeliveryWave } = load();
  const stock = { productId: 'p', quantity: 1, sourceKey: 'inventory:1', sourceKind: 'Inventory' };
  const future = { productId: 'p', quantity: 7, sourceKey: 'production:1', sourceKind: 'Production' };
  const parts = splitDeliveryWave({ warehouseId: 'w', deliveryDate: '2026-12-15', lines: [stock, future] });
  assert.deepEqual(parts.map(p => p.lines), [[stock], [future]]);
});
test('only stock-owned waves can prepare, respecting explicit server eligibility', () => {
  const { canPrepareWave } = load();
  const wave = { warehouseId: 'w', deliveryDate: '2026-12-15', lines: [{ sourceKind: 'Inventory' }] };
  assert.equal(canPrepareWave(wave), true);
  assert.equal(canPrepareWave({ ...wave, canPrepare: false }), false);
  assert.equal(canPrepareWave({ ...wave, lines: [{ sourceKind: 'Production' }] }), false);
  assert.equal(canPrepareWave({ ...wave, lines: [] }), false);
});
test('parent withdrawal is offered only before active delivery execution', () => {
  const { canWithdrawDemandPlan } = load();
  assert.equal(canWithdrawDemandPlan({ status: 'Queued', waves: [] }), true);
  assert.equal(canWithdrawDemandPlan({ status: 'Approved', waves: [], canWithdraw: false }), false);
  assert.equal(canWithdrawDemandPlan({ status: 'Confirmed', waves: [{ executionOrderId: 'do', executionStatus: 'Quoted' }] }), false);
  assert.equal(canWithdrawDemandPlan({ status: 'Approved', waves: [{ executionOrderId: 'do', executionStatus: 'Withdrawn' }] }), true);
  assert.equal(canWithdrawDemandPlan({ status: 'Completed', waves: [] }), false);
});
