const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, mocks) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'exports', code)(name => mocks[name] ?? {}, mod.exports);
  return mod.exports;
}
test('assignment names use ID batches, preserve selection order and reject missing names', async () => {
  const calls = [];
  let omit = false;
  const { getAssignmentNames } = load('features/users/api.ts', {
    '@/shared/api/graphql': { graphql: async (query, vars) => {
      calls.push(vars.ids);
      return { entities: { salesGroups: { nodes: omit ? [] : [...vars.ids].reverse().map(id => ({ id, code: id, name: id })), pageInfo: { hasNextPage: false } } } };
    } },
    '@/shared/api/errors': { ApiError: class extends Error {} },
  });
  const ids = Array.from({ length: 201 }, (_, i) => String(i));
  const rows = await getAssignmentNames('sales-groups', [...ids, ids[0]]);
  assert.deepEqual(rows.map(r => r.id), ids);
  assert.deepEqual(calls.map(c => c.length), [100, 100, 1]);
  omit = true;
  await assert.rejects(getAssignmentNames('sales-groups', ['missing']));
});
test('promotion and shelf-life hooks enable only the lookup collections the screen displays', () => {
  const queries = [];
  const { usePromoLookups } = load('features/promos/hooks.ts', {
    '@tanstack/react-query': { useQuery: opts => { queries.push(opts); return opts; } },
    './api': { promoApi: {} },
  });
  usePromoLookups(['products', 'categories']);
  assert.deepEqual(queries.map(q => q.enabled), [true, true, false]);
  queries.length = 0;
  usePromoLookups(['products', 'retailers']);
  assert.deepEqual(queries.map(q => q.enabled), [true, false, true]);
});

test('region manager scopes are fetched in authoritative batches and failures are not displayed as empty assignments', async () => {
  const calls = [];
  let missing = false;
  const { regionApi } = load('features/regions/api.ts', {
    '@/shared/api/graphql': { graphql: async (query, vars) => {
      calls.push(query);
      if (query.includes('RegionManagers')) return { entities: { userAccounts: {
        nodes: [{ id: 'manager', fullName: 'Quản lý', email: '' }], pageInfo: { hasNextPage: false },
      } } };
      return { entities: { userScopeBatchReads: missing ? [] : [{ userId: vars.ids[0], scope: { regionIds: ['region'], salesGroupIds: ['group'] } }] } };
    } },
  });
  assert.deepEqual(await regionApi.managers(), [{ id: 'manager', name: 'Quản lý', assignedRegionIds: ['region'], assignedSalesGroupIds: ['group'] }]);
  assert.equal(calls.length, 2);
  missing = true;
  await assert.rejects(regionApi.managers(), /phạm vi quản lý/);
});
