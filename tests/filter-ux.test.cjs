const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');

function load(file, mocks = {}) {
  const code = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((n) => (n in mocks ? mocks[n] : require(n)), module, module.exports);
  return module.exports;
}

test('dispatch sort: newest/oldest by Sales Order createdAt, stable ties', () => {
  const { sortExportOrders } = load('features/shipments/exportList.ts', { '@/shared/api/errors': {}, './types': {} });
  const o = (id, code, createdAt) => ({ id, orderCode: code, createdAt });
  const rows = [o('3', 'SO-2', '2026-01-02T00:00:00Z'), o('1', 'SO-1', '2026-01-01T00:00:00Z'), o('2', 'SO-3', '2026-01-02T00:00:00Z')];
  assert.deepEqual(sortExportOrders(rows, 'newest').map((r) => r.id), ['3', '2', '1']);
  assert.deepEqual(sortExportOrders(rows, 'oldest').map((r) => r.id), ['1', '3', '2']);
});

test('dispatch page: two order-sort options, no shipment sort, searchable warehouse and region names', () => {
  const s = read('features/shipments/pages/OrderReadinessPage.tsx');
  assert.ok(!/shipmentSort|Sắp xếp phiếu giao/.test(s));
  assert.match(s, /label: 'Mới nhất'[\s\S]*label: 'Cũ nhất'/);
  assert.ok(!/codeAsc|codeDesc/.test(s));
  assert.match(s, /useWarehouseFilterOptions\(\)/);
  assert.match(s, /regionId: filter\('region', regionOptions/);
  assert.match(s, /warehouseId: filter\('wh', warehouseOptions/);
  assert.match(s, /label: 'Vùng'.*searchable: true/);
  assert.match(s, /label: 'Kho'.*searchable: true/);
});

test('transfer requests filter by dispatch status including assignments still marked approved', () => {
  const rows = [
    { id: 'pending', status: 'Approved', assignedAt: null },
    { id: 'assigned', status: 'Approved', assignedAt: '2026-12-03T10:00:00Z' },
    { id: 'shipped', status: 'InTransit' },
    { id: 'failed', status: 'DeliveryFailed' },
  ].map(row => ({ ...row, requestedAt: '2026-12-03T09:00:00Z' }));
  const render = tab => {
    const page = { rows: tab === 'requests' ? rows : [], totalCount: tab === 'requests' ? rows.length : 0, page: 1 };
    const { OrderReadinessPage } = load('features/shipments/pages/OrderReadinessPage.tsx', {
      react: { useState: initial => [initial, () => {}] },
      '@tanstack/react-query': { useQuery: () => ({ data: page }), useQueryClient: () => ({}), useMutation: () => ({}) },
      '@/shared/ui': { PageHeader: 'header', Tabs: 'tabs', Stat: 'stat', DataTable: 'table', QueryState: 'query' },
      '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role: 'Operator' } }) },
      '@/shared/auth/permissions': { hasOperation: () => true },
      '@/shared/router/listState': { paramName: (scope, key) => scope + '.' + key,
        useQueryParams: () => ({ params: new URLSearchParams() }), useEnumParam: (key, _options, fallback) => [key === 'transport' ? 'transfer' : key === 'transportTab' ? tab : fallback, () => {}] },
      '@/features/warehouses/hooks': { useWarehouseFilterOptions: () => ({ data: [] }) },
      '@/features/warehouses/components/WarehouseRegionFilters': { getRegionOptions: () => [] },
      '@/shared/pagination': { useRestPagination: () => ({ page: 1, pageSize: 10, search: '', pagingProps: {} }) }, '@/shared/api/graphql': {}, '@/shared/api/errors': {}, '@/shared/lib/dates': {},
      '@/shared/lib/exportPages': {},
      '../api': { shipmentsApi: {} }, '../hooks': {}, '../components/ExportOrderCard': {},
      '../components/TransferDispatchGoods': {}, '../components/PickingShortageQueue': {},
      '../components/ReplacementDispatchQueue': {}, '../exportList': {},
    });
    const panel = OrderReadinessPage().props.children.find(node => node?.props?.tab === tab);
    return panel.type(panel.props).props.children.find(node => node?.type === 'table').props;
  };
  const requests = render('requests');
  const filter = requests.filters.find(item => item.param === 'status');
  assert.deepEqual(filter.options.map(item => item.value), ['Requested', 'Approved', 'Assigned', 'InTransit', 'DeliveryFailed']);
  assert.deepEqual(requests.rows.map(filter.value), ['Approved', 'Assigned', 'InTransit', 'DeliveryFailed']);
  assert.equal(requests.columns.find(column => column.key === 'status').text(rows[1]), 'Đã phân công');
  assert.equal(requests.columns.find(column => column.key === 'status').text(rows[3]), 'Giao thất bại');
  assert.deepEqual(render('history').filters.find(item => item.param === 'status').options.map(item => item.value), ['Received', 'Rejected']);
});

test('warehouse filter changes reset cursors and combine warehouse and region', () => {
  const writes = [];
  const { useWarehouseListFilters } = load('features/warehouses/components/WarehouseListFilters.tsx', {
    '@/shared/ui': {}, '@/shared/lib/dateSort': {}, './WarehouseRegionFilters': {},
    '@/shared/pagination': { PAGINATION_RESETS: ['page', 'before', 'after'] },
    '@/shared/router/listState': {
      paramName: (scope, key) => scope + '.' + key,
      useQueryParams: () => ({
        params: new URLSearchParams('returns.region=region-1&returns.warehouse=warehouse-2&returns.date=oldest&returns.status=Posted'),
        setParams: update => writes.push(update),
      }),
    },
  });
  const filters = useWarehouseListFilters('returns', [
    { id: 'warehouse-1', name: 'Kho 1', regionId: 'region-1' },
    { id: 'warehouse-2', name: 'Kho 2', regionId: 'region-1' },
    { id: 'warehouse-3', name: 'Kho 3', regionId: 'region-2' },
  ], [{ value: 'Posted', label: 'Đã ghi sổ' }]);
  assert.equal(filters.matchesWarehouse('warehouse-1'), false);
  assert.equal(filters.matchesWarehouse('warehouse-2'), true);
  assert.equal(filters.matchesWarehouse('warehouse-3'), false);
  assert.equal(filters.date, 'oldest');
  assert.equal(useWarehouseListFilters('returns', []).status, '');
  filters.update('status', 'Posted');
  assert.deepEqual(writes[0], { 'returns.page': null, 'returns.before': null, 'returns.after': null, 'returns.status': 'Posted' });
  filters.clear();
  assert.equal(writes[1]['returns.region'], null);
  assert.equal(writes[1]['returns.date'], null);
});

test('replacement dispatch filters and ascending order go to GraphQL before cursor paging', async () => {
  const requests = [];
  const queries = [];
  const { ReplacementDispatchQueue } = load('features/shipments/components/ReplacementDispatchQueue.tsx', {
    '@tanstack/react-query': { useQuery: options => { queries.push(options); return {}; } },
    '@/features/warehouses/hooks': { useWarehouseFilterOptions: () => ({ data: [] }) },
    '@/features/warehouses/components/WarehouseListFilters': {
      useWarehouseListFilters: () => ({ warehouse: 'warehouse', region: 'region', search: '  Xe A  ', status: 'Received', date: 'oldest' }),
      WarehouseListFilters: 'filters',
    },
    '@/shared/api/graphql': { graphql: async (query, variables) => {
      requests.push({ query, variables });
      return { entities: { rows: { nodes: [], pageInfo: {}, totalCount: 0 } } };
    } },
    '@/shared/pagination': { parsePageSize: () => 20, useCursorPagination: () => ({}) },
    '@/shared/router/listState': {
      paramName: (scope, key) => scope + '.' + key, useStringParam: () => ['', () => {}],
      useQueryParams: () => ({ params: new URLSearchParams('replacement-dispatch-history.after=cursor') }),
    },
    '@/shared/lib/exportPages': {},
    '@/shared/ui/ListExcelButton': { ListExcelButton: 'export-button' },
    '@/shared/ui': {}, '@/shared/lib/dates': {}, './ShipmentOperations': {},
    './ExportOrderCard': { PART_STATUS: {
      Received: { label: 'Đã nhận' }, ClosedUndelivered: { label: 'Đã chốt ngừng giao' },
      Issued: { label: 'Chờ điều phối' }, Delivering: { label: 'Đang giao hàng' }, Exception: { label: 'Ngoại lệ' },
    } },
  });
  ReplacementDispatchQueue({ tab: 'history' });
  await queries[0].queryFn();
  assert.match(requests[0].query, /replacementDispatches\(first: 20, after: \$cursor/);
  assert.match(requests[0].query, /order: \[\{ createdAt: ASC \}, \{ id: ASC \}\]/);
  assert.deepEqual(requests[0].variables, { cursor: 'cursor', history: true, issuedOnly: false, warehouseId: 'warehouse', regionId: 'region', search: 'Xe A', status: 'Received' });

  const issuedHistory = ReplacementDispatchQueue({ tab: 'history', issueHistory: true });
  assert.equal(issuedHistory.props.children[0].props.searchPlaceholder, 'Mã phiếu hoặc mã đơn');
  assert.ok(issuedHistory.props.children[0].props.statusOptions.some(option => option.value === 'Issued'));
  await queries[2].queryFn();
  assert.match(requests[1].query, /order: \[\{ issuedAt: ASC \}, \{ id: ASC \}\]/);
  assert.deepEqual(requests[1].variables, { cursor: null, history: true, issuedOnly: true, warehouseId: 'warehouse', regionId: 'region', search: 'Xe A', status: 'Received' });
});

test('batches page separates its page heading and the title inside the list', () => {
  const b = read('features/batches/pages/BatchesPage.tsx');
  const css = read('shared/ui/styles.css');
  const d = read('shared/ui/DataTable.tsx');
  assert.match(b, /<PageHeader title="Quản lý lô hàng"/);
  assert.match(b, /title="Danh sách lô hàng"/);
  assert.match(b, /filterClassName="batches-filter-card"/);
  assert.match(css, /\.batches-filter-card \.filter-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.equal((b.match(/HSD (tăng|giảm) dần/g) || []).length, 2);
  assert.ok(!/Mặc định|Mới nhất|Cũ nhất/.test(b));
  assert.ok(!/Xóa bộ lọc/.test(b)); // single reset lives in the shared card
  assert.match(b, /sortSlot=/);
  assert.match(d, /!sortSlot && \(/); // custom sort suppresses the default control
  assert.ok(d.indexOf('Sắp xếp danh sách', d.indexOf('{sortSlot}')) < d.indexOf('</section>'));
  const listCard = d.split('<section className="card data-table-card">')[1]?.split('</section>')[0] ?? '';
  assert.match(listCard, /\{titleRow\}\s*<div className=\{[^>]*tbl-wrap[^>]*\}>\s*<table/);
  assert.ok(listCard.indexOf('<PaginationControls') > listCard.indexOf('</table>'));
  // title/sort slot are rendered in the filter card, before the table
  assert.ok(d.indexOf('{sortSlot}') < d.indexOf('</section>'));
  assert.match(css, /\.page-hd \.page-title[^}]*font-size: clamp\(24px, 2vw, 30px\)/);
});

test('warehouse pages: every filter block uses the shared Bộ lọc nâng cao card', () => {
  const w = read('features/warehouse-work/index.tsx');
  const f = read('features/warehouse-work/FactoryPending.tsx');
  assert.equal((w.match(/<AdvancedFilterCard/g) || []).length, 5); // trace + inbound + 2 outbound + transfer
  assert.ok(!/<div className="warehouse-work-filters">/.test(w));
  assert.match(f, /<AdvancedFilterCard className="factory-pending-filters">/);
  const c = read('shared/ui/AdvancedFilterCard.tsx');
  assert.match(c, /card filter-card/);
  assert.match(c, /Bộ lọc nâng cao/);
});

// Structural (AST) check: AdvancedFilterCard must never be a descendant of a Card.
function jsxName(n) { return n.tagName ? n.tagName.getText() : (n.openingElement && n.openingElement.tagName.getText()); }
function analyze(file) {
  const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.ES2020, true, ts.ScriptKind.TSX);
  const found = [];
  (function walk(n) {
    if ((ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && jsxName(n) === 'AdvancedFilterCard') {
      let anc = n.parent, insideCard = false;
      while (anc) { if (ts.isJsxElement(anc) && jsxName(anc) === 'Card') insideCard = true; anc = anc.parent; }
      // siblings: the Card that follows within the same parent element/fragment
      const par = n.parent;
      const sibs = (par.children || []).filter((c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c));
      found.push({ insideCard, siblingCard: sibs.some((c) => jsxName(c) === 'Card') });
    }
    ts.forEachChild(n, walk);
  })(sf);
  return found;
}

test('AdvancedFilterCard is a sibling of the business Card, never nested in it (AST)', () => {
  const w = analyze('features/warehouse-work/index.tsx');
  const f = analyze('features/warehouse-work/FactoryPending.tsx');
  assert.equal(w.length, 5);
  assert.equal(f.length, 1);
  assert.equal(f[0].siblingCard, true);
  for (const x of [...w, ...f]) {
    assert.equal(x.insideCard, false, 'filter card nested inside a Card');
    }
});
