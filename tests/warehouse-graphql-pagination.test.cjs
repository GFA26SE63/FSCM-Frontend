const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { parse } = require('graphql');

function loadApi(graphql) {
  const filename = path.resolve(__dirname, '../src/features/warehouses/api.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  class ApiError extends Error { constructor(status, title, detail) { super(detail || title); this.status = status; } }
  const requireStub = id => {
    if (id === '@/features/inventory/inventoryGraphql') return {};
    if (id === '@/shared/api/directoryReads') return { listUserOptions: async () => [] };
    if (id === '@/shared/api/graphql') return { graphql };
    if (id === '@/shared/api/errors') return { ApiError };
    if (id === '@/shared/api/http') return { getAll: async route => {
      assert.equal(route, '/users', 'warehouse reads must stay GraphQL');
      return [];
    } };
    return require(id);
  };
  new Function('require', 'module', 'exports', code)(requireStub, module, module.exports);
  return module.exports.warehouseApi;
}
const page = (nodes, hasNextPage = false, endCursor = null) => ({ entities: { warehouses: { nodes, pageInfo: { hasNextPage, endCursor } } } });
const warehouse = id => ({ id, code: `WH-${id}`, name: `Warehouse ${id}`, isActive: true });

for (const includeInactive of [true, false]) {
  test(`warehouse list uses literal filters and reads every cursor page (includeInactive=${includeInactive})`, async () => {
    const calls = [];
    const api = loadApi(async (query, vars) => {
      const document = parse(query);
      const operation = document.definitions[0];
      assert.ok(operation.variableDefinitions.every(v => v.variable.name.value === 'after'));
      assert.doesNotMatch(query, /\$where|totalCount/);
      assert.match(query, /first: 50/);
      assert.match(query, /order: \[\{ id: ASC \}\]/);
      if (includeInactive) assert.doesNotMatch(query, /where:/);
      else assert.match(query, /where: \{ isActive: \{ eq: true \} \}/);
      calls.push(vars);
      return calls.length === 1 ? page([warehouse('1')], true, 'cursor-1') : page([warehouse('2')]);
    });
    assert.deepEqual((await api.list(includeInactive)).map(w => w.id), ['1', '2']);
    assert.deepEqual(calls, [{}, { after: 'cursor-1' }]);
  });
}

test('an empty GraphQL warehouse list stays empty without REST fallback', async () => {
  assert.deepEqual(await loadApi(async () => page([])).list(), []);
});
test('GraphQL errors propagate without REST fallback', async () => {
  const failure = new Error('AUTH_NOT_AUTHORIZED');
  await assert.rejects(loadApi(async () => { throw failure; }).list(), e => e === failure);
});
test('malformed GraphQL responses reject instead of returning partial data', async () => {
  await assert.rejects(loadApi(async () => ({ entities: {} })).list(), /không hợp lệ/);
});
for (const cursor of [null, 'repeated']) {
  test(`invalid cursor ${cursor} rejects instead of looping or truncating`, async () => {
    let calls = 0;
    const api = loadApi(async () => { assert.ok(++calls <= 2); return page([], true, cursor); });
    await assert.rejects(api.list(), /phân trang kho không hợp lệ/);
  });
}
