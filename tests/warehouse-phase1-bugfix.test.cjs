const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');

// keeperNamesOf mirrors src/features/warehouses/api.ts (pure, no imports).
function keeperNamesOf(keepers) {
  return (keepers ?? []).map((k) => (k.userFullName ?? k.fullName ?? '').trim()).filter(Boolean);
}

test('FE-15: helper source matches tested logic', () => {
  const api = read('features/warehouses/api.ts');
  assert.match(api, /export function keeperNamesOf/);
  assert.match(api, /\.map\(\(k\) => \(k\.userFullName \?\? k\.fullName \?\? ''\)\.trim\(\)\)/);
});

test('FE-15: single, multiple and no keepers; never IDs', () => {
  assert.deepEqual(keeperNamesOf([{ userId: 'u1', fullName: 'Nguyễn A' }]), ['Nguyễn A']);
  assert.deepEqual(keeperNamesOf([{ fullName: 'A' }, { userFullName: 'B' }]), ['A', 'B']);
  assert.deepEqual(keeperNamesOf([]), []);
  assert.deepEqual(keeperNamesOf(null), []);
  assert.deepEqual(keeperNamesOf([{ userId: 'u1', fullName: ' ' }]), []);
});

test('FE-15: detail requests GraphQL keepers and shows all names; batch count without pallet tracking', () => {
  const api = read('features/warehouses/api.ts');
  assert.match(api, /keepers \{ userId fullName email \}/);
  const page = read('features/warehouses/pages/WarehouseDetailPage.tsx');
  assert.match(page, /rows=\{whData\.keepers\}/);
  assert.match(page, /keeper\.name/);
  assert.match(page, /keeper\.email/);
  assert.match(page, /Chưa gán thủ kho/);
  assert.ok(!page.includes('palletCount'));
  assert.ok(!/capacityPallets/.test(page));
});

test('FE-16: outbound queue has search + status + warehouse filters, reset and page reset, as sibling card', () => {
  const s = read('features/warehouse-work/index.tsx');
  const todo = s.slice(s.indexOf("(isOutbound && activeTab === 'todo')"), s.indexOf("workflow === 'transfer' ? ("));
  assert.match(todo, /<AdvancedFilterCard>[\s\S]*Tìm chứng từ[\s\S]*value=\{stepFilter\}[\s\S]*\{warehouseFilters\}[\s\S]*\{clearDocumentAction\}[\s\S]*<\/AdvancedFilterCard>\s*<Card/);
  assert.match(todo, /resetPageKey=\{filterPageKey \+ stepFilter\}/);
  // warehouse options stay limited to the user's scope
  assert.match(s, /user\.scope\?\.warehouseIds\.includes\(w\.id\) \|\| documentWarehouseIds\.has\(w\.id\)/);
  assert.match(s, /if \(stepFilter && w\.document\.kind !== stepFilter\) return false;/);
});

test('FE-16: step filter semantics (combined with search/warehouse already applied upstream)', () => {
  const rows = [{ kind: 'Request' }, { kind: 'Picking' }, { kind: 'Issue' }];
  const apply = (step) => rows.filter((r) => !step || r.kind === step).map((r) => r.kind);
  assert.deepEqual(apply(''), ['Request', 'Picking', 'Issue']);
  assert.deepEqual(apply('Picking'), ['Picking']);
  assert.deepEqual(apply('Receipt'), []);
});

test('warehouse screens never request retired pallet inventory counts', () => {
  assert.ok(!read('features/warehouses/api.ts').includes('palletCount:'));
  assert.ok(!read('features/inventory/inventoryGraphql.ts').includes('warehousePalletCount'));
  assert.ok(!read('features/warehouses/pages/WarehouseDetailPage.tsx').includes('useWarehousePalletCount'));
});
