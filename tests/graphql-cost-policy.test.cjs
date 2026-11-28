const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { parse, visit, Kind, NoUnusedVariablesRule, NoUndefinedVariablesRule, validate, buildSchema } = require('graphql');

const root = path.resolve(__dirname, '../src');
const uuid = '11111111-1111-1111-1111-111111111111';
const filters = {
  search: 'sample "quoted" text', status: 'Active', activity: 'active', source: 'Online',
  warehouseId: uuid, productId: uuid, categoryId: uuid, from: '2026-11-01', to: '2026-11-28',
  searchWarehouseIds: [uuid], searchProductIds: [uuid], scopeWarehouseIds: [uuid],
  expiryStatusIn: ['Normal'], idIn: [uuid], idNin: [uuid],
  retailerIdIn: [uuid], rewardIdIn: [uuid], searchRetailerIds: [uuid], searchId: uuid,
  searching: true, agedBeforeIso: '2026-11-01T00:00:00Z', pickingCode: 'PICK-1',
  nowIso: '2026-11-28T00:00:00Z',
};
function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.tsx?$/.test(file) ? [file] : [];
  });
}
function loadBuilder(file) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => {
    if (id === '@/shared/api/errors') return { ApiError: Error };
    if (id === '@/shared/api/graphql' || id === '@/shared/lib/dates') return {};
    throw new Error(`Add an explicit test dependency for ${id}`);
  }, module, module.exports);
  return module.exports;
}

// A shape check, not a replacement for the backend's actual cost analyzer.
// HC 16.5 multiplies variable filter/sort inputs conservatively; cursor/scalar
// values remain variables, while filter/sort structure and page bounds are literals.
function assertCostShape(query) {
  visit(parse(query), {
    Argument(node) {
      if (['where', 'order'].includes(node.name.value)) {
        assert.notEqual(node.value.kind, Kind.VARIABLE, `${node.name.value} must have a literal structure`);
      }
      if (['first', 'last'].includes(node.name.value)) {
        assert.equal(node.value.kind, Kind.INT, 'cursor page bounds must be literal integers');
        assert.ok(Number(node.value.value) > 0 && Number(node.value.value) <= 200, 'review oversized cursor requests with the backend cost analyzer');
      }
    },
  });
}
const builders = sourceFiles(root).filter(file => file.endsWith('Graphql.ts'));
for (const file of builders) {
  const exports = loadBuilder(file);
  for (const [name, build] of Object.entries(exports)) {
    if (!/^build.*PageQuery$/.test(name)) continue;
    test(`${path.relative(root, file)}: every page/filter/sort variant has a bounded literal GraphQL structure`, () => {
      const sortMap = Object.entries(exports).find(([key]) => key.endsWith('_SORT_MAP'))?.[1];
      const kinds = name === 'buildFleetPageQuery' ? ['drivers', 'vehicles'] : [undefined];
      for (const kind of kinds) {
        const sortFields = sortMap ? Object.keys(sortMap) : exports.FLEET_SORTABLE_FIELDS[kind];
        const variants = [
          {},
          { ...filters, status: name === 'buildPromosPageQuery' ? 'Running' : 'Active' },
          ...sortFields.flatMap(field => ['asc', 'desc'].map(direction => ({ ...filters, status: '', sort: { field, direction } }))),
          ...(name === 'buildPromosPageQuery' ? ['Scheduled', 'Paused', 'Ended'].map(status => ({ ...filters, status })) : []),
        ];
        for (const size of [10, 20, 50]) for (const variant of variants) for (const cursor of [{}, { after: 'opaque-cursor' }, { before: 'opaque-cursor' }]) {
          const { query, variables } = build({ kind, size, ...variant, ...cursor });
          assertCostShape(query);
          const operation = parse(query).definitions[0];
          assert.deepEqual(Object.keys(variables).sort(), operation.variableDefinitions.map(v => v.variable.name.value).sort());
          // These two rules are independent of schema field definitions.
          const errors = validate(buildSchema('type Query { unused: String }'), parse(query), [NoUnusedVariablesRule, NoUndefinedVariablesRule]);
          assert.deepEqual(errors, [], query);
        }
      }
    });
  }
}

test('all Portal query templates avoid variable filter/sort objects and variable cursor limits', () => {
  for (const file of sourceFiles(root)) {
    const source = fs.readFileSync(file, 'utf8');
    if (!source.includes('graphql')) continue;
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    function inspect(node) {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
        const text = node.getText(ast);
        assert.doesNotMatch(text, /\b(?:where|order|first|last)\s*:\s*\$[A-Za-z_]/, `${path.relative(root, file)}: variable cost structure`);
        assert.doesNotMatch(text, /\$\w+\s*:\s*\[?\w+(?:FilterInput|SortInput)\b/, `${path.relative(root, file)}: variable filter/sort input`);
      }
      ts.forEachChild(node, inspect);
    }
    inspect(ast);
  }
});

test('cost-shape regression rejects the original warehouse failure and variable paging/sorting', () => {
  for (const argument of ['where: $where', 'order: $order', 'first: $first', 'last: $last', 'first: 500']) {
    assert.throws(() => assertCostShape(`query { entities { warehouses(${argument}) { nodes { id } } } }`));
  }
  assertCostShape('query($id: UUID!, $after: String) { entities { warehouses(first: 50, after: $after, where: { id: { eq: $id } }, order: [{ id: ASC }]) { nodes { id } } } }');
});
