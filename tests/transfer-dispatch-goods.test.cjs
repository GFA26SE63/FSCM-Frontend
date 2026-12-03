const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const transferId = '11111111-1111-1111-1111-111111111111';
const response = snapshot => ({ entities: { transferDispatchGoodsRead: snapshot } });
function load(graphql) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/shipments/transferDispatchGoods.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(() => ({ graphql }), mod.exports, mod);
  return mod.exports;
}
const line = (id, productId, quantity) => ({ id, productId, sku: productId, productName: `Product ${productId}`, quantity });
const carton = (id, lineId) => ({ id, lineId, cartonId: id, scannedAt: null });

test('transfer products use the dispatch-scoped read and group the source issue snapshot by product', async () => {
  const api = load(async (query, variables) => {
    assert.match(query, /transferDispatchGoodsRead\(transferId: \$transferId\)/);
    assert.doesNotMatch(query, /warehouseDocument(?:s|Lines|Cartons)\(/);
    assert.deepEqual(variables, { transferId });
    return response({
      documentCode: 'PXK-T', warehouseId: 'source',
      lines: [line('l1', 'p1', 2), line('l2', 'p1', 1), line('l3', 'p2', 1), line('l4', 'p3', 2)],
      cartons: [carton('CID-2', 'l1'), carton('CID-1', 'l2'), carton('CID-3', 'l3')],
    });
  });
  const products = await api.fetchTransferDispatchGoods(transferId);
  assert.equal(products.length, 3);
  assert.equal(products[0].quantity, 3);
  assert.deepEqual(products[0].cartons.map(row => row.cartonId), ['CID-1', 'CID-2']);
  assert.deepEqual(products[1].cartons.map(row => row.cartonId), ['CID-3']);
  assert.deepEqual(products[2].cartons, []);
  assert.equal(products[0].cartons[0].documentCode, 'PXK-T');
});

test('cartons with unknown source issue lines fail closed', async () => {
  const api = load(async () => response({
    documentCode: 'PXK', warehouseId: 'w', lines: [line('l', 'p', 1)], cartons: [carton('CID', 'another-line')],
  }));
  await assert.rejects(api.fetchTransferDispatchGoods(transferId), /không khớp/);
});

test('missing scope and provider errors are surfaced', async () => {
  await assert.rejects(load(async () => response(null)).fetchTransferDispatchGoods(transferId), /không có quyền/);
  await assert.rejects(load(async () => { throw new Error('Forbidden'); }).fetchTransferDispatchGoods(transferId), /Forbidden/);
  await assert.rejects(load(async () => assert.fail('no network for invalid ID')).fetchTransferDispatchGoods('bad'), /không hợp lệ/);
});
