const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/shipments', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'exports', code)(name => mocks[name] ?? {}, mod.exports);
  return mod.exports;
}

test('readiness deduplicates orders into batches of at most 50 and preserves failure identity', async () => {
  let options;
  const calls = [];
  const { useOrdersReadiness } = load('hooks.ts', {
    '@tanstack/react-query': { useQueries: value => { options = value; return value; } },
    './api': { shipmentsApi: { readinessBatch: async ids => { calls.push(ids); return ids.map(salesOrderId => ({ salesOrderId })); } } },
  });
  const ids = Array.from({ length: 121 }, (_, i) => String(i).padStart(3, '0'));
  useOrdersReadiness([...ids, ...ids]);
  assert.deepEqual(options.queries.map(q => q.queryKey.at(-1).length), [50, 50, 21]);
  const data = await Promise.all(options.queries.map(q => q.queryFn()));
  assert.equal(calls.length, 3);
  const result = options.combine(data.map((rows, i) => ({ data: i === 1 ? undefined : rows, isError: i === 1, error: i === 1 ? new Error('offline') : null })));
  assert.deepEqual(result.failedIds, ids.slice(50, 100));
  assert.equal(result.data.length, 71);
  useOrdersReadiness([]);
  assert.equal(options.queries.length, 0);
});

test('batch API rejects incomplete or duplicate server readiness rather than inventing status', async () => {
  let rows = [{ salesOrderId: 'a' }, { salesOrderId: 'b' }];
  let variables;
  const { shipmentsApi } = load('api.ts', {
    '@/shared/api/graphql': { graphql: async (query, vars) => { variables = vars; assert.match(query, /shipmentReadinessBatchRead/); return { entities: { shipmentReadinessBatchRead: rows } }; } },
    '@/shared/api/errors': { ApiError: class extends Error {} },
  });
  assert.equal((await shipmentsApi.readinessBatch(['a', 'a', 'b'])).length, 2);
  assert.deepEqual(variables.orderIds, ['a', 'b']);
  rows = [{ salesOrderId: 'a' }];
  await assert.rejects(shipmentsApi.readinessBatch(['a', 'b']));
  rows = [{ salesOrderId: 'a' }, { salesOrderId: 'a' }];
  await assert.rejects(shipmentsApi.readinessBatch(['a', 'b']));
});
