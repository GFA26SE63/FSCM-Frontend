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
