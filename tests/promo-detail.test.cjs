const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => Object.hasOwn(mocks, name)
    ? mocks[name]
    : name === '@/shared/api/http' ? {}
    : name === '@/shared/api/graphql' ? { graphql: async () => ({ entities: { promotionReads: [] } }) } : require(name), module, module.exports);
  return module.exports;
}

test('promotion detail batches exact selected product IDs, including inactive and rule-only IDs', async () => {
  const calls = [];
  const { promoApi } = load('features/promos/api.ts', {
    '@/features/reports/reportsGraphql': {}, '@/shared/api/graphql': {
    graphql: async (query, variables) => { calls.push({ query, variables }); return { entities: { products: {
      nodes: variables.ids.map(id => ({ id, status: 'Inactive' })), pageInfo: { hasNextPage: false }
    } } }; },
  } });
  const rows = await promoApi.appliedProducts({ productIds: ['beyond-page-one', 'beyond-page-one'], productRules: [{ productId: 'rule-only' }] });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].variables.ids, ['beyond-page-one', 'rule-only']);
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => row.status === 'Inactive'));
});

test('selected customer scope uses exact IDs and does not broaden after an inaccessible lookup', async () => {
  const calls = [];
  const forbidden = new Error('Forbidden');
  const { promoApi } = load('features/promos/api.ts', {
    '@/features/reports/reportsGraphql': {}, '@/shared/api/graphql': {
    graphql: async (_, vars) => { calls.push(vars.ids); if (vars.ids.includes('restricted')) throw forbidden;
      return { entities: { retailerProfiles: { items: [{ id: 'r1', contactName: 'Contact', status: 'Inactive' }], totalCount: 1 } } }; },
  } });
  assert.equal((await promoApi.appliedRetailers(['r1']))[0].contactName, 'Contact');
  await assert.rejects(promoApi.appliedRetailers(['restricted']), error => error === forbidden);
  assert.deepEqual(calls, [['r1'], ['restricted']]);
});

test('all-customer pickers follow GraphQL pages and preserve active-only applied scope', async () => {
  const calls = [];
  const { promoApi } = load('features/promos/api.ts', {
    '@/features/reports/reportsGraphql': {}, '@/shared/api/graphql': {
    graphql: async (_, vars) => { calls.push(vars); return { entities: { retailerProfiles: { totalCount: 101,
      items: vars.page === 1 ? Array.from({ length: 100 }, (_, i) => ({ id: String(i) })) : [{ id: 'last' }] } } }; },
  } });
  assert.equal((await promoApi.appliedRetailers([])).length, 101);
  assert.deepEqual(calls.map(call => call.page), [1, 2]);
  assert.ok(calls.every(call => call.status === 'Active' && call.ids === null));
});

test('lookup pagination rejects duplicate rows and incomplete selected-ID responses', async () => {
  for (const nodes of [[{ id: 'a' }, { id: 'a' }], []]) {
    const { promoApi } = load('features/promos/api.ts', {
    '@/features/reports/reportsGraphql': {}, '@/shared/api/graphql': {
      graphql: async () => ({ entities: { products: { nodes, pageInfo: { hasNextPage: false } } } }),
    } });
    await assert.rejects(promoApi.appliedProducts({ productIds: ['a'], productRules: [] }));
  }
});
const products = [
  { id: 'p1', sku: 'SKU001', name: 'Sữa tươi', categoryName: 'Sữa', unit: 'Thùng', status: 'Published' },
  { id: 'p2', sku: 'SKU002', name: 'Sữa chua', categoryName: 'Sữa', unit: 'Thùng', status: 'Inactive' },
];
const customers = [{ id: 'r1', code: '10004127', name: 'An Phú', contactName: 'Nguyễn An',
  phone: '0901000006', email: 'shop@example.test', address: 'Địa chỉ cửa hàng', salesGroupCode: 'HCM-A', creditTermDays: 14, status: 'Active' }];
const promotion = { id: 'promo', code: 'KM-001', name: 'Demo', campaignMode: 'ProductGroup', isActive: true,
  minimumQuantity: 10, discountPercent: 50, startAt: '2026-11-12T00:00:00Z', endAt: '2026-12-13T00:00:00Z',
  productIds: ['p1', 'p2'], categoryIds: [], retailerIds: ['r1'] };

function renderDetail(p = promotion, overrides = {}) {
  const tables = [];
  const actions = [];
  const tableKeys = [];
  const targets = Object.fromEntries(Object.entries({ products, retailers: customers, categories: [] }).map(([key, data]) =>
    [key, { data, refetch() {}, ...overrides[key] }]));
  const wrap = ({ title, children, actions: buttons }) => React.createElement('section', null, title, buttons, children);
  const { PromoDetailPage } = load('features/promos/pages/PromoDetailPage.tsx', {
    './promoDetail.css': {},
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role: 'Admin' } }) },
    '@/shared/auth/permissions': { hasScreen: () => true },
    '@/features/reports/reportLayout': { canAccessReport: () => true },
    '@/shared/pagination': { useRestPagination: ({ initialSort }) => ({ page: 1, pageSize: 10, sort: initialSort }) },
    '@/shared/router/listState': { paramName: (prefix, key) => prefix + '.' + key, useStringParam: () => ['', () => {}] },
    '@/shared/router/compat': { useParams: () => ({ id: p.id }), useNavigate: () => () => {} },
    '@/shared/lib/exportPages': {}, '../api': { promoApi: {} },
    '../hooks': { usePromo: () => ({ data: p }), usePromoTargets: () => targets,
      usePausePromo: () => ({}), useActivatePromo: () => ({}),
      usePromoUsage: () => ({ data: { items: [], totalCount: 0, summary: { appliedOrderCount: 0, totalQuantity: 0, totalDiscountAmount: 0 } }, isLoading: false }) },
    '../status': { promoStatus: () => 'Running' },
    '@/shared/lib': { ...load('shared/lib/format.ts'), ...load('shared/lib/dates.ts'), statusLabel: (_, value) => value, statusLabels: { order: { Completed: 'Hoàn tất' } } },
    '@/shared/ui': {
      QueryState: ({ query, children }) => {
        const view = children(query.data);
        tableKeys.push(...React.Children.toArray(view.props.children).filter(child => child.props?.columns).map(child => child.key));
        return view;
      }, Card: wrap, PageHeader: wrap,
      Callout: ({ children }) => React.createElement('p', null, children), StatusChip: () => null,
      Fields: ({ items }) => React.createElement('dl', null, items.map(item => React.createElement('div', { key: item.label }, item.label, ': ', item.value))),
      Button: props => { actions.push(props); return React.createElement('button', null, props.children); },
      Stat: () => null, SearchSelect: () => null,
      DataTable: props => {
        tables.push(props);
        return React.createElement('table', null,
          React.createElement('thead', null, React.createElement('tr', null, props.columns.map(c => React.createElement('th', { key: c.key }, c.header)))),
          React.createElement('tbody', null, (props.rows ?? []).map(row => React.createElement('tr', { key: row.id },
            props.columns.map(c => React.createElement('td', { key: c.key }, c.text ? c.text(row) : row[c.key]))))));
      },
    },
  });
  return { html: renderToStaticMarkup(React.createElement(PromoDetailPage)), tables, actions, tableKeys };
}

test('SKU, category and customer tables keep distinct identities across loading and conditional category changes', () => {
  const withoutCategories = renderDetail();
  const withCategories = renderDetail({ ...promotion, categoryIds: ['category'] });
  const loading = renderDetail({ ...promotion, categoryIds: ['category'] }, { products: { data: undefined, isLoading: true } });
  assert.equal(withCategories.tableKeys.length, 3);
  assert.equal(new Set(withCategories.tableKeys).size, 3);
  assert.deepEqual(loading.tableKeys, withCategories.tableKeys);
  assert.equal(withoutCategories.tableKeys[0], withCategories.tableKeys[0]);
  assert.equal(withoutCategories.tableKeys[1], withCategories.tableKeys[2]);
  for (const rendered of [withoutCategories, withCategories, loading]) {
    assert.equal(rendered.tables.filter(table => table.title === 'Danh sách SKU áp dụng').length, 1);
  }
});

test('detail presents separate searchable product/customer tables with full customer fields and inactive selected products', () => {
  const { html, tables } = renderDetail();
  assert.equal(tables.length, 2);
  assert.equal(tables[0].title, 'Danh sách SKU áp dụng');
  assert.ok(html.includes('Báo cáo khuyến mãi'));
  assert.ok(!html.includes('Đơn hàng đã sử dụng &amp; Hiệu quả khuyến mãi'));
  assert.equal(tables[0].rows.length, 2);
  assert.ok(tables.slice(0, 2).every(table => table.pageSize === 5 && table.searchPlaceholder));
  assert.ok(tables[0].matchesSearch(products[0], 'SUA TUOI'));
  assert.ok(tables[1].matchesSearch(customers[0], 'NGUYEN AN'));
  assert.deepEqual(tables[0].filters.map(filter => filter.label), ['Danh mục', 'Trạng thái']);
  assert.deepEqual(tables[1].filters.map(filter => filter.label), ['Nhóm bán hàng', 'Trạng thái']);
  for (const value of ['SKU001', 'SKU002', 'Sữa tươi', 'Sữa chua', 'Thùng', 'Inactive', '10004127', 'Nguyễn An',
    '0901000006', 'shop@example.test', 'Địa chỉ cửa hàng', 'HCM-A', '14 ngày']) assert.ok(html.includes(value), value);
  assert.ok(!html.includes('SKU001 · Sữa tươi, SKU002'));
  assert.ok(html.includes('Tổng số lượng tối thiểu của nhóm'));
});

test('per-SKU detail renders each saved rule rather than the shared group threshold', () => {
  const { tables, html } = renderDetail({ ...promotion, campaignMode: 'PerSku', productRules: [
    { productId: 'p1', minimumQuantity: 10, discountPercent: 5 },
    { productId: 'p2', minimumQuantity: 30, discountPercent: 7 },
  ] });
  const minimum = tables[0].columns.find(c => c.key === 'minimumQuantity');
  const discount = tables[0].columns.find(c => c.key === 'discountPercent');
  assert.equal(minimum.text(products[1]), '30');
  assert.equal(discount.text(products[1]), '7%');
  assert.ok(!html.includes('Tổng số lượng tối thiểu của nhóm'));
});

test('single-SKU legacy response displays its saved threshold and discount without needing campaignMode', () => {
  const { tables, html } = renderDetail({ ...promotion, campaignMode: undefined, productIds: ['p1'], minimumQuantity: 42, discountPercent: 9 });
  assert.equal(tables[0].columns.find(c => c.key === 'minimumQuantity').text(products[0]), '42');
  assert.equal(tables[0].columns.find(c => c.key === 'discountPercent').text(products[0]), '9%');
  assert.ok(!html.includes('Tổng số lượng tối thiểu của nhóm'));
});

test('all-customer scope displays rows, while failed detail lookups hide stale rows and can be retried', () => {
  const all = renderDetail({ ...promotion, retailerIds: [] });
  assert.ok(!all.html.includes('tất cả cửa hàng đủ điều kiện'));
  assert.equal(all.tables[1].rows.length, 1);
  let retries = 0;
  const error = new Error('offline');
  const failed = renderDetail(promotion, { retailers: { error, refetch: () => { retries++; } } });
  assert.equal(failed.tables[1].error, error);
  assert.equal(failed.tables[1].rows, undefined);
  failed.tables[1].reloadAction.props.onClick();
  assert.equal(retries, 1);
});
