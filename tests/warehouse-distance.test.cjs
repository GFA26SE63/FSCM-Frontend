const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function warehouseApi(mocks = {}) {
  const filename = path.resolve(__dirname, '../src/features/warehouses/api.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  const requireStub = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === '@/shared/api/http' || id === '@/features/inventory/inventoryGraphql' || id === '@/shared/api/directoryReads') return {};
    if (id === '@/shared/api/graphql') return {};
    if (id === '@/shared/api/errors') return { ApiError: Error };
    return require(id);
  };
  new Function('require', 'module', 'exports', code)(requireStub, module, module.exports);
  return module.exports;
}

test('warehouse supports multiple keeper assignments and updates only the changed memberships', async () => {
  const warehouseId = '11111111-1111-4111-8111-111111111111';
  const users = ['22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
  const writes = [];
  const { warehouseApi: api } = warehouseApi({ '@/shared/api/http': {
    post: async (url, payload) => { writes.push(['post', url]); return { ...payload, id: warehouseId, keepers: [] }; },
    put: async url => writes.push(['put', url]), del: async url => writes.push(['delete', url]),
  } });
  const created = await api.create({ code: 'WH-MULTI', name: 'Kho', regionId: warehouseId, address: 'Address', lat: 10, lng: 106,
    keeperIds: users.slice(0, 2), keeperName: null, capacityPallets: 100, minStock: 20, status: 'Active' });
  await api.syncKeepers({ warehouseId: created.id, userIds: [users[0], users[1], users[0]], previousUserIds: [] });
  assert.deepEqual(writes, [['post', '/warehouses'], ...users.slice(0, 2).map(id => ['put', `/users/${id}/scope/warehouses/${warehouseId}`])]);
  writes.length = 0;
  await api.syncKeepers({ warehouseId, userIds: [users[1], users[2]], previousUserIds: users.slice(0, 2) });
  assert.deepEqual(writes, [['put', `/users/${users[2]}/scope/warehouses/${warehouseId}`], ['delete', `/users/${users[0]}/scope/warehouses/${warehouseId}`]]);
});

test('keeper assignment failures propagate and preserve existing memberships for retry', async () => {
  const warehouseId = '11111111-1111-4111-8111-111111111111';
  const first = '22222222-2222-4222-8222-222222222222', second = '33333333-3333-4333-8333-333333333333';
  const failure = new Error('network failure');
  let removals = 0;
  const { warehouseApi: api } = warehouseApi({ '@/shared/api/http': {
    put: async () => { throw failure; }, del: async () => { removals++; },
  } });
  await assert.rejects(api.syncKeepers({ warehouseId, userIds: [second], previousUserIds: [first] }), error => error === failure);
  assert.equal(removals, 0);
});

test('warehouse distances convert canonical metres to rounded kilometres', () => {
  const { normalizeRetailerDistanceKm } = warehouseApi();
  assert.deepEqual(normalizeRetailerDistanceKm({ distanceMeters: 15389.8 }), {
    km: 15.4,
    correctedLegacyMeters: false,
  });
});

test('warehouse distances repair legacy metre values mislabeled as kilometres', () => {
  const { normalizeRetailerDistanceKm } = warehouseApi();
  assert.deepEqual(normalizeRetailerDistanceKm({ distanceKm: 15389.8 }), {
    km: 15.4,
    correctedLegacyMeters: true,
  });
  assert.deepEqual(normalizeRetailerDistanceKm({ km: 19.96 }), {
    km: 20,
    correctedLegacyMeters: false,
  });
});
