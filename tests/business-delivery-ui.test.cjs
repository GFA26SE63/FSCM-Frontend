const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => mocks[name] ?? require(name), mod, mod.exports);
  return mod.exports;
}

test('delivery list includes un-invoiced DOs and applies cursor paging and search on the server', async () => {
  const requests = [];
  const rows = [{ id: 'pending-do', orderCode: 'DO-001' }];
  const { fetchDeliveryOrders } = load('features/orders/deliveryOrders.ts', {
    '@/shared/api/graphql': { graphql: async (query, variables) => {
      requests.push({ query, variables });
      return { entities: { deliveries: { nodes: rows, totalCount: 31, pageInfo: { hasNextPage: true, endCursor: 'next' } } } };
    } },
  });
  const first = await fetchDeliveryOrders({ size: 10, after: 'next', search: '  Kho A  ' });
  assert.deepEqual(first.rows, rows);
  assert.equal(first.totalCount, 31);
  assert.match(requests[0].query, /first: 10, after: \$cursor/);
  assert.match(requests[0].query, /parentSalesOrderId: \{ neq: null \}/);
  assert.doesNotMatch(requests[0].query, /receiptInvoiceReads|invoices:/);
  assert.deepEqual(requests[0].variables, { cursor: 'next', search: 'Kho A' });
  await fetchDeliveryOrders({ size: 50, before: 'previous' });
  assert.match(requests[1].query, /last: 50, before: \$cursor/);
  await fetchDeliveryOrders({ size: 500 });
  assert.match(requests[2].query, /first: 20/);
});

test('warehouse progress opens only cartons in the selected warehouse and shipment', () => {
  const rows = [
    { cartonId: 'correct', warehouseId: 'wh-1', shipmentId: 'shipment-1' },
    { cartonId: 'other-trip', warehouseId: 'wh-1', shipmentId: 'shipment-2' },
    { cartonId: 'other-warehouse', warehouseId: 'wh-2', shipmentId: 'shipment-1' },
  ];
  const { WarehouseCartonsDialog } = load('features/orders/components/WarehouseCartonsDialog.tsx', {
    '@/shared/ui': { Modal: 'modal', QueryState: 'query' },
    './OrderCartons': { useOrderCartons: () => ({ data: rows }), OrderCartonTable: 'cartons' },
  });
  const dialog = WarehouseCartonsDialog({ orderId: 'order', progress: { warehouseId: 'wh-1', shipmentId: 'shipment-1' }, onClose() {} });
  const table = dialog.props.children.props.children(rows);
  assert.deepEqual(table.props.cartons.map(row => row.cartonId), ['correct']);
});
