const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name)
    ? mocks[name]
    : name === '@/shared/api/graphql' ? { graphql: async () => ({ entities: { promotionReads: [] } }) } : require(name), mod.exports, mod);
  return mod.exports;
}
const dates = load('shared/lib/dates.ts');
const validation = load('features/config/validation.ts');

test('return reasons are unique within the request type and require named, distinct handling options', () => {
  const { returnReasonError } = validation;
  const reason = { code: 'A', requestType: 'Complaint', issueType: 'Damaged', name: 'Rách nhãn',
    isActive: true, options: [{ code: 'Replacement', name: 'Đổi thùng' }] };
  const duplicate = { ...reason, code: 'B', name: ' rách NHÃN ' };
  assert.equal(returnReasonError(reason, [reason]), undefined);
  assert.ok(returnReasonError(reason, [reason, duplicate]));
  assert.equal(returnReasonError(reason, [reason, { ...duplicate, requestType: 'Return', issueType: 'Return' }]), undefined);
  for (const bad of [{ name: ' ' }, { name: 'x'.repeat(151) }, { options: [] }, { options: [{ code: 'CashRefund', name: '' }] },
    { options: [...reason.options, { code: 'CashRefund', name: ' Đổi THÙNG ' }] }]) {
    assert.ok(returnReasonError({ ...reason, ...bad }, [reason]));
  }
});

test('holiday ranges include both endpoints, leap days and only missing dates', () => {
  const { mergeHolidayRange, parseHolidayDay } = load('features/config/holidayRange.ts', {
    '@/shared/router/listState': {
      isIsoDate: value => new Date(value).toISOString().slice(0, 10) === value,
    },
  });
  const existing = ['01/03', '31/12'];
  assert.deepEqual(mergeHolidayRange(existing, '28/02', '01/03'), ['28/02', '29/02', '01/03', '31/12']);
  assert.deepEqual(mergeHolidayRange([], '31/12', '02/01'), ['01/01', '02/01', '31/12']);
  assert.deepEqual(mergeHolidayRange([], '30/04', '30/04'), ['30/04']);
  assert.equal(parseHolidayDay('30/02'), null);
  assert.deepEqual(existing, ['01/03', '31/12']);
});

test('production planning validates fiscal years, saves closing cutoffs, and isolates unrelated job updates', async () => {
  const { fiscalYearsError, nextFiscalYearSuggestion } = validation;
  const fy2026 = { code: 'FY2026', startDate: '2026-01-01', endDate: '2026-12-31', closingAt: '2027-01-05T17:00:00+07:00' };
  const fy2027 = { code: 'FY2027', startDate: '2027-01-01', endDate: '2027-12-31', closingAt: '2028-01-05T17:00:00+07:00' };
  assert.equal(fiscalYearsError([fy2026, fy2027]), undefined);
  assert.ok(fiscalYearsError([{ ...fy2026, startDate: '2026-01-02' }]));
  assert.ok(fiscalYearsError([{ ...fy2026, endDate: '2026-12-30' }]));
  assert.ok(fiscalYearsError([{ ...fy2026, closingAt: '2026-12-30T17:00:00+07:00' }]));
  assert.ok(fiscalYearsError([fy2026, { ...fy2027, startDate: '2026-12-01' }]));
  assert.ok(fiscalYearsError([fy2026, { ...fy2027, code: 'fy2026' }]));
  assert.deepEqual(nextFiscalYearSuggestion([fy2026], new Date('2026-12-29T05:00:00Z')), fy2027);

  const writes = [];
  const businessConfigurations = [
    { key: 'jobs.date_tracker', value: { enabled: true, timeZone: 'Asia/Ho_Chi_Minh', runAtLocalTime: '08:00' } },
    { key: 'jobs.inventory_outbox', value: { enabled: true, pollIntervalSeconds: 15, batchSize: 4 } },
    { key: 'jobs.order_deadline', value: { enabled: true, pollIntervalMinutes: 2, prepaidPaymentWindowDays: 3 } },
    { key: 'jobs.allocation_recovery', value: { enabled: true } },
    { key: 'jobs.production_planning', value: { enabled: false, fiscalYears: [fy2026] } },
  ];
  const { backgroundJobsApi } = load('features/config/api.ts', {
    '@/shared/api/graphql': { graphql: async () => ({ businessConfigurations }) },
    '@/shared/api/http': { put: (path, body) => writes.push({ path, ...body }) },
  });
  const current = await backgroundJobsApi.current();
  assert.deepEqual(current.productionPlanning, { enabled: false, fiscalYears: [fy2026] });
  await backgroundJobsApi.save({ productionPlanning: { enabled: true, fiscalYears: [fy2026, fy2027] } });
  await backgroundJobsApi.save({ allocationRecovery: current.allocationRecovery });
  assert.deepEqual(writes, [
    { path: '/configurations/batch', entries: [{ key: 'jobs.production_planning', value: { enabled: true, fiscalYears: [fy2026, fy2027] } }] },
    { path: '/configurations/batch', entries: [{ key: 'jobs.allocation_recovery', value: { enabled: true } }] },
  ]);
  businessConfigurations.pop();
  assert.deepEqual((await backgroundJobsApi.current()).orderDeadline, current.orderDeadline);
});

test('fiscal year helpers match annual planning windows, partial coverage, and run labels', () => {
  const planning = load('features/production-plans/planning.ts', { '@/shared/lib/dates': dates });
  const years = [
    { code: 'FY2027', startDate: '2027-01-01', endDate: '2027-12-31', closingAt: '2028-01-05T17:00:00+07:00',
      closed: false, previousCode: 'FY2026', previousEndDate: '2026-12-31', previousClosingAt: '2027-01-05T17:00:00+07:00',
      planStartDate: '2027-01-06', canPlan: true, blocker: null },
  ];
  assert.equal(planning.runLabel({ period: 'year', startDate: '2027-01-06', endDate: '2027-12-31' }, years),
    'FY2027 (06/01/2027 – 31/12/2027)');
  assert.equal(planning.periodLabel({ period: 'year', startDate: '2027-01-01', historyStart: '2025-01-01' }), 'Năm 2027');
  assert.equal(planning.periodLabel({ period: 'year', startDate: '2027-04-01', endDate: '2028-03-31', historyStart: '2025-04-01' }),
    'Năm tài chính 04/2027 – 03/2028');
  assert.equal(planning.historyLabel({ period: 'year', startDate: '2027-04-01', endDate: '2028-03-31', historyStart: '2025-04-01' }),
    'Năm tài chính 04/2025 – 03/2026');
  assert.equal(planning.coverageLabel({
    status: 'Published', period: 'year', startDate: '2027-02-01', endDate: '2027-12-31',
    activeMonths: ['2027-02-01', '2027-03-01'],
  }), 'Đang áp dụng 2/11 tháng');
});

test('effective-date minimum changes at Vietnam midnight, including year boundaries', () => {
  assert.equal(dates.minimumVersionDate(undefined, new Date('2026-12-31T16:59:59Z')), '2027-01-01');
  assert.equal(dates.minimumVersionDate(undefined, new Date('2026-12-31T17:00:00Z')), '2027-01-02');
  assert.equal(dates.minimumVersionDate('2027-01-04T17:00:00Z', new Date('2026-12-31T17:00:00Z')), '2027-01-06');
  assert.equal(dates.vietnamDate('2026-10-24T17:00:00Z'), '2026-10-25');
});

test('allocation weights accept exact decimal sums and reject misleading rounded sums or blanks', () => {
  for (const values of [['.1', '.2', '.7'], ['0', '.5', '.5'], ['1', '0', '0'], ['1e-3', '.999', '0']])
    assert.equal(validation.validAllocationWeights(values), true);
  for (const values of [['.3333', '.3333', '.3333'], ['.3334', '.3334', '.3333'], ['', '.5', '.5'], ['Infinity', '0', '0'], ['-.1', '.5', '.6']])
    assert.equal(validation.validAllocationWeights(values), false);
});

test('minutes reject blank, fractional, negative and overflowing input', () => {
  for (const value of ['', ' ', '-1', '1.5', 'Infinity', '2147483648']) assert.equal(validation.validMinutes(value), false);
  for (const value of ['0', '120', '2147483647']) assert.equal(validation.validMinutes(value), true);
});

test('transit editor rejects today and fractional minutes before submitting to API', () => {
  const { validateTransitTable } = load('features/config/components/TransitTableSection.tsx', {
    '../useBulkDelete': {},
    '@/shared/ui/ExpandableRecord': {},
    '@/shared/hooks': { useCurrentTime: () => Date.now() }, '@/shared/ui': {}, '@/shared/lib': dates, '../validation': validation, '../hooks': {},
  });
  const row = { minKm: '0', maxKm: '20', handlingMinutes: '60', transitMinutes: '120', cost: '0' };
  const today = dates.vietnamDate();
  assert.ok(validateTransitTable([row], '20', today, today).length);
  const next = dates.minimumVersionDate(`${today}T00:00:00+07:00`);
  assert.deepEqual(validateTransitTable([row], '20', next, `${today}T00:00:00+07:00`), []);
  assert.ok(validateTransitTable([{ ...row, handlingMinutes: '1.5' }], '20', next, `${today}T00:00:00+07:00`).length);
});

test('ETA handler blocks duplicate slots and blank minutes even when invoked directly', () => {
  for (const state of [['', '0', '06:00'], ['60', '0', '06:00, 06:00']]) {
    let i = 0, writes = 0;
    const Button = () => null;
    let rejected = null;
    const validationHook = load('features/config/useSaveValidation.ts', {
      react: { useState: () => [rejected, value => { rejected = value; }] },
    });
    const { RunScheduleSection } = load('features/config/components/RunScheduleSection.tsx', {
      '../useSaveValidation': validationHook,
      react: { useState: () => [state[i++], () => {}], useEffect() {} },
      '@/shared/ui': { Button, Callout: 'div', FormField: 'label', Input: 'input' },
      '../validation': validation,
      '../hooks': { usePublishRunSchedule: () => ({ mutate: () => writes++ }) },
    });
    const render = () => RunScheduleSection({ current: { preparationMinutes: 60, bufferMinutes: 0, dispatchSlotsLocalTime: ['06:00'], timeZone: 'Asia/Ho_Chi_Minh' } });
    const find = node => !node || typeof node !== 'object' ? undefined : node.type === Button ? node : [node.props?.children].flat(Infinity).map(find).find(Boolean);
    const button = find(render());
    assert.ok(!button.props.disabled);
    assert.equal(rejected, null);
    button.props.onClick();
    assert.equal(rejected !== null, true);
    assert.equal(writes, 0);
  }
});

test('shelf-life handler rejects overlapping tiers and today before sending a request', async () => {
  const tier = { scope: 'Sku', productId: 'sku', minRemainingPercent: 0, maxRemainingPercent: 20, discountType: 'Percent', discountValue: 10 };
  for (const [tiers, date] of [[[tier], dates.vietnamDate()], [[tier, { ...tier, minRemainingPercent: 10 }], dates.minimumVersionDate()]]) {
    const state = [tiers, date, '', ''];
    let i = 0, writes = 0, message = '';
    const { ShelfLifeDialog } = load('features/batchpromo/components/ShelfLifeDialog.tsx', {
      '@/shared/pagination/components/PagedRows': { PagedRows: 'pager' },
      react: { useState: () => { const index = i++; return [state[index], value => { if (index === 3) message = value; }]; } },
      '@/shared/ui': { Button: 'button', Callout: 'div', FormField: 'label', Input: 'input', Modal: 'dialog', SearchSelect: 'select', Select: 'select' },
      '@/shared/lib': dates, '@/shared/api/errors': { errorMessage: String },
      '@/features/promos/hooks': { usePromoLookups: () => ({ products: { data: [] }, categories: { data: [] } }) },
      '../hooks': { usePublishShelfLife: () => ({ mutateAsync: async () => writes++ }) },
    });
    const tree = ShelfLifeDialog({ initial: [tier], onClose() {} });
    const publish = tree.props.footer.props.children[1];
    await publish.props.onClick();
    assert.equal(writes, 0);
    assert.ok(message);
  }
});

test('campaign API sends every SKU rule and activation flag in one group request', async () => {
  const calls = [];
  const { promoApi } = load('features/promos/api.ts', {
    '@/features/reports/reportsGraphql': {}, '@/shared/api/http': {
    post: async (url, body) => { calls.push({ url, body }); return [{ id: 'first' }, { id: 'second' }]; },
  } });
  const input = { requestId: 'request', campaignMode: 'PerSku', activateOnSave: true,
    productRules: [{ productId: 'a', minimumQuantity: 10, discountPercent: 5 }, { productId: 'b', minimumQuantity: 30, discountPercent: 7 }] };
  assert.equal((await promoApi.create(input)).id, 'first');
  assert.deepEqual(calls, [{ url: '/promotions/campaigns', body: input }]);
});

test('campaign form reuses its request ID after a lost response and changes it for edited input', async () => {
  const today = dates.vietnamDate();
  const state = ['Campaign retry', today, dates.addDays(today, 2), 'PerSku',
    [{ productId: 'a', minimumQuantity: '10', discountPercent: '5' }, { productId: 'b', minimumQuantity: '30', discountPercent: '7' }],
    '', '', [], [], '', false];
  const ref = { current: null };
  const calls = [];
  let index = 0;
  const { PromoFormPage } = load('features/promos/pages/PromoFormPage.tsx', {
    './promoForm.css': {},
    '../components/PromoSelectionModal': { PromoSelectionModal: 'PromoSelectionModal' },
    react: { useState: () => [state[index++], () => {}], useRef: () => ref },
    '@/shared/router/compat': { useNavigate: () => () => {} },
    '@/shared/lib': dates, '@/shared/api/errors': { errorMessage: String },
    '@/shared/ui': Object.fromEntries(['Button', 'Callout', 'Card', 'Checkbox', 'DataTable', 'FormField', 'Input', 'PageHeader', 'SearchSelect', 'Select'].map(key => [key, key])),
    '../hooks': { usePromoLookups: () => ({ products: { data: [] }, retailers: { data: [] } }),
      useCreatePromo: () => ({ mutateAsync: async input => { calls.push(input); throw new Error('Response lost'); } }) },
  });
  const find = node => !node || typeof node !== 'object' ? undefined : node.type === 'Button' && node.props.children === 'Lưu và kích hoạt' ? node : [node.props?.children].flat(Infinity).map(find).find(Boolean);
  const button = find(PromoFormPage());
  await button.props.onClick(); await button.props.onClick();
  assert.equal(calls.length, 2);
  assert.match(calls[0].requestId, /^[a-f0-9-]{36}$/);
  assert.equal(calls[0].requestId, calls[1].requestId);
  assert.deepEqual(calls[0].productRules.map(rule => rule.discountPercent), [5, 7]);
  state[0] = 'Edited campaign'; index = 0;
  await find(PromoFormPage()).props.onClick();
  assert.notEqual(calls[0].requestId, calls[2].requestId);
});

test('allocation cutoffs accept one to 24 increasing minute-precision local times', () => {
  assert.equal(validation.validAllocationCutoffs(['08:30', '12:15', '18:45']), true);
  assert.equal(validation.validAllocationCutoffs(['00:00', '00:01', '23:59']), true);
  assert.equal(validation.validAllocationCutoffs(['10:00']), true);
  assert.equal(validation.validAllocationCutoffs(['09:00', '13:00']), true);
  for (const slots of [[], Array.from({ length: 25 }, (_, i) => `00:${String(i).padStart(2, '0')}`), ['09:00', '09:00', '17:00'],
    ['13:00', '09:00', '17:00'], ['9:00', '13:00', '17:00'], ['09:00', '13:00', '24:00'],
    ['09:00:00', '13:00', '17:00'], ['', '13:00', '17:00']]) {
    assert.equal(validation.validAllocationCutoffs(slots), false, JSON.stringify(slots));
  }
});
