const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const moduleCode = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/regions/staffTransfer.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', moduleCode)(loaded.exports, loaded);
const { staffTransferDestinations, transferStaffBatch } = loaded.exports;

const staff = [
  { userId: 'sales-1', name: 'Sales 1', groupId: 'group-a', groupCode: 'A' },
  { userId: 'sales-2', name: 'Sales 2', groupId: 'group-b', groupCode: 'B' },
  { userId: 'sales-3', name: 'Sales 3', groupId: null, groupCode: null },
];
const groups = [{ id: 'group-a', code: 'A', isActive: true }, { id: 'group-b', code: 'B', isActive: true },
  { id: 'group-c', code: 'C', isActive: false }];

test('destinations support consolidating staff from different groups and exclude inactive or unchanged destinations', () => {
  assert.deepEqual(staffTransferDestinations(groups, []), []);
  assert.deepEqual(staffTransferDestinations(groups, [staff[0]]), [groups[1]]);
  assert.deepEqual(staffTransferDestinations(groups, staff.slice(0, 2)), groups.slice(0, 2));
});

test('batch transfers every selected user to the same destination and retains failures for retry', async () => {
  const calls = [];
  const failure = new Error('forbidden');
  const result = await transferStaffBatch(staff, groups[0], async input => {
    calls.push(input);
    if (input.userId === 'sales-2') throw failure;
  });
  assert.deepEqual(calls.map(input => input.userId), staff.map(member => member.userId));
  assert.ok(calls.every(input => input.destinationSalesGroupId === 'group-a' && input.toGroup === 'A'));
  assert.deepEqual(result.succeeded, ['sales-1', 'sales-3']);
  assert.deepEqual(result.failed, [{ member: staff[1], error: failure }]);
  const retries = [];
  await transferStaffBatch(result.failed.map(item => item.member), groups[0], async input => { retries.push(input.userId); });
  assert.deepEqual(retries, ['sales-2']);
});
