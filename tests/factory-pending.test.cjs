const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const receiptCartons = require('../src/features/warehouse-work/receiptCartons.ts');
function all(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, predicate))];
}
function load(mocks) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/FactoryPending.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function('require', 'exports', code)(name => name === '@/features/warehouses/components/WarehouseRegionFilters'
    ? { WarehouseRegionFilters: 'warehouse-region-filters' }
    : name === 'lucide-react' ? { Download: 'download-icon' }
    : mocks[name] ?? { '@/shared/lib/excel': {}, '@/shared/api/errors': {}, './receiptCartons': receiptCartons }[name] ?? require(name), mod.exports);
  return mod.exports;
}
function render(warehouses, items, filter = '', admin = false, region = '', sort = '', downloadExcel) {
  let index = 0;
  const { FactoryPending } = load({
    react: { useState: init => [init, () => {}] },
    '@/shared/ui': { Button: 'button', Card: 'card', QueryState: 'query', SimpleTable: 'table', ConfirmDialog: 'confirm-dialog' },
    '@/shared/lib/excel': { downloadExcel },
    '@/shared/lib/dates': { formatDate: x => x, formatInstantDateTime: x => x },
    '@/shared/router/listState': { useStringParam: () => [[filter, region, '', sort][index++], () => {}] },
  });
  const tree = FactoryPending({ warehouses, query: { data: items }, admin, busy: false, onOpen() {}, refresh() {} });
  return { tree, table: all(tree, n => n.type === 'query')[0].props.children() };
}
const pallet = (code, cartonCount = 10) => ({ palletId: code, palletCode: code, sku: 'SKU', productName: 'Sữa', batchCode: 'BID-1', cartonCount, expirationDate: '2026-12-31' });
const dispatch = (code, warehouse, pallets, extra = {}) => ({
  key: code, dispatchNoteId: code, dispatchCode: code, destinationWarehouseId: warehouse, dispatchedAt: null,
  vehicleNumber: '59C-123.45', driverName: 'Tài xế Ba', pallets, receiptDocumentId: null, ...extra,
});

test('one assigned warehouse has a searchable warehouse filter and excludes other warehouses from pending dispatches', () => {
  const { tree, table } = render([{ id: 'W1', name: 'Kho A' }], [
    dispatch('PXN-1', 'W1', [pallet('P1')]), dispatch('PXN-2', 'W2', [pallet('P2')]),
  ]);
  assert.equal(all(tree, n => n.type === 'warehouse-region-filters')[0].props.warehouseId, 'W1');
  assert.deepEqual(table.props.rows.map(d => d.dispatchCode), ['PXN-1']);
});
test('multi-warehouse selector filters pending dispatches while retaining the factory destination', () => {
  const item = dispatch('PXN-2', 'W2', [pallet('P2')]);
  const { tree, table } = render([{ id: 'W1', name: 'Kho A' }, { id: 'W2', name: 'Kho B' }], [dispatch('PXN-1', 'W1', [pallet('P1')]), item], 'W2');
  assert.equal(all(tree, n => n.type === 'warehouse-region-filters')[0].props.warehouseId, 'W2');
  assert.deepEqual(table.props.rows, [item]);
});
test('a remembered filter for a revoked warehouse does not hide arrivals at the sole assigned warehouse', () => {
  const { table } = render([{ id: 'W1', name: 'Kho A' }], [dispatch('PXN-1', 'W1', [pallet('P1')])], 'W2');
  assert.deepEqual(table.props.rows.map(d => d.dispatchCode), ['PXN-1']);
});
test('a dispatch note with two pallets is one row listing both pallets, vehicle and driver', () => {
  const row = dispatch('PXN-1', 'W1', [pallet('PID-1', 10), pallet('PID-2', 12)]);
  const { table } = render([{ id: 'W1', name: 'Kho A' }], [row]);
  assert.equal(table.props.rows.length, 1);
  const counts = table.props.columns.filter(c => c.headerGroup === 'Số thùng');
  assert.deepEqual(counts.map(c => c.header), ['Dự kiến', 'Đã nhận', 'Thiếu', 'Hỏng']);
  assert.deepEqual(counts.map(c => c.cell(row)), [22, 0, 0, 0]);
  assert.equal(table.props.columns.find(c => c.header === 'Xe / tài xế').cell(row), '59C-123.45 · Tài xế Ba');
});
test('search matches any pallet code of a dispatch note', () => {
  let index = 0;
  const { FactoryPending } = load({
    react: { useState: init => [init, () => {}] },
    '@/shared/ui': { Card: 'card', QueryState: 'query', SimpleTable: 'table', ConfirmDialog: 'confirm-dialog' },
    '@/shared/lib/dates': { formatDate: x => x, formatInstantDateTime: x => x },
    '@/shared/router/listState': { useStringParam: () => [['', '', 'pid-2', ''][index++], () => {}] },
  });
  const tree = FactoryPending({ warehouses: [{ id: 'W1', name: 'Kho A' }], query: { data: [dispatch('PXN-1', 'W1', [pallet('PID-1'), pallet('PID-2')]), dispatch('PXN-3', 'W1', [pallet('PID-3')])] }, admin: false, busy: false, onOpen() {}, refresh() {} });
  const table = all(tree, n => n.type === 'query')[0].props.children();
  assert.deepEqual(table.props.rows.map(d => d.dispatchCode), ['PXN-1']);
});
test('dispatches with an open receipt leave the factory queue for both admin and keeper', () => {
  const waiting = dispatch('PXN-1', 'W1', [pallet('P1')]);
  const opened = dispatch('PXN-2', 'W1', [pallet('P2')], { receiptDocumentId: 'R1' });
  for (const admin of [true, false]) {
    const { table } = render([{ id: 'W1', name: 'Kho A' }], [waiting, opened], '', admin);
    assert.deepEqual(table.props.rows, [waiting]);
    const action = table.props.columns.at(-1).cell(waiting);
    assert.equal(admin ? action : action.props.children, admin ? 'Chờ thủ kho kiểm đếm' : 'Bắt đầu kiểm đếm');
  }
});
test('keeper opens one receipt for the whole dispatch note after explicit confirmation', () => {
  let modalState = null;
  let stateIndex = 0;
  const opened = [];
  const row = dispatch('PXN-1', 'W1', [pallet('PID-1'), pallet('PID-2')]);
  let paramIndex = 0;
  const { FactoryPending } = load({
    react: { useState: initial => {
      if (stateIndex++ === 2) return [modalState, value => { modalState = value; }];
      return [initial, () => {}];
    } },
    '@/shared/ui': { Card: 'card', QueryState: 'query', SimpleTable: 'table', ConfirmDialog: 'confirm-dialog' },
    '@/shared/lib/dates': { formatDate: x => x, formatInstantDateTime: x => x },
    '@/shared/router/listState': { useStringParam: () => [['', '', '', ''][paramIndex++], () => {}] },
  });
  const props = { warehouses: [{ id: 'W1', name: 'Kho A' }], query: { data: [row] }, admin: false, busy: false, onOpen(d) { opened.push(d); }, refresh() {} };
  const table = all(FactoryPending(props), n => n.type === 'query')[0].props.children();
  const btn = table.props.columns.at(-1).cell(row);
  assert.equal(btn.props.children, 'Bắt đầu kiểm đếm');
  btn.props.onClick();
  assert.equal(modalState, row);
  paramIndex = 0;
  stateIndex = 0;
  const dialog = all(FactoryPending(props), n => n.type === 'confirm-dialog')[0];
  assert.equal(dialog.props.title, 'Xác nhận mở phiếu nhập kho');
  assert.ok(!JSON.stringify(dialog.props.message).includes('PID-1, PID-2'));
  assert.ok(JSON.stringify(dialog.props.message).includes(row.pallets[0].batchCode));
  dialog.props.onConfirm();
  assert.deepEqual(opened, [row]);
});

test('region filters factory dispatches and oldest compares dispatch timestamps chronologically', () => {
  const warehouses = [
    { id: 'W1', name: 'Kho A', regionId: 'north' },
    { id: 'W2', name: 'Kho B', regionId: 'north' },
    { id: 'W3', name: 'Kho C', regionId: 'south' },
  ];
  const items = [
    dispatch('PXN-A', 'W1', [], { dispatchedAt: '2026-11-22T03:00:00Z' }),
    dispatch('PXN-Z', 'W2', [], { dispatchedAt: '2026-11-22T07:00:00+07:00' }),
    dispatch('PXN-B', 'W3', [], { dispatchedAt: '2026-11-21T00:00:00Z' }),
  ];
  const { table } = render(warehouses, items, '', false, 'north', 'oldest');
  assert.deepEqual(table.props.rows.map(row => row.dispatchCode), ['PXN-Z', 'PXN-A']);
});

test('factory queue warehouse options keep region names on older GraphQL schemas', async () => {
  const queries = [];
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/shared/api/directoryReads.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(() => ({ graphql: async (query, variables) => {
    queries.push({ query, variables });
    if (query.includes('regionName')) throw new Error('The field `regionName` does not exist on the type `WarehouseResult`.');
    if (query.includes('WarehouseOptionRegions')) return { entities: { regions: { nodes: [{ id: 'R1', name: 'Miền Nam' }] } } };
    return { entities: { warehouseProfiles: [
      { id: 'W1', name: 'Kho A', regionId: 'R1', isActive: true },
      { id: 'W2', name: 'Kho B', regionId: 'R1', isActive: false },
    ] } };
  } }), exports);

  const options = await exports.listWarehouseOptions(true);
  assert.deepEqual(queries.map(({ variables }) => variables), [{ includeInactive: true }, { includeInactive: true }, { ids: ['R1'] }]);
  assert.doesNotMatch(queries[1].query, /regionName/);
  assert.deepEqual(options.map(({ regionName, status }) => [regionName, status]), [
    ['Miền Nam', 'Active'], ['Miền Nam', 'Paused'],
  ]);
});

test('factory Excel exports the filtered queue from the list header', async () => {
  const calls = [];
  const { tree } = render([{ id: 'W1', name: 'Kho A' }, { id: 'W2', name: 'Kho B' }], [
    dispatch('PXN-1', 'W1', [pallet('P1')]), dispatch('PXN-2', 'W2', [pallet('P2')]),
  ], 'W2', false, '', '', async (file, sheets) => calls.push({ file, sheets }));
  const card = all(tree, node => node.type === 'card')[0];
  const download = all(card.props.actions, node => node.type === 'button' && node.props.children?.includes(' Xuất Excel'))[0];
  await download.props.onClick();
  assert.equal(calls[0].file, 'hang-cho-nhan-tu-nha-may.xlsx');
  assert.deepEqual(calls[0].sheets[0].blocks[0].rows.map(row => row[0]), ['PXN-2']);
});
