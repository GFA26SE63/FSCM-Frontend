const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (!(name in mocks)) throw new Error('Missing mock ' + name);
    return mocks[name];
  }, module, module.exports);
  return module.exports;
}
const model = load('warehousePalletModel.ts');
const pallet = (code = 'P1', codes = ['C1', 'C2', 'C3']) => ({
  id: code, code, warehouseId: 'W1', version: 3, contentToken: `snapshot-${code}`,
  cartons: codes.map(code => ({ code, batchId: 'B1', batchCode: 'BATCH', sku: 'SKU', status: 'Available', expirationDate: '2027-01-01' })),
});

test('full and negative picking preserve exact cartons, snapshot and document version', () => {
  const full = model.buildPalletPick(pallet(), 'Full', 3, [], 7);
  assert.deepEqual(full, { palletCode: 'P1', contentToken: 'snapshot-P1', mode: 'Full', quantity: 3, excludedCartonCodes: [], expectedVersion: 7 });
  const negative = model.buildPalletPick(pallet(), 'Negative', 2, ['C2'], 7);
  assert.deepEqual(pallet().cartons.filter(c => !negative.excludedCartonCodes.includes(c.code)).map(c => c.code), ['C1', 'C3']);
  assert.equal(negative.expectedVersion, 7);
});

test('negative picking refuses non-exact complements, duplicate/foreign scans and zero/all picks', () => {
  for (const [quantity, excluded] of [[2, []], [2, ['C1', 'C2']], [1, ['C1', 'C1']], [2, ['OTHER']], [0, ['C1', 'C2', 'C3']], [1.5, ['C1']], [3, []]]) {
    assert.throws(() => model.buildPalletPick(pallet(), 'Negative', quantity, excluded, 1));
  }
  assert.throws(() => model.buildPalletPick(pallet(), 'Full', 2, [], 1));
  assert.throws(() => model.buildPalletPick(pallet(), 'Full', 3, ['C1'], 1));
  assert.throws(() => model.buildPalletPick(pallet('EMPTY', []), 'Full', 0, [], 1));
  assert.throws(() => model.addCartonScan(['C1'], ' C1 ', pallet()), /đã được quét/);
  assert.throws(() => model.addCartonScan([], ' ', pallet()));
});

test('split/merge uses both snapshots and supports move-all and unassigned cartons', () => {
  const source = pallet(); const target = pallet('P2', []);
  assert.deepEqual(model.buildPalletMove('W1', source, target, ['C1'], false), {
    warehouseId: 'W1', sourceCode: 'P1', destinationCode: 'P2', sourceToken: 'snapshot-P1', destinationToken: 'snapshot-P2', cartonCodes: ['C1'], moveAll: false,
  });
  assert.deepEqual(model.buildPalletMove('W1', source, target, [], true).cartonCodes, []);
  const unassigned = model.buildPalletMove('W1', undefined, target, ['UNASSIGNED'], false);
  assert.equal(unassigned.sourceCode, null); assert.equal(unassigned.sourceToken, null);
  assert.throws(() => model.buildPalletMove('W1', source, source, ['C1'], false));
  assert.throws(() => model.buildPalletMove('W2', source, target, ['C1'], false));
  assert.throws(() => model.buildPalletMove('W1', source, target, ['OTHER'], false));
  assert.throws(() => model.buildPalletMove('W1', source, target, ['C1', 'C1'], false));
  assert.throws(() => model.buildPalletMove('W1', undefined, target, [], true));
  assert.throws(() => model.buildPalletMove('W1', source, { ...target, contentToken: '' }, ['C1'], false));
  assert.throws(() => model.buildPalletMove('W1', undefined, pallet('P2', ['C1']), ['C1'], false));
});

test('operation identity changes with scope, tokens, exclusions, mode and document version', () => {
  let sequence = 0;
  const id = () => `id-${++sequence}`;
  const payload = model.buildPalletPick(pallet(), 'Negative', 2, ['C2'], 7);
  const first = model.palletOperation(null, 'D1', payload, id);
  assert.equal(model.palletOperation(first, 'D1', structuredClone(payload), id), first);
  for (const change of [{ expectedVersion: 8 }, { contentToken: 'changed' }, { excludedCartonCodes: ['C1'] }, { mode: 'Full' }]) {
    assert.notEqual(model.palletOperation(first, 'D1', { ...payload, ...change }, id).operationId, first.operationId);
  }
  assert.notEqual(model.palletOperation(first, 'D2', payload, id).operationId, first.operationId);
});

test('operation limits block oversized picks/move-all while allowing a subset of a large source', () => {
  const codes = Array.from({ length: 1001 }, (_, index) => `LARGE-${index}`);
  const source = pallet('LARGE', codes); const destination = pallet('EMPTY', []);
  assert.throws(() => model.buildPalletPick(source, 'Full', 1001, [], 1), /1000/);
  assert.throws(() => model.buildPalletPick(source, 'Negative', 1, codes.slice(1), 1), /1000/);
  assert.throws(() => model.buildPalletMove('W1', source, destination, [], true), /1000/);
  assert.throws(() => model.buildPalletMove('W1', source, destination, codes, false), /1000/);
  assert.equal(model.buildPalletMove('W1', source, destination, codes.slice(0, 1000), false).cartonCodes.length, 1000);
});

function mutationHarness(execute) {
  const slots = []; let cursor = 0;
  const react = {
    useRef: initial => { const index = cursor++; return slots[index] ??= { current: initial }; },
    useState: initial => { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = value; }]; },
  };
  const { usePalletMutation } = load('usePalletMutation.ts', {
    react, './warehousePalletModel': model,
    '@/shared/api/errors': { errorMessage: error => error.message, toApiError: error => ({ status: error.status ?? 0 }) },
  });
  const state = { succeeded: 0, rejected: 0 };
  return { state, render: () => { cursor = 0; return usePalletMutation('D1', execute, () => state.succeeded++, () => state.rejected++); } };
}

test('unknown outcome freezes original payload and reuses ID; definitive stale rejection clears it', async () => {
  const calls = []; let failure = 503;
  const harness = mutationHarness(async (payload, id) => { calls.push({ payload, id }); if (failure) throw Object.assign(new Error('request failed'), { status: failure }); });
  const original = model.buildPalletPick(pallet(), 'Negative', 2, ['C2'], 7);
  await harness.render().submit(original);
  let result = harness.render();
  assert.equal(result.locked, true); assert.deepEqual(result.retry, original); assert.equal(harness.state.rejected, 0);
  failure = 0;
  await result.submit(result.retry);
  assert.deepEqual(calls[0], calls[1]); assert.equal(harness.render().locked, false); assert.equal(harness.state.succeeded, 1);
  failure = 409;
  await harness.render().submit({ ...original, expectedVersion: 8 });
  result = harness.render();
  assert.equal(result.retry, null); assert.equal(harness.state.rejected, 1); assert.equal(result.locked, false);
  assert.notEqual(calls[1].id, calls[2].id);
});

test('synchronous double submission cannot send a second mutation', async () => {
  let finish; let calls = 0;
  const harness = mutationHarness(() => { calls++; return new Promise(resolve => { finish = resolve; }); });
  const hook = harness.render();
  const first = hook.submit({ quantity: 1 });
  await hook.submit({ quantity: 1 });
  assert.equal(calls, 1); assert.equal(harness.render().busy, true);
  finish({}); await first;
  assert.equal(harness.render().busy, false);
});
