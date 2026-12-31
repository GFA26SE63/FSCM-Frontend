const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/allocation/components/planningQueueFilters.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsForTest = {};
new Function('exports', code)(exportsForTest);
const { filterPlanningQueue } = exportsForTest;
const defaults = { search: '', status: '', sort: 'newest' };
const batches = [
  { cutoffAt: '2026-12-29T02:00:00Z', orders: [
    { salesOrderId: 'a', orderCode: 'DH-001', retailerName: 'Tạp hóa An Phúc', status: 'Queued' },
    { salesOrderId: 'b', orderCode: 'DH-002', retailerName: 'Điểm bán Bình Tân', status: 'AwaitingApproval' },
  ] },
  { cutoffAt: '2026-12-30T02:00:00Z', orders: [
    { salesOrderId: 'c', orderCode: 'DH-003', retailerName: 'TẠP HÓA AN PHÚC', status: 'Confirmed' },
  ] },
];

test('planning queue search ignores case and Vietnamese accents for order and retailer', () => {
  assert.deepEqual(filterPlanningQueue(batches, { ...defaults, search: '  tap hoa an phuc ' }).map(row => row.salesOrderId), ['c', 'a']);
  assert.deepEqual(filterPlanningQueue(batches, { ...defaults, search: 'dh-002' }).map(row => row.salesOrderId), ['b']);
  assert.deepEqual(filterPlanningQueue(batches, { ...defaults, search: 'diem ban' }).map(row => row.salesOrderId), ['b']);
});

test('status combines with search, sorting uses cutoff and preserves priority within a batch', () => {
  assert.deepEqual(filterPlanningQueue(batches, { ...defaults, search: 'tap hoa', status: 'Queued' }).map(row => row.salesOrderId), ['a']);
  assert.deepEqual(filterPlanningQueue(batches, { ...defaults, sort: 'oldest' }).map(row => row.salesOrderId), ['a', 'b', 'c']);
  assert.deepEqual(filterPlanningQueue(batches, { ...defaults, status: 'Completed' }), []);
});

test('filtering does not mutate the full queue used by global scheduling operations', () => {
  const original = structuredClone(batches);
  filterPlanningQueue(batches, { ...defaults, search: 'DH-003' });
  assert.deepEqual(batches, original);
  assert.equal(filterPlanningQueue(batches, defaults).length, 3);
});
