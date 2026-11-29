const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function source(file, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('.') || name.startsWith('@/')) throw Error('Missing boundary mock: ' + name);
    return require(name);
  }, module, module.exports);
  return module.exports;
}
const model = () => source('features/stocktakes/model.ts');
const line = (overrides = {}) => ({ id: 'l1', batchId: 'b1', batchCode: 'LOT-01', sku: 'SKU1', productName: 'Sữa',
  systemQuantity: 4, actualQuantity: null, reason: null, reservedQuantity: 0, lockedQuantity: 0,
  qrTracked: false, stale: false, labels: [], ...overrides });
const qr = () => line({ qrTracked: true, labels: [
  { id: 'q1', qrCode: 'CARTON-01', quantity: 1, status: 'Available', counted: false, recoverable: false },
  { id: 'q2', qrCode: 'CARTON-02', quantity: 3, status: 'Missing', counted: false, recoverable: true },
] });

test('blank legacy count stays uncounted and explicit zero is preserved in the complete save payload', () => {
  const m = model();
  const lines = [line(), line({ id: 'l2' })];
  const edits = m.countEdits(lines);
  edits.l2.quantity = '0'; edits.l2.reason = 'Không có hàng thực tế';
  assert.deepEqual(m.countsPayload(lines, edits), [
    { lineId: 'l1', actualQuantity: null, reason: null, countedLabelIds: [] },
    { lineId: 'l2', actualQuantity: 0, reason: 'Không có hàng thực tế', countedLabelIds: [] },
  ]);
  assert.throws(() => m.countsPayload(lines, edits, true), /chưa kiểm đếm/i);
});

test('invalid counts and discrepancies without reasons cannot be saved', () => {
  const m = model();
  for (const quantity of ['-1', '0.1', 'NaN', 'Infinity', '1e3', '1000000000', '9007199254740992']) {
    assert.throws(() => m.countsPayload([line()], { l1: { quantity, reason: 'Kiểm đếm', labelIds: [] } }), /nguyên|hợp lệ/i);
  }
  assert.throws(() => m.countsPayload([line()], { l1: { quantity: '0', reason: ' ', labelIds: [] } }), /lý do/i);
});

test('untouched QR stays uncounted; confirmation permits zero and QR totals derive from distinct identities', () => {
  const m = model(); const lines = [qr()]; const edits = m.countEdits(lines);
  assert.equal(m.countsPayload(lines, edits)[0].actualQuantity, null);
  edits.l1.quantity = '0'; edits.l1.reason = 'Không tìm thấy thùng';
  assert.equal(m.countsPayload(lines, edits)[0].actualQuantity, 0);
  edits.l1.labelIds = ['q1', 'q2']; edits.l1.quantity = '999';
  assert.equal(m.countsPayload(lines, edits, true)[0].actualQuantity, 4);
  edits.l1.labelIds.push('q1');
  assert.throws(() => m.countsPayload(lines, edits), /trùng/i);
  edits.l1.labelIds = ['invented'];
  assert.throws(() => m.countsPayload(lines, edits), /không thuộc/i);
});

test('QR scanner recognizes only scoped carton identities and reports duplicates', () => {
  const m = model(); const lines = [qr()]; const initial = m.countEdits(lines);
  const scanned = m.scanLabel(lines, initial, ' CARTON-02 ');
  assert.deepEqual(scanned.l1.labelIds, ['q2']);
  assert.equal(scanned.l1.quantity, '3');
  assert.deepEqual(initial.l1.labelIds, []);
  assert.throws(() => m.scanLabel(lines, scanned, 'CARTON-02'), /đã.*đếm/i);
  assert.throws(() => m.scanLabel(lines, scanned, 'other-warehouse-qr'), /không thuộc/i);
});

test('QR selections retain an explicit zero when the last counted label is unchecked', () => {
  const m = model(); const lines = [qr()]; const edits = m.countEdits(lines);
  const selected = m.toggleLabel(lines[0], edits.l1, 'q1', true);
  const cleared = m.toggleLabel(lines[0], selected, 'q1', false);
  assert.equal(cleared.quantity, '0');
  assert.deepEqual(cleared.labelIds, []);
});

test('refresh detail replaces edits and clears previous QR selections and quantities', () => {
  const m = model();
  const counted = qr(); counted.actualQuantity = 1; counted.labels[0].counted = true;
  assert.deepEqual(m.countEdits([counted]).l1.labelIds, ['q1']);
  assert.deepEqual(m.countEdits([qr()]).l1, { quantity: '', reason: '', labelIds: [] });
});

test('stocktake actions require exact operations, keep review separate, and follow terminal states', () => {
  const errors = source('shared/api/errors.ts');
  const permissions = source('shared/auth/permissions.ts', { '../api/errors': errors });
  const policy = source('features/stocktakes/access.ts', { '@/shared/auth/permissions': permissions });
  const keeper = { id: 'u', role: 'WarehouseKeeper', permissions: ['stocktakes', 'api:Stocktakes.SaveCounts', 'api:Stocktakes.Submit', 'api:Stocktakes.Refresh'] };
  assert.equal(policy.stocktakeAccess(keeper, 'Draft').save, true);
  assert.equal(policy.stocktakeAccess(keeper, 'Submitted').approve, false);
  assert.equal(policy.stocktakeAccess({ ...keeper, permissions: ['stocktakes'] }, 'Draft').save, false);
  assert.equal(policy.stocktakeAccess({ ...keeper, permissions: ['api:Stocktakes.Submit'] }, 'Draft').submit, true);
  assert.equal(policy.stocktakeAccess({ ...keeper, permissions: ['api:Stocktakes.Submit'] }, 'Draft').save, false);
  assert.equal(policy.stocktakeAccess({ role: 'Admin' }, 'Submitted').approve, true);
  assert.equal(policy.stocktakeAccess({ ...keeper, permissions: ['api:Stocktakes.Approve'] }, 'Submitted').approve, true);
  for (const status of ['Approved', 'Cancelled']) {
    assert.equal(policy.stocktakeAccess({ role: 'Admin' }, status).refresh, false);
    assert.equal(policy.stocktakeAccess({ role: 'Admin' }, status).save, false);
  }
  assert.equal(policy.stocktakeAccess(keeper, 'Rejected').refresh, true);
  assert.equal(policy.stocktakeAccess(keeper, 'Submitted').refresh, true);
});

test('stocktakes can be selected in roles and is a keeper and Admin default, with custom grants unchanged', () => {
  const types = source('features/roles/types.ts');
  assert.equal(types.DEFAULT_ROLE_PERMISSIONS.WarehouseKeeper.includes('stocktakes'), true);
  assert.equal(types.DEFAULT_ROLE_PERMISSIONS.Admin.includes('stocktakes'), true);
  assert.deepEqual(types.roleScreenGrants(['stocktakes', 'api:Stocktakes.Approve']), { web: ['stocktakes'], mobile: [] });
  assert.deepEqual(types.roleScreenGrants(['orders']), { web: ['orders'], mobile: [] });
});
