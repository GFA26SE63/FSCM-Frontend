const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../src', file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  return mod.exports;
}

test('order details retry without optional recovery fields on the older API', async () => {
  class ApiError extends Error {
    constructor(status, detail) {
      super(detail);
      Object.assign(this, { status, originalDetail: detail });
    }
  }
  const missingFields = ['allocationRecoveryPriceReduction', 'cancelledByAllocationRecovery'];
  const schemaError = new ApiError(400, missingFields.map((field, index) =>
    `${index + 1}. The field \`${field}\` does not exist on the type \`OrderDetailResult\`.`).join('\n'));
  const order = { id: 'order-id' };
  const makeApi = (graphql) => load('features/orders/api.ts', {
    '@/shared/api/graphql': { graphql },
    '@/shared/api/errors': { ApiError },
    '@/shared/api/http': {},
  }).orderApi;
  const queries = [];
  const olderApi = makeApi(async (query, variables) => {
    queries.push(query);
    assert.deepEqual(variables, { id: order.id });
    if (queries.length === 1) throw schemaError;
    return { entities: { orderRead: order } };
  });
  assert.equal(await olderApi.get(order.id), order);
  assert.equal(queries.length, 2);
  for (const field of missingFields) {
    assert.ok(queries[0].includes(field));
    assert.ok(!queries[1].includes(field));
  }
  const updated = { ...order, allocationRecoveryPriceReduction: 25000, cancelledByAllocationRecovery: false };
  const newerApi = makeApi(async (query) => {
    assert.ok(missingFields.every((field) => query.includes(field)));
    return { entities: { orderRead: updated } };
  });
  assert.equal(await newerApi.get(order.id), updated);
  let calls = 0;
  const forbidden = new ApiError(403, schemaError.originalDetail);
  const restrictedApi = makeApi(async () => {
    calls++;
    throw forbidden;
  });
  await assert.rejects(restrictedApi.get(order.id), (error) => error === forbidden);
  assert.equal(calls, 1);
});

test('order lot totals reconcile only with the recorded lock recovery adjustment', () => {
  const { hasReconciledOfficialTotal } = load('features/orders/priceBreakdown.ts', {});
  const order = {
    officialAmount: 100000,
    allocationRecoveryPriceReduction: 20000,
    lines: [{ allocationFragments: [{ netAmount: 40000 }, { netAmount: 40000 }] }],
  };
  assert.equal(hasReconciledOfficialTotal(order), true);
  assert.equal(hasReconciledOfficialTotal({ ...order, allocationRecoveryPriceReduction: 0 }), false);
  assert.equal(hasReconciledOfficialTotal({ ...order, cancelledByAllocationRecovery: true }), false);
  const empty = { ...order, lines: [{ allocationFragments: [] }] };
  assert.equal(hasReconciledOfficialTotal(empty), false);
  assert.equal(hasReconciledOfficialTotal({ ...empty, cancelledByAllocationRecovery: true }), true);
});

test('configuration reads versioned keys and saves supported values in backend units', async () => {
  const calls = [];
  const { configApi } = load('features/config/api.ts', {
    '@/shared/api/http': { put: async (url, body) => calls.push({ url, body }) },
    '@/shared/api/graphql': { graphql: async query => {
      assert.match(query, /businessConfigurations/);
      return { businessConfigurations: [
      { key: 'allocation.weights', value: { expiry: .7, distance: .2, coverage: .1 } },
      { key: 'allocation.cutoff_times', value: ['08:30', '12:15', '18:45'] },
      { key: 'allocation.service_radius_meters', value: 35000 },
      { key: 'order.order_step_cartons', value: 2 }, { key: 'mlor.default_ratio', value: .4 },
    ] }; } },
  });
  const settings = await configApi.settings();
  assert.equal(settings.dmaxRetailerKm, 35);
  assert.deepEqual(settings.allocationCutoffTimes, ['08:30', '12:15', '18:45']);
  assert.deepEqual(settings.allocation, { wE: .7, wD: .2, wQ: .1 });
  await configApi.saveSettings(settings);
  assert.deepEqual(calls.map(c => c.url), ['/configurations/batch']);
  assert.deepEqual(calls[0].body.entries.map(e => e.key), ['allocation.weights', 'allocation.cutoff_times', 'allocation.service_radius_meters', 'order.order_step_cartons', 'mlor.default_ratio', 'order.completion_grace_days', 'payment.payos_link_lifetime_minutes', 'demo.fast_scan_enabled']);
  assert.deepEqual(calls[0].body.entries[1].value, ['08:30', '12:15', '18:45']);
  assert.equal(calls[0].body.entries[6].value, 0, 'unset PayOS link lifetime saves as 0 = no deadline');
  assert.equal(calls[0].body.entries[7].value, false);
  assert.equal(calls[0].body.entries[2].value, 35000);
  assert.equal(calls[0].body.entries[4].value, .4);
});

test('shipment exception resolution sends current version and a trimmed result', async () => {
  const calls = [];
  const { shipmentsApi } = load('features/shipments/api.ts', { '@/shared/api/http': {
    post: async (url, body) => calls.push({ url, body }),
  }, '@/shared/api/graphql': { graphql: async () => ({}) }, '@/shared/api/errors': class ApiError extends Error {}, './shipmentsGraphql': { fetchShipmentsForOrder: async () => [] } });
  await shipmentsApi.resolveException({ shipment: { id: 'part', version: 7 }, reason: '  Settled shortage  ' });
  assert.deepEqual(calls, [{ url: '/shipments/part/exception/resolve', body: { reason: 'Settled shortage', expectedVersion: 7 } }]);
});

test('allocation explanation displays only stock known at allocation time', () => {
  const Container = ({ children }) => React.createElement('div', null, children);
  const { AllocationTraceDialog } = load('features/orders/components/AllocationTraceDialog.tsx', {
    '@/shared/ui': { Button: Container, Modal: Container, Callout: Container, Tabs: () => null,
      SimpleTable: ({ rows, columns }) => React.createElement('div', { 'data-table': true },
        React.createElement('div', null, columns.map(c => React.createElement('span', { key: c.header }, c.header))),
        rows.map((row, i) => React.createElement('div', { key: i },
          columns.map((c, j) => React.createElement('span', { key: j }, c.cell(row)))))),
    }, '@/shared/lib': { formatDateTime: v => v ?? '—', formatHours: v => v == null ? '—' : `${v} giờ`, formatMoney: String, formatNumber: String, formatPercent: String },
    './AllocationTraceDialog.css': {},
  });
  const order = {
    orderCode: 'DH-001024', lines: [{ id: 'line', sku: 'SKU001', productName: 'Bánh tươi', quantity: 10, allocationFragments: [
      { allocationId: 'allocation', batchId: 'selected', batchCode: 'CHOSEN-LOT', warehouseCode: 'WH-A', sequence: 1, quantity: 10,
        estimatedArrivalAt: 'SELECTED-ETA', remainingLifeHoursAtArrival: 54, distanceMeters: 10000,
        weightedScore: .6, baseUnitPrice: 221, shelfLifeDiscountPerUnit: 11, finalUnitPrice: 210 },
    ], mlor: { sourceScope: 'CategoryDefault', minimumLifeRatio: .25, minimumLifeHours: 42, sourceVersion: 1 } }],
    allocationAudit: { weights: { shelfLife: .7, distance: .2, coverage: .1, maximumDistanceMeters: 35000 }, lines: [
      { lineId: 'line', totalShelfLifeHours: 72, filters: [
        { batchId: 'selected', warehouseCode: 'WH-A', batchCode: 'SELECTED-BATCH', stage: 'Delivery', passed: true,
          reason: 'Eligible', estimatedArrivalAt: 'SELECTED-ETA', remainingShelfLifeHours: 54,
          requiredShelfLifeHours: 42, availableQuantity: 16, distanceMeters: 21000 },
        { batchId: 'stock', warehouseCode: 'WH-A', batchCode: 'NO-STOCK-BATCH', stage: 'Pool', passed: false, reason: 'NoRemainingQuantity' },
        { batchId: 'delivery', warehouseCode: 'WH-A', batchCode: 'REJECTED-BATCH', stage: 'Pool', passed: true, reason: 'Eligible' },
        { batchId: 'route', warehouseCode: 'WH-A', batchCode: 'NO-ROUTE-BATCH', stage: 'Pool', passed: true, reason: 'Eligible' },
        { batchId: 'delivery', warehouseCode: 'WH-A', batchCode: 'REJECTED-BATCH', stage: 'Delivery', passed: false, reason: 'BelowMlor', estimatedArrivalAt: 'ETA', remainingShelfLifeHours: 0, requiredShelfLifeHours: 42 },
        { batchId: 'delivery', warehouseCode: 'WH-A', batchCode: 'REJECTED-BATCH', stage: 'Distance', passed: true, reason: 'Eligible' },
        { batchId: 'route', warehouseCode: 'WH-A', batchCode: 'NO-ROUTE-BATCH', stage: 'Distance', passed: false, reason: 'RouteUnavailable' },
      ],
        scores: [{ iteration: 2, rank: 1, batchId: 'selected', batchCode: 'SELECTED-BATCH', remainingDemand: 4,
          shelfLifeScore: .6, distanceScore: .4, coverageScore: 1, weightedScore: .6, selected: true, selectedQuantity: 4 }] },
    ] },
  };
  const render = order => renderToStaticMarkup(React.createElement(AllocationTraceDialog, { open: true, onClose() {}, order }));
  const html = render(order);
  assert.equal([...html.matchAll(/<details\b[^>]*class="allocation-disclosure"/g)].length, 2);
  assert.doesNotMatch(html, /<details\b[^>]*\bopen\b/);
  const result = html.slice(0, html.indexOf('<details'));
  assert.match(result, /Kết quả phân bổ/);
  assert.match(result, /CHOSEN-LOT/);
  assert.equal([...html.matchAll(/CHOSEN-LOT/g)].length, 1);
  assert.match(result, /SELECTED-ETA/);
  assert.match(result, /54 giờ/);
  assert.match(result, /210/);
  assert.doesNotMatch(result, /REJECTED-BATCH/);
  assert.match(html, /Lọc lô hàng/);
  assert.match(html, /mặc định danh mục \(v1\)/);
  assert.match(html, /Chấm điểm theo lượt/);
  assert.equal([...html.matchAll(/REJECTED-BATCH/g)].length, 1);
  assert.doesNotMatch(html, /NO-ROUTE-BATCH|NO-STOCK-BATCH/);
  assert.match(html, /1 lô đủ điều kiện · 1 lô bị loại/);
  assert.match(html, /Có thể cấp lúc phân bổ \(thùng\)/);
  assert.match(html, /<strong>16<\/strong>/);
  assert.match(html, /<span class="muted">Chưa lưu<\/span>/);
  assert.match(html, /ETA<\/span><span>0 \/ 42 giờ/);
  assert.match(html, /HSD dưới ngưỡng/);
  assert.match(html, /Cách tính điểm<\/div><dialog class="allocation-formula-popup"/);
  assert.match(html, /<dialog[^>]*>.*Nếu tổng HSD ≤ HSD yêu cầu thì điểm bằng 1.*<\/dialog><details/);
  assert.match(html, /data-table=.*1 − \(54 − 42\) \/ \(72 − 42\) → 0.6/);
  assert.match(html, /1 − 21000 m \/ 35000 m → 0.4/);
  assert.match(html, /min\(16, 4\) \/ 4 → 1/);
  const savedLine = order.allocationAudit.lines[0];
  const oldAudit = render({ ...order, allocationAudit: { ...order.allocationAudit, lines: [{
    ...savedLine, totalShelfLifeHours: undefined, filters: savedLine.filters.slice(1),
  }] } });
  assert.match(oldAudit, /Nhật ký phân bổ này thiếu một số đầu vào/);
  assert.match(oldAudit, /Một số lô chưa có số Có thể cấp được lưu lúc phân bổ/);
  assert.doesNotMatch(oldAudit, /<strong>≥ 4<\/strong>/);
  assert.match(oldAudit, /1 − 10000 m \/ 35000 m/);
  assert.match(oldAudit, /4 \/ 4 → 1/);

  const oldPartial = render({ ...order, allocationAudit: { ...order.allocationAudit, lines: [{
    ...savedLine, filters: savedLine.filters.slice(1),
    scores: [{ ...savedLine.scores[0], remainingDemand: 5, selectedQuantity: 3, coverageScore: .6 }],
  }] } });
  assert.match(oldPartial, /<span class="muted">Chưa lưu<\/span>/);
  assert.doesNotMatch(oldPartial, /<strong>3<\/strong>/);
  assert.doesNotMatch(oldPartial, /<strong>≥ 3<\/strong>/);
  assert.match(html, /SELECTED-BATCH/);
  assert.match(html, /Chọn 4 thùng/);
  assert.match(html, /35 km/);

  const legacy = render({ ...order, allocationAudit: null });
  assert.match(legacy, /CHOSEN-LOT/);
  assert.match(legacy, /Chưa có nhật ký lọc và chấm điểm/);
  assert.doesNotMatch(legacy, /<details/);

  const unallocated = render({ ...order, lines: [{ ...order.lines[0], allocationFragments: [] }] });
  assert.match(unallocated, /Chưa có lô được cấp cho dòng này/);
  assert.doesNotMatch(unallocated, /CHOSEN-LOT/);
});
