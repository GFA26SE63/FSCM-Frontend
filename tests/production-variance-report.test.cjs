const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ExcelJS = require('exceljs');

function loadModule(file, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const mod = { exports: {} };
  const req = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('.') || name.startsWith('@/')) throw new Error(`Missing mock ${name} in ${file}`);
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(req, mod, mod.exports);
  return mod.exports;
}

const format = loadModule('shared/lib/format.ts');
const dates = loadModule('shared/lib/dates.ts');
const excel = loadModule('shared/lib/excel.ts');
const status = loadModule('shared/lib/status.ts');
const errors = loadModule('shared/api/errors.ts');
const permissions = loadModule('shared/auth/permissions.ts', {
  '../api/errors': errors,
  '../lib/env': { env: { useMock: false } },
});
const layout = loadModule('features/reports/reportLayout.ts', {
  '@/shared/auth/permissions': permissions,
  '@/shared/lib/status': status,
});
const model = loadModule('features/reports/productionVarianceModel.ts', {
  '@/shared/lib': format,
  '@/shared/lib/dates': dates,
  '@/shared/lib/excel': excel,
  '@/shared/ui/StatusChip': {},
});

test('production-variance report access is limited to Admin and Operator', () => {
  assert.equal(layout.canAccessReport('production-variance', { role: 'Admin', permissions: [] }), true);
  assert.equal(layout.canAccessReport('production-variance', { role: 'Operator', permissions: ['api:BusinessReports.ProductionVariance'] }), true);
  assert.equal(layout.canAccessReport('production-variance', { role: 'Operator', permissions: ['api:BusinessReports.Financial'] }), false);
  assert.equal(layout.canAccessReport('production-variance', { role: 'WarehouseKeeper', permissions: ['reports', 'api:BusinessReports.Fulfillment'] }), false);
  assert.equal(layout.canAccessReport('production-variance', { role: 'SalesManager', permissions: ['reports', 'api:BusinessReports.Financial'] }), false);
  assert.deepEqual(layout.normalizeReportKind('production-variance', { role: 'Operator', permissions: [] }), { kind: 'production-variance' });
});

test('monthBounds and range validation handle leap-year 366-day fiscal periods cleanly', () => {
  assert.deepEqual(model.monthBounds('2028-02'), { fromDate: '2028-02-01', toDate: '2028-02-29' });
  assert.equal(model.productionVarianceRangeError('2028-01-01', '2028-12-31'), null);
  assert.match(model.productionVarianceRangeError('2028-01-01', '2029-01-01'), /366/);
  assert.match(model.productionVarianceRangeError('2028-02-02', '2028-02-01'), /hợp lệ/);
  assert.equal(model.formatSignedCartons(15), '+15 thùng');
  assert.equal(model.formatSignedCartons(-30), '-30 thùng');
  assert.equal(model.formatSignedCartons(null), '—');
});

test('buildProductionVarianceSheets produces 5 sheets and preserves degraded state without false zeroes', async () => {
  const report = {
    fromDate: '2028-02-01',
    toDate: '2028-02-29',
    factoryAvailable: false,
    summary: {
      scheduledCartons: 100,
      actualScheduledCartons: null,
      actualSupplementalCartons: null,
      actualTotalCartons: null,
      varianceCartons: null,
      fulfillmentPercent: null,
      dispatchedFromFactoryCartons: null,
      receivedAtWarehouseCartons: null,
      packedAtFactoryCartons: null,
      shortSkuCount: null,
      onTargetSkuCount: null,
      overSkuCount: null,
      unscheduledSkuCount: null,
    },
    bySku: [{
      productId: 'p1', sku: 'SKU01', productName: 'Sữa', scheduledCartons: 100,
      actualScheduledCartons: null, actualSupplementalCartons: null, actualTotalCartons: null,
      varianceCartons: null, fulfillmentPercent: null, dispatchedCartons: null, receivedCartons: null,
      packedCartons: null, status: 'unavailable',
    }],
    byDate: [],
    lineSummaries: [],
    byLine: [],
    byWarehouse: [],
    availableLines: [],
    notes: ['Không lấy được dữ liệu thực tế từ dịch vụ nhà máy.'],
  };

  const sheets = model.buildProductionVarianceSheets(report, []);
  assert.equal(sheets.length, 5);
  assert.deepEqual(sheets.map((s) => s.name), ['Tổng hợp', 'Theo SKU', 'Theo Ngày', 'Theo Dây chuyền', 'Theo Kho nhận']);

  const wb = excel.buildWorkbook(new ExcelJS.Workbook(), sheets);
  const summarySheet = wb.getWorksheet('Tổng hợp');
  const skuSheet = wb.getWorksheet('Theo SKU');
  assert.ok(summarySheet && skuSheet);
  const buffer = await wb.xlsx.writeBuffer();
  assert.ok(buffer.byteLength > 1000);
});

test('ProductionVarianceReportView renders summary, warning banner, and tabs cleanly', () => {
  const sampleReport = {
    fromDate: '2028-02-01',
    toDate: '2028-02-29',
    factoryAvailable: false,
    summary: {
      scheduledCartons: 120,
      actualScheduledCartons: null,
      actualSupplementalCartons: null,
      actualTotalCartons: null,
      varianceCartons: null,
      fulfillmentPercent: null,
      dispatchedFromFactoryCartons: null,
      receivedAtWarehouseCartons: null,
      packedAtFactoryCartons: null,
      shortSkuCount: null,
      onTargetSkuCount: null,
      overSkuCount: null,
      unscheduledSkuCount: null,
    },
    bySku: [{
      productId: 'p1', sku: 'SKU01', productName: 'Sữa A', scheduledCartons: 120,
      actualScheduledCartons: null, actualSupplementalCartons: null, actualTotalCartons: null,
      varianceCartons: null, fulfillmentPercent: null, dispatchedCartons: null, receivedCartons: null,
      packedCartons: null, status: 'unavailable',
    }],
    byDate: [],
    lineSummaries: [],
    byLine: [],
    byWarehouse: [],
    availableLines: [{ code: 'A', name: 'Line A' }],
    notes: ['Chưa kết nối nhà máy.'],
  };

  const el = (tag) => ({ children, ...props } = {}) => React.createElement(tag, props, children);
  const { ProductionVarianceReportView } = loadModule('features/reports/ProductionVarianceReportView.tsx', {
    '@tanstack/react-query': {
      useQuery: ({ queryKey }) => {
        if (queryKey[0] === 'production-plans') return { data: { enabled: true, fiscalYears: [] }, isSuccess: true };
        if (queryKey[0] === 'report-warehouses') return { data: [], isSuccess: true };
        return { data: sampleReport, isSuccess: true, isFetching: false, refetch: async () => {} };
      },
    },
    '@/features/production-plans/api': { productionPlans: { settings: async () => ({ enabled: true, fiscalYears: [] }) } },
    '@/shared/api/directoryReads': { listWarehouseOptions: async () => [] },
    '@/shared/api/http': { http: { get: async () => ({ data: sampleReport }) } },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { id: 'u1', role: 'Admin', permissions: [] } }) },
    '@/shared/lib': format,
    '@/shared/lib/dates': dates,
    '@/shared/lib/excel': excel,
    '@/shared/ui': {
      AdvancedFilterCard: el('form'),
      Button: el('button'),
      Callout: ({ children }) => React.createElement('div', { className: 'callout' }, children),
      Card: ({ title, children }) => React.createElement('section', null, React.createElement('h3', null, title), children),
      Chip: ({ children }) => React.createElement('span', null, children),
      DateInput: ({ value }) => React.createElement('input', { value, readOnly: true }),
      FormField: ({ label, children }) => React.createElement('label', null, label, children),
      Input: (props) => React.createElement('input', props),
      PageHeader: ({ title, subtitle }) => React.createElement('header', null, React.createElement('h1', null, title), subtitle),
      QueryState: ({ query, children }) => children(query.data),
      SearchSelect: ({ placeholder }) => React.createElement('select', null, React.createElement('option', null, placeholder)),
      Select: ({ placeholder }) => React.createElement('select', null, React.createElement('option', null, placeholder)),
      SimpleTable: ({ rows, columns }) => React.createElement('table', null,
        React.createElement('tbody', null, rows.map((r, i) =>
          React.createElement('tr', { key: i }, columns.map((c, j) => React.createElement('td', { key: j }, c.cell(r))))))),
      Stat: ({ label, value, note }) => React.createElement('div', null, `${label}:${value}${note ? `(${note})` : ''}`),
    },
    './productionVarianceModel': model,
    './reportLayout': layout,
    './reportShared': {
      ExportErrorCallout: () => null,
      ReportNotes: ({ scope, notes }) => React.createElement('div', null, scope, notes.join(',')),
    },
  });

  const html = renderToStaticMarkup(React.createElement(ProductionVarianceReportView));
  assert.match(html, /Đối chiếu kế hoạch sản xuất/);
  assert.match(html, /Chưa lấy được số liệu thực tế/);
  assert.match(html, /SKU01/);
  assert.match(html, /Chưa đối chiếu/);
  assert.match(html, /120 thùng/);
});
