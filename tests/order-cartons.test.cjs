const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(mockGraphql) {
  const file = path.resolve(__dirname, '../src/features/orders/orderCartons.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(() => ({ graphql: mockGraphql }), mod.exports, mod);
  return mod.exports;
}

const orderId = '11111111-1111-1111-1111-111111111111';
const read = (shipments, cartons) => ({ entities: { orderShipmentCartonsRead: { shipments, cartons } } });

test('dispatch carton lookup uses the order-scoped shipment read; waiting orders return an empty list', async () => {
  const api = load(async (query, variables) => {
    assert.match(query, /orderShipmentCartonsRead\(orderId: \$orderId\)/);
    assert.doesNotMatch(query, /warehouseDocumentLines|warehouseDocumentCartons/);
    assert.deepEqual(variables, { orderId });
    return read([], []);
  });
  assert.deepEqual(await api.fetchOrderCartons(orderId), []);
  assert.deepEqual(await api.fetchOrderCartonGroups(orderId), []);
});

test('order details group identical SKUs by shipment, keep legacy quantities and sort carton codes', async () => {
  const shipment = n => ({ id: `s${n}`, warehouseId: `w${n}`, shipmentCode: `SHIP-${n}` });
  const carton = (s, n, code, qty) => ({ id: `c${n}`, shipmentId: `s${s}`, warehouseId: `w${s}`,
    sku: 'SAME-SKU', productName: 'Product', cartonId: `CID-${n}`, documentCode: code, quantity: qty });
  const api = load(async () => read([shipment(2), shipment(1), shipment(3)], [
    carton(1, 10, 'PXK-1', 1), carton(2, 1, 'PSC-2', 3), carton(1, 2, 'PXK-1', 1),
  ]));
  const groups = await api.fetchOrderCartonGroups(orderId);
  assert.deepEqual(groups.map(group => group.shipmentCode), ['SHIP-1', 'SHIP-2', 'SHIP-3']);
  assert.deepEqual(groups[0].cartons.map(row => row.cartonId), ['CID-2', 'CID-10']);
  assert.equal(groups[1].cartons[0].quantity, 3);
  assert.deepEqual(groups[1].documentCodes, ['PSC-2']);
  assert.deepEqual(groups[2].cartons, []);
});

test('permission failures, missing payloads and mismatched shipments stay errors', async () => {
  const denied = load(async () => { throw new Error('Forbidden'); });
  await assert.rejects(denied.fetchOrderCartons(orderId), /Forbidden/);
  const invalid = load(async () => ({ entities: {} }));
  await assert.rejects(invalid.fetchOrderCartons(orderId), /Không tải/);
  const wrongWarehouse = load(async () => read([{ id: 's1', warehouseId: 'w1' }], [{ shipmentId: 's1', warehouseId: 'w2' }]));
  await assert.rejects(wrongWarehouse.fetchOrderCartons(orderId), /không khớp chuyến giao/);
});

test('only an older GraphQL schema uses the previous scoped reads during rollout', async () => {
  const requested = [];
  const page = (field, nodes) => ({ entities: { [field]: { nodes, pageInfo: { hasNextPage: false, endCursor: null } } } });
  const api = load(async query => {
    requested.push(query);
    if (query.includes('orderShipmentCartonsRead(')) {
      throw Object.assign(new Error('The field `orderShipmentCartonsRead` does not exist on the type `EntityQuery`.'), { status: 400 });
    }
    if (query.includes('shipments(')) return page('shipments', [{ id: 's1', warehouseId: 'w1', shipmentCode: 'SHIP-1' }]);
    if (query.includes('warehouseDocumentLines(')) return page('warehouseDocumentLines', [{ id: 'l1', documentId: 'd1', sku: 'A', productName: 'A' }]);
    if (query.includes('warehouseDocuments(')) return page('warehouseDocuments', [{ id: 'd1', warehouseId: 'w1', code: 'PXK-1' }]);
    return page('warehouseDocumentCartons', [{ id: 'c1', documentId: 'd1', lineId: 'l1', cartonId: 'CID-1', scannedAt: null }]);
  });
  const [group] = await api.fetchOrderCartonGroups(orderId);
  assert.equal(group.shipmentCode, 'SHIP-1');
  assert.equal(group.cartons[0].cartonId, 'CID-1');
  assert.equal(group.cartons[0].quantity, 1);
  assert.match(requested[1], /salesOrderId:/);
  assert.match(requested[2], /salesOrderId:/);
  assert.match(requested[3], /kind: \{ eq: "Issue" \}/);
  assert.match(requested[4], /lineId: \{ in: \["l1"\]/);

  let deniedCalls = 0;
  const denied = load(async () => { deniedCalls++; throw Object.assign(new Error('Access denied.'), { status: 403 }); });
  await assert.rejects(denied.fetchOrderCartons(orderId), /Access denied/);
  assert.equal(deniedCalls, 1);
});

test('invalid order identity never reaches the backend', async () => {
  const api = load(async () => assert.fail('must not request'));
  await assert.rejects(api.fetchOrderCartons('invalid'), /không hợp lệ/);
});
