const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const workflowModule = { exports: {} };
new Function('exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/workflow.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(workflowModule.exports);

const historyModel = (() => {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/receiptHistoryModel.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'module', code)(mod.exports, mod);
  return mod.exports;
})();
function page(states, docs = [], post = async () => ({ data: { document: { id: 'receipt', reason: 'Factory' } } }), {
  workflow = 'inbound', role = 'WarehouseKeeper', scope = ['warehouse'], search = '?new=1', push = () => {},
  factoryRequests = false, warehouses = [], queries = [], setQueryData = () => {}, rememberLocation = () => {}, pathname,
  readGraphql = async () => ({ entities: { warehouseTransfers: { nodes: [], pageInfo: { hasNextPage: false } } } }),
} = {}) {
  let stateIndex = 0;
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/index.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mocks = {
    '@/features/warehouses/components/WarehouseRegionFilters': { WarehouseRegionFilters: 'warehouse-region-filters' },
    '@/features/warehouses/hooks': { useWarehouses: () => ({ data: [] }), useRegions: () => ({ data: [] }) },
    './FactoryCartonReceiving': { FactoryCartonReceiving: 'inspection' },
    './PalletCamera': { PalletCamera: 'camera' },
    './TransferReceipt': { TransferReceipt: 'transfer-receipt' },
    './PickingShortagesPanel': { PickingShortagesPanel: 'picking-shortages' },
    './ProductionRecallsPanel': { ProductionRecallsPanel: 'production-recalls' },
    './PalletPicking': { PalletPicking: 'pallet-picking' },
    './WarehousePalletManager': { WarehousePalletManager: 'pallet-manager' },
    './TransferRequestFields': { TransferRequestRoute: 'transfer-route', TransferRequestBatches: 'transfer-batches' },
    './WarehouseOutboundTabs': { WarehouseOutboundTabs: 'outbound-tabs' },
    './WarehouseInboundTabs': { WarehouseInboundTabs: 'inbound-tabs' },
    './WarehouseReturnsPanel': { WarehouseReturnsPanel: 'warehouse-returns', ReplacementIssuesPanel: 'replacement-issues', RedeliveryIssuesPanel: 'redelivery-issues' },
    '@/features/shipments/components/ReplacementDispatchQueue': { ReplacementDispatchQueue: 'replacement-dispatch' },
    '@/shared/api/graphql': { graphql: readGraphql },
    './FactoryPending': { FactoryPending: 'pending' },
    './FactoryReceiptHistory': { FactoryReceiptHistory: 'receipt-history' },
    './receiptHistoryModel': historyModel,
    './FactorySupplementPanel': { FactorySupplementAction: 'factory-supplement' },
    './DocumentQuarantinePanel': { DocumentQuarantinePanel: 'document-quarantine' },
    './workflow': workflowModule.exports,
    './warehouse-work.css': {},
    '@/features/inventory/inventoryGraphql': {},
    '@/features/qr-labels/api': {},
    react: { useState: () => {
      const index = stateIndex++;
      return [states[index], value => { states[index] = value; }];
    }, useRef: value => ({ current: value }) },
    '@tanstack/react-query': {
      useQuery: options => { queries.push(options); return options.queryKey[0] === 'warehouse-documents' ? { data: docs }
        : options.queryKey[1] === 'warehouses' ? { data: warehouses } : { data: [] }; },
      useQueryClient: () => ({ invalidateQueries: async () => {}, setQueryData }),
    },
    '@/shared/auth/permissions': { hasOperation: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true, hasScreen: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role, permissions: role === 'WarehouseKeeper' ? ['api:WarehouseDocuments.Post', 'warehouse-inbound', 'warehouse-outbound', 'warehouse-transfers', 'warehouse-factory-requests'] : [], scope: { warehouseIds: scope } } }) },
    '@/shared/api/http': { get() {}, http: { post } },
    '@/shared/api/errors': { errorMessage: e => e.message },
    '@/shared/ui': { Button: 'button', Card: 'section', ConfirmDialog: 'confirm-dialog', PageHeader: 'header', QueryState: 'query', SimpleTable: 'table', SearchSelect: 'search-select' },
    '@/shared/lib/excel': { downloadExcel: async () => {} },
    '@/features/receipts/api': { receiptApi: {} }, '@/features/runpicking/pickingGraphql': { fetchPickingListPage: async () => ({ rows: [], totalCount: 0, pageInfo: {} }), PAGE_SIZES: [10, 20, 50] },
    '@/features/factory-traceability': { TraceLookup: 'trace' },
    '@/shared/lib/dates': { formatDate: x => x, formatInstantDateTime: x => x },
    '@/shared/router/listState': { useStringParam: name => {
      const fallback = ['region', 'destinationWarehouse', 'destinationRegion'].includes(name) ? '' : states[stateIndex++];
      return [new URLSearchParams(search).get(name) ?? fallback, () => {}];
    }, rememberLocation },
    'react-router-dom': { Link: 'a', Redirect: 'redirect', useHistory: () => ({ push }), useLocation: () => ({ search: pathname ? search : '', pathname: pathname ?? workflowModule.exports.warehouseScreens[workflow].path + (search === '?new=1' ? '/new' : '') }), useParams: () => ({ documentId: new URLSearchParams(search).get('document') ?? undefined }) },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  return mod.exports.WarehouseOperationsPage({ workflow, factoryRequests });
}
function all(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, predicate))];
}
function states(scan = '', tab = '') { return ['warehouse', '', [], [], 'delivery note', scan, false, '', '', false, '', '', '', '', tab, null, undefined, null, '', null, { wh: 'warehouse', size: 10, cursors: [null] }]; }

test('warehouse tabs mount only the work queue or the history for the selected operation', () => {
  const render = (workflow, search) => page(states(), [], undefined, { workflow, search, role: 'Admin' });
  const has = (tree, name) => all(tree, node => node.type === name).length > 0;
  const standard = render('outbound', '');
  assert.equal(has(standard, 'redelivery-issues'), false);
  assert.equal(has(standard, 'replacement-issues'), false);
  assert.equal(has(render('outbound', '?tab=redelivery'), 'redelivery-issues'), true);
  assert.equal(has(render('outbound', '?source=Replacement'), 'replacement-issues'), true);
  const issued = render('outbound', '?source=Replacement&tab=history');
  assert.equal(has(issued, 'replacement-issues'), false);
  assert.equal(all(issued, node => node.type === 'replacement-dispatch')[0].props.issueHistory, true);
  const inbound = render('inbound', '?source=Return&tab=history');
  assert.equal(all(inbound, node => node.type === 'warehouse-returns')[0].props.showHistory, true);
});

test('factory GraphQL gateway failures retain their status and retry message', async () => {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/shared/api/graphql.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  for (const [errorCode, status] of [['bad_gateway', 502], ['service_unavailable', 503]]) {
    const message = 'Dịch vụ nhà máy chưa sẵn sàng. Vui lòng thử lại sau.';
    const mocks = {
      './http': { http: { post: async () => ({ data: { errors: [{ message, extensions: { code: errorCode } }] } }) } },
      './errors': { ApiError: class extends Error {
        constructor(status, _title, message, code) { super(message); Object.assign(this, { status, code }); }
      } },
      '../lib/env': { env: { apiBaseUrl: '' } },
      '../auth/tokenStore': { tokenStore: { onUnauthorized: () => assert.fail('Factory failures must not clear the user session') } },
    };
    const mod = { exports: {} };
    new Function('require', 'exports', 'module', code)(name => mocks[name], mod.exports, mod);
    await assert.rejects(mod.exports.graphql('query { factoryPendingDispatches { key } }'), { status, code: errorCode, message });
  }
});

test('Admin can resolve quarantine from the original warehouse document', async () => {
  const writes = [];
  const document = { id: 'shortage', code: 'PNK-01', kind: 'Receipt', reason: 'Transfer', status: 'Posted', warehouseId: 'warehouse', version: 5 };
  const tree = page(states(), [{ document, lines: [], cartons: [] }], async (url, body) => {
    writes.push([url, body]);
    return { data: { document } };
  }, { role: 'Admin', search: '?document=shortage' });
  const [panel] = all(tree, node => node.type === 'document-quarantine');
  assert.equal(panel.props.canResolve, true);
  const decision = { expectedVersion: 5, cartonId: 'carton', releaseToStock: false, reason: 'Đã tiêu hủy' };
  await panel.props.resolve(decision);
  assert.deepEqual(writes, [['/warehouse-documents/shortage/quarantine/resolve', decision]]);
});

test('factory receipt places the supplement action next to printing in the document header', () => {
  const document = { id: 'receipt', code: 'PNK-1', kind: 'Receipt', reason: 'Factory', status: 'Posted', warehouseId: 'warehouse', version: 5 };
  const tree = page(states(), [{ document, lines: [], cartons: [] }], undefined, { search: '?document=receipt' });
  const [header] = all(tree, node => node.props.className === 'pnk-title-row');
  assert.equal(all(header, node => node.type === 'factory-supplement').length, 1);
  assert.equal(all(header, node => node.type === 'button' && node.props.children === 'In / Xuất PDF phiếu nhập kho').length, 1);
});

test('receipt and supplement count routes open a separate scanning page', () => {
  const docs = [{ document: { id: 'receipt', code: 'PNK-1', kind: 'Receipt', reason: 'Factory', status: 'Open', version: 4, warehouseId: 'warehouse' }, lines: [], cartons: [] }];
  const read = search => page(states(), docs, undefined, { pathname: '/warehouse-inbound/receipt/kiem-dem', search });
  const receipt = read('?document=receipt&line=line-1');
  assert.equal(all(receipt, node => node.type === 'header')[0].props.back, '/warehouse-inbound/receipt');
  const form = all(receipt, node => node.type === 'query')[0].props.children();
  assert.equal(all(form, node => node.type === 'inspection')[0].props.countLineId, 'line-1');
  const supplement = all(read('?document=receipt&original=CDL-1&replacement=CDL-2'), node => node.type === 'query')[0].props.children();
  assert.deepEqual(all(supplement, node => node.type === 'factory-supplement')[0].props.countTarget,
    { original: 'CDL-1', replacement: 'CDL-2' });
});

test('the supplement form opens in a dialog and loads replacement dispatches on demand', async () => {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/FactorySupplementPanel.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const state = [];
  const reports = [{ palletCode: 'PID-1', missingCartonCodes: ['CID-1'], cartons: [{ disposition: 'Missing' }] }];
  const reads = [];
  const writes = [];
  let index = 0;
  let queries;
  const mocks = {
    react: { useState: initial => {
      const i = index++;
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
    } },
    '@tanstack/react-query': { useQuery: query => { queries.push(query); return { data: reports }; } },
    '@/shared/api/graphql': { graphql: async (query, variables) => { reads.push([query, variables]); return { warehouseReceiptReports: reports }; } },
    '@/shared/api/http': { post: (path, payload) => { writes.push([path, payload]); } },
    '@/shared/api/errors': { errorMessage: error => error.message },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: {} }) },
    '@/shared/auth/permissions': { hasOperation: () => true },
    '@/shared/hooks/useApiMutation': { useApiMutation: mutation => ({ isPending: false, mutate: mutation }) },
    '@/shared/ui': { Button: 'button', Modal: 'modal', Callout: 'callout', Input: 'input', Select: 'select', TextArea: 'textarea' },
    './PalletCamera': { PalletCamera: 'camera' },
    './FactoryCartonScanner': { FactoryCartonScanner: 'carton-scanner' },
    '@/shared/router/compat': { Link: 'a', useNavigate: () => () => {} },
    './ScannedCartonList': { ScannedCartonList: 'carton-list' },
    './useCartonScanDraft': {
      useCartonScanDraft: () => {
        const i = index++;
        state[i] ??= [];
        return {
          rows: state[i],
          add: code => { if (!state[i].some(row => row.code === code)) state[i].push({ code, damaged: false }); },
          clear: () => { state[i] = []; },
        };
      },
    },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  function render() {
    index = 0;
    queries = [];
    return mod.exports.FactorySupplementAction({ id: 'receipt', version: 5 });
  }

  const initial = render();
  assert.equal(all(initial, node => node.type === 'modal')[0].props.open, false);
  assert.equal(all(initial, node => node.type === 'form').length, 0);
  assert.equal(queries[1].enabled, false);
  all(initial, node => node.type === 'button' && node.props['aria-haspopup'] === 'dialog')[0].props.onClick();

  const [dialog] = all(render(), node => node.type === 'modal');
  assert.equal(dialog.props.open, true);
  assert.equal(all(dialog, node => node.type === 'select')[0].props.options[0].label, 'PID-1 · cần bù 1 thùng');
  assert.equal(queries[1].enabled, true);
  await queries[1].queryFn();
  assert.deepEqual(reads[0][1], { id: 'receipt', includeReplacementDispatches: true });
  assert.match(reads[0][0], /replacementCartonCodes outstandingReplacementCartonCodes/);
  dialog.props.onClose();
  assert.equal(all(render(), node => node.type === 'modal')[0].props.open, false);

  reports[0] = {
    palletCode: 'PID-2', missingCartonCodes: [], cartons: [{ disposition: 'Damaged' }],
    replacementCartonCodes: ['CID-2', 'CID-3'], outstandingReplacementCartonCodes: ['CID-2', 'CID-3'],
  };
  const closed = render();
  assert.equal(queries[1].enabled, false);
  all(closed, node => node.type === 'button' && node.props['aria-haspopup'] === 'dialog')[0].props.onClick();
  const damagedDialog = all(render(), node => node.type === 'modal')[0];
  assert.equal(queries[1].enabled, true);
  const palletSelect = all(damagedDialog, node => node.type === 'select')[0];
  assert.equal(palletSelect.props.options[0].label, 'PID-2 · cần bù 2 thùng');
  palletSelect.props.onChange({ target: { value: 'PID-2' } });
  assert.equal(all(render(), node => node.type === 'input')[0].props.value, '');

  const camera = () => all(render(), node => node.type === 'camera')[0];
  const scanner = () => all(render(), node => node.type === 'carton-scanner')[0];
  assert.equal(camera().props.target, 'pallet');
  assert.equal(scanner(), undefined);
  await assert.rejects(() => camera().props.onScan('CID-too-early'));
  await camera().props.onScan('  PID-BU-2  ');
  assert.equal(all(render(), node => node.type === 'input')[0].props.value, 'PID-BU-2');
  assert.equal(scanner().props.lineCode, 'PID-BU-2');
  assert.equal(scanner().props.originalLineCode, 'PID-2');
  scanner().props.onCode('CID-BU-2');
  scanner().props.onCode('CID-BU-2');
  scanner().props.onCode('CID-BU-3');
  const [cartonList] = all(render(), node => node.type === 'carton-list');
  assert.deepEqual(cartonList.props.draft.rows.map(row => row.code), ['CID-BU-2', 'CID-BU-3']);
  Object.assign(cartonList.props.draft.rows[1], { damaged: true, location: 'Q01', reason: 'Móp thùng' });
  assert.deepEqual(writes, []);
  all(render(), node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.equal(writes[0][0], '/warehouse-documents/receipt/receive-pallet');
  assert.equal(writes[0][1].palletCode, 'PID-BU-2');
  assert.equal(writes[0][1].supplement.originalPalletCode, 'PID-2');
  assert.deepEqual(writes[0][1].supplement.cartonCodes, ['CID-BU-2', 'CID-BU-3']);
  assert.equal(writes[0][1].supplement.damagedCartons[0].cartonCode, 'CID-BU-3');
  assert.equal(writes[0][1].supplement.damagedCartons[0].quarantineLocation, 'Q01');
  assert.equal(writes[0][1].supplement.damagedCartons[0].reason, 'Móp thùng');
});

test('factory carton scanner only accepts codes on the selected lot and returns the canonical code', async () => {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/FactoryCartonScanner.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const state = [];
  let index = 0;
  const reads = [];
  const scanned = [], notices = [];
  const mocks = {
    '@/shared/ui/Toast': { useToast: () => ({ showLatest: (...args) => notices.push(args) }) },
    react: { useState: initial => {
      const i = index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    } },
    '@tanstack/react-query': { useQueryClient: () => ({ fetchQuery: query => query.queryFn() }) },
    '@/shared/api/graphql': { graphql: async (_query, variables) => {
      reads.push(variables);
      return { warehouseReceiptCartonCodes: ['CID-LOT-1'] };
    } },
    '@/shared/api/errors': { errorMessage: error => error.message },
    '@/shared/ui': { Callout: 'callout' },
    './PalletCamera': { PalletCamera: 'camera' },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  function render() {
    index = 0;
    return mod.exports.FactoryCartonScanner({ documentId: 'receipt', lineCode: 'CDL-LOT', originalLineCode: 'CDL-ORIGINAL',
      disabled: false, lot: 'BID-01', sku: 'SKU001', onCode: carton => scanned.push(carton) });
  }
  const camera = () => all(render(), node => node.type === 'camera')[0];
  assert.equal(camera().props.continuous, true);
  await camera().props.onScan('PID-LOT-1');
  assert.equal(reads.length, 0);
  await camera().props.onScan('CID-OTHER');
  assert.match(all(render(), node => node.type === 'callout')[0].props.children, /không thuộc dòng lô/);
  assert.deepEqual(scanned, []);
  await camera().props.onScan(' cid-lot-1 ');
  assert.deepEqual(scanned, ['CID-LOT-1']);
  assert.deepEqual(notices, [['Đã quét CID-LOT-1 · SKU001 · BID-01', 5000]]);
  assert.deepEqual(reads.at(-1), { id: 'receipt', lineCode: 'CDL-LOT', originalLineCode: 'CDL-ORIGINAL' });
});

test('Admin confirms cancellation of open transfer documents using the selected version', async () => {
  const writes = [];
  const cancel = async (path, body) => {
    writes.push([path, body]);
    return { data: { document: { id: path.split('/')[2], reason: 'Transfer', kind: 'Request' } } };
  };
  for (const [kind, workflow, sourceDocumentId] of [['Request', 'transfer', null], ['Issue', 'outbound', 'request-id']]) {
    const document = { id: kind, code: 'PXK-01', kind, reason: 'Transfer', status: 'Open', warehouseId: 'warehouse', sourceDocumentId, version: 5 };
    const docs = [{ document, lines: [], cartons: [] }];
    const values = states();
    const options = { workflow, role: 'Admin', search: `?document=${kind}` };
    const header = tree => all(tree, node => node.type === 'header')[0];
    const buttons = tree => all(header(tree).props.actions,
      node => node.type === 'button' && node.props.children === 'Hủy phiếu luân chuyển');
    assert.equal(buttons(page(states(), docs, cancel, { ...options, role: 'WarehouseKeeper' })).length, 0);
    assert.equal(buttons(page(states(), [{ ...docs[0], document: { ...document, status: 'Posted' } }], cancel, options)).length, 0);
    const detail = page(values, docs, cancel, options);
    if (kind === 'Request') {
      assert.equal(header(detail).props.title, 'Chi tiết luân chuyển kho');
      assert.deepEqual(all(header(detail).props.actions, node => node.type === 'button').map(node => node.props.children),
        ['Hủy phiếu luân chuyển', 'Bắt đầu xuất luân chuyển & quét']);
    }
    buttons(detail)[0].props.onClick();
    const [dialog] = all(page(values, docs, cancel, options), node => node.type === 'confirm-dialog');
    assert.equal(dialog.props.confirmLabel, 'Xác nhận hủy');
    await dialog.props.onConfirm();
  }
  assert.deepEqual(writes, [
    ['/warehouse-documents/Request/cancel', { expectedVersion: 5 }],
    ['/warehouse-documents/Issue/cancel', { expectedVersion: 5 }],
  ]);
});

test('keeper can look up a cancelled transfer in history with its scanned cartons and no export actions', () => {
  const request = { id: 'request', code: 'YCK-01', kind: 'Request', reason: 'Transfer', status: 'Cancelled', warehouseId: 'warehouse', createdAt: '2026-11-30' };
  const issue = { ...request, id: 'issue', code: 'PXK-01', kind: 'Issue', sourceDocumentId: 'request' };
  const standalone = { ...request, id: 'standalone' };
  const carton = { id: 'carton', cartonId: 'CID-01', scannedAt: '2026-11-30' };
  const docs = [request, issue, standalone].map(document => ({ document, lines: [], cartons: document === issue ? [carton] : [] }));
  const render = (tab, search = '') => {
    const values = states('', tab);
    values[13] = 'Transfer';
    return page(values, docs, undefined, { workflow: 'outbound', search });
  };
  const list = tab => all(render(tab), node => node.type === 'query')[0].props.children().props.rows;
  assert.deepEqual(list('todo'), []);
  assert.deepEqual(list('history').map(work => work.document.id), ['issue', 'standalone']);
  const detail = render('', '?document=issue');
  assert.equal(all(detail, node => node.props?.role === 'status' && node.props.children.includes('Phiếu đã hủy')).length, 1);
  assert.equal(all(detail, node => node.type === 'camera' || node.type === 'form').length, 0);
  assert.ok(all(detail, node => node.type === 'table').some(node => node.props.rows.includes(carton)));
});

test('transfer issue history only offers posted or cancelled states and ignores stale filters', () => {
  const docs = ['Open', 'Prepared', 'Fulfilled', 'Posted', 'Cancelled'].map(status => ({
    document: { id: status, code: status, status, kind: 'Issue', reason: 'Transfer', warehouseId: 'warehouse', createdAt: '2026-11-30' },
    lines: [], cartons: [],
  }));
  const tree = page(states(), docs, undefined, { workflow: 'outbound', search: '?source=Transfer&tab=history&status=Prepared' });
  const status = all(tree, node => node.type === 'search-select' && node.props.ariaLabel === 'Trạng thái')[0];
  assert.deepEqual(status.props.options.map(option => option.value), ['', 'Posted', 'Cancelled']);
  assert.equal(status.props.value, '');
  const table = all(tree, node => node.type === 'query')[0].props.children();
  assert.deepEqual(table.props.rows.map(row => row.document.status), ['Posted', 'Cancelled']);
});

test('inbound history ignores an old status parameter and keeps its posted receipts', () => {
  const docs = ['Open', 'Posted'].map(status => ({
    document: { id: status, code: status, status, kind: 'Receipt', reason: 'Transfer', warehouseId: 'warehouse', createdAt: '2026-11-30' },
    lines: [], cartons: [],
  }));
  const tree = page(states(), docs, undefined, { workflow: 'inbound', search: '?source=Transfer&tab=history&status=Open' });
  assert.equal(all(tree, node => node.type === 'search-select' && node.props.ariaLabel === 'Trạng thái').length, 0);
  const table = all(tree, node => node.type === 'query')[0].props.children();
  assert.deepEqual(table.props.rows.map(row => row.document.status), ['Posted']);
});

test('transfer batch search matches SKU, lot and displayed expiry without losing other selected batches', () => {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/TransferRequestFields.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const batches = [
    { batchId: 'A', sku: 'SKU-1', batchCode: 'BID-42', expirationDate: '2027-02-05', availableQuantity: 6 },
    { batchId: 'B', sku: 'SKU-2', batchCode: 'BID-42', expirationDate: '2027-03-05', availableQuantity: 4 },
    { batchId: 'C', sku: 'SKU-1', batchCode: 'BID-42', expirationDate: '2027-02-05', availableQuantity: 0 },
  ];
  for (const search of ['SKU-1', 'BID-42 05/02/2027', '2027-02-05']) {
    const mocks = {
      react: { useState: () => [search, () => {}] },
      'lucide-react': {},
      '@/features/warehouses/components/WarehouseRegionFilters': {},
      '@/shared/ui': { FormField: 'field', Input: 'input', SimpleTable: 'table' },
      '@/shared/lib/dates': { formatDate: date => date.split('-').reverse().join('/') },
    };
    const exports = {};
    new Function('require', 'exports', code)(name => mocks[name] ?? require(name), exports);
    let lines = [{ batchId: 'B', quantity: 1 }];
    const tree = exports.TransferRequestBatches({ batches, lines, onChange: value => { lines = value; } });
    const table = all(tree, node => node.type === 'table')[0];
    assert.deepEqual(table.props.rows.map(row => row.batchId), ['A']);
    table.props.columns.at(-1).cell(batches[0]).props.onChange({ target: { value: '2' } });
    assert.deepEqual(lines, [{ batchId: 'B', quantity: 1 }, { batchId: 'A', quantity: 2 }]);
  }
});

for (const scenario of [
  { workflow: 'inbound', source: '', tab: 'todo' },
  { workflow: 'inbound', source: 'Transfer', tab: 'todo' },
  { workflow: 'inbound', source: 'Transfer', tab: 'history' },
  { workflow: 'receipts', source: 'Transfer', tab: 'history' },
  { workflow: 'outbound', source: '', tab: 'todo' },
  { workflow: 'issues', source: '', tab: 'history' },
  { workflow: 'transfer', source: '', tab: 'todo' },
]) {
  test(`${scenario.workflow}/${scenario.source || 'default'}/${scenario.tab} does not load factory integration data`, () => {
    const values = states('', scenario.tab);
    values[13] = scenario.source;
    const queries = [];
    page(values, [], undefined, { workflow: scenario.workflow, search: '', queries });
    assert.equal(queries.find(q => q.queryKey[0] === 'factory-pending').enabled, false);
    assert.equal(queries.find(q => q.queryKey[1] === 'factory-receipt-groups').enabled, false);
  });
}

test('only the factory request queue loads pending dispatches; factory history loads only grouping', () => {
  for (const scenario of [
    { factoryRequests: true, tab: 'factory', pending: true, groups: false },
    { factoryRequests: false, tab: 'history', pending: false, groups: true },
  ]) {
    const queries = [];
    page(states('', scenario.tab), [], undefined, { search: '', queries, factoryRequests: scenario.factoryRequests });
    assert.equal(queries.find(q => q.queryKey[0] === 'factory-pending').enabled, scenario.pending);
    assert.equal(queries.find(q => q.queryKey[1] === 'factory-receipt-groups').enabled, scenario.groups);
  }
});

test('a dispatch-note row opens one PNK for the whole note without sending a warehouse chosen by the keeper', async () => {
  const writes = [];
  const navigations = [];
  const remembered = [];
  const dispatch = { key: 'note-1', dispatchNoteId: 'note-1', dispatchCode: 'PXN-1', destinationWarehouseId: 'factory-selected-warehouse',
    pallets: [{ palletCode: 'PID-1' }, { palletCode: 'PID-2' }] };
  const receipt = { document: { id: 'receipt', reason: 'Factory', kind: 'Receipt', status: 'Open', warehouseId: dispatch.destinationWarehouseId, code: 'PNK-1' }, lines: [], cartons: [] };
  const cached = new Map([['warehouse-documents', []], ['factory-pending', [dispatch]]]);
  const tree = page(states('', 'factory'), [], async (...args) => { writes.push(args); return { data: receipt }; }, {
    search: '', factoryRequests: true, push: path => navigations.push(path),
    setQueryData: ([key], update) => cached.set(key, update(cached.get(key))),
    rememberLocation: (...args) => remembered.push(args),
  });
  const pending = all(tree, n => n.type === 'query')[0].props.children();
  pending.props.onOpen(dispatch);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], '/warehouse-documents/factory-receipts/from-dispatch');
  assert.deepEqual(writes[0][1], { dispatchNoteId: 'note-1' });
  assert.equal(navigations[0], '/warehouse-inbound/receipt');
  assert.deepEqual(remembered, [['/warehouse-inbound', '?tab=todo']]);
  assert.equal(cached.get('factory-pending')[0].receiptDocumentId, receipt.document.id);
  const inbound = page(states('', 'todo'), cached.get('warehouse-documents'), undefined, { search: '', scope: [] });
  const table = all(inbound, node => node.type === 'query' && node.props.query.data === cached.get('warehouse-documents'))[0].props.children();
  assert.deepEqual(table.props.rows, [receipt]);
  assert.equal(table.props.rows[0].cartons.length, 0);
});

test('pallets dispatched before dispatch notes still open a receipt from the single pallet', async () => {
  const writes = [];
  const navigations = [];
  const tree = page(states('', 'factory'), [], async (...args) => { writes.push(args); return { data: { document: { id: 'receipt', reason: 'Factory' } } }; }, { search: '', factoryRequests: true, push: path => navigations.push(path) });
  const pending = all(tree, n => n.type === 'query')[0].props.children();
  pending.props.onOpen({ dispatchNoteId: null, dispatchCode: 'PID-1', destinationWarehouseId: 'factory-selected-warehouse', pallets: [{ palletCode: 'PID-1' }] });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], '/warehouse-documents/factory-receipts/from-pallet');
  assert.deepEqual(writes[0][1], { palletCode: 'PID-1' });
  assert.equal(navigations[0], '/warehouse-inbound/receipt?pallet=PID-1');
  assert.equal(all(tree, n => n.type === 'form').length, 0);
});

test('warehouse lists isolate factory, order and transfer documents with separate detail links', () => {
  const docs = ['Factory', 'Order', 'Transfer'].map(reason => ({ document: { id: reason, reason, kind: reason === 'Transfer' ? 'Request' : 'Receipt', status: 'Posted', code: reason, warehouseId: 'warehouse', createdAt: '2026-01-01' }, lines: [], cartons: [] }));
  for (const [workflow, reason] of [['receipts', 'Factory'], ['outbound', 'Order'], ['transfer', 'Transfer']]) {
    const navigations = [];
    const tree = page(states('', workflow === 'receipts' ? 'history' : ''), docs, undefined, { workflow, search: '', push: path => navigations.push(path) });
    assert.equal(all(tree, n => n.type === 'form').length, 0, 'list must not expose a creation form');
    assert.equal(all(tree, n => n.type === 'trace').length, 0, 'tracing belongs on its own page');
    const content = all(tree, n => n.type === 'query').find(n => n.props.query.data === docs).props.children();
    if (workflow === 'receipts') {
      // Factory receipt history: one row per dispatch note, opened through onOpen.
      assert.equal(content.type, 'receipt-history');
      assert.deepEqual(content.props.rows.map(r => r.docs[0].document.reason), [reason]);
      content.props.onOpen(content.props.rows[0].docs[0].document.id);
      assert.equal(navigations[0], '/warehouse-receipts/Factory');
      continue;
    }
    const table = content;
    assert.deepEqual(table.props.rows.map(w => w.document.reason), [reason]);
    table.props.onRowClick(table.props.rows[0]);
    assert.equal(navigations[0], workflow === 'receipts' ? '/warehouse-receipts/' + table.props.rows[0].document.id : workflowModule.exports.warehouseDocumentPath(table.props.rows[0].document));
  }
});

test('creation controls follow each workflow and keep existing warehouse role boundaries', () => {
  for (const role of ['Admin', 'WarehouseKeeper']) {
    for (const workflow of ['inbound', 'outbound', 'transfer']) {
      const tree = page(states(), [], undefined, { workflow, role });
      assert.equal(all(tree, n => n.type === 'form').length, Number(workflow !== 'inbound'));
    }
  }
});

test('outbound and transfer forms submit the matching request type and navigate to its own detail', async () => {
  for (const [workflow, reason] of [['outbound', 'Order'], ['transfer', 'Transfer']]) {
    const values = states();
    values[1] = 'destination';
    values[2] = ['order-1'];
    values[3] = [{ batchId: 'batch-1', quantity: 2 }];
    const writes = [], navigations = [];
    const tree = page(values, [], async (...args) => {
      writes.push(args);
      return { data: { document: { id: 'created', reason } } };
    }, { workflow, role: 'Admin', push: path => navigations.push(path) });
    all(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes[0][0], '/warehouse-documents/requests');
    assert.equal(writes[0][1].reason, reason);
    assert.equal(writes[0][1].destinationWarehouseId, workflow === 'transfer' ? 'destination' : null);
    assert.deepEqual(writes[0][1].orderIds, workflow === 'outbound' ? ['order-1'] : []);
    assert.deepEqual(writes[0][1].lines, workflow === 'transfer' ? [{ batchId: 'batch-1', quantity: 2 }] : []);
    assert.equal(navigations[0], `${workflowModule.exports.warehouseScreens[workflow].path}/created`);
  }
});

test('transfer receipts route to inbound and transfer picking/issues route to outbound', () => {
  const receipt = { id: 'receipt', reason: 'Transfer', kind: 'Receipt' };
  assert.equal(workflowModule.exports.warehouseDocumentPath(receipt), '/warehouse-inbound/receipt');
  assert.equal(workflowModule.exports.belongsToWorkflow(receipt, 'inbound'), true);
  assert.equal(workflowModule.exports.belongsToWorkflow(receipt, 'outbound'), false);
  for (const kind of ['Picking', 'Issue']) {
    const issue = { id: 'issue', reason: 'Transfer', kind };
    assert.equal(workflowModule.exports.warehouseDocumentPath(issue), '/warehouse-outbound/issue');
    assert.equal(workflowModule.exports.belongsToWorkflow(issue, 'outbound'), true);
    assert.equal(workflowModule.exports.belongsToWorkflow(issue, 'inbound'), false);
  }
});


function inspection(states, { reports = [], post = async () => {}, get = async () => ({ pallet: { code: 'PID-1' }, cartons: [] }), initialCode = '', expected } = {}) {
  let index = 0;
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/warehouse-work/PalletReceiving.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mocks = {
    '@/features/warehouses/hooks': { useWarehouses: () => ({ data: [] }), useRegions: () => ({ data: [] }) },
    react: { useState: () => [states[index++], () => {}], useRef: value => ({ current: value }) },
    '@tanstack/react-query': { useQuery: options => ({ data: options.queryKey[0] === 'receipt-expected' ? expected : reports }), useQueryClient: () => ({ invalidateQueries: async () => {} }) },
    '@/shared/api/http': { get, http: { post } },
    '@/shared/api/errors': { errorMessage: e => e.message },
    '@/shared/ui': { SimpleTable: 'table', ConfirmDialog: 'confirm' },
    './PalletCamera': { PalletCamera: 'camera' },
    '@/shared/api/graphql': {},
    '@/shared/lib/dates': { formatInstantDateTime: value => value },
    '@/shared/ui/Toast': { useToast: () => ({ showLatest() {} }) },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  return mod.exports.PalletReceiving({ documentId: 'receipt', version: 3, editable: true, initialCode });
}

test('receipt shows expected pallet and camera instead of a prefilled confirmation input', () => {
  const tree = inspection([undefined, undefined, [], '', false], { initialCode: 'PID-1' });
  assert.equal(all(tree, n => n.type === 'camera').length, 1);
  assert.equal(all(tree, n => n.type === 'input').length, 0);
  assert.equal(all(tree, n => n.type === 'form').length, 0);
});

test('receipt groups cartons under their pallet and production lot', () => {
  const tree = inspection([undefined, undefined, [], '', false], {
    reports: [
      { batchCode: 'LOT-1', palletCode: 'PID-1', cartons: [{ cartonCode: 'CID-1', disposition: 'Accepted' }] },
      { batchCode: 'LOT-1', palletCode: 'PID-2', cartons: [{ cartonCode: 'CID-2', disposition: 'Damaged' }] },
    ],
  });
  const lot = all(tree, node => node.type === 'details')[0];
  const summaries = all(lot, node => node.type === 'summary');
  assert.deepEqual(summaries[0].props.children, ['Lô ', 'LOT-1', ' · ', 2, ' pallet']);
  const tables = all(lot, node => node.type === 'table');
  assert.deepEqual(tables.map(table => table.props.rows.map(row => row.cartonCode)), [['CID-1'], ['CID-2']]);
});

test('camera decoding records one server scan without confirming receipt or increasing stock', async () => {
  const writes = [];
  const tree = inspection([undefined, undefined, [], '', false], {
    post: async (...args) => { writes.push(args); return { data: { id: 'scan-1', documentVersion: 4, manifest: { pallet: { code: 'PID-1' }, cartons: [{ code: 'CID-1' }] } } }; },
  });
  const camera = all(tree, n => n.type === 'camera')[0];
  await Promise.all([camera.props.onScan('PID-1'), camera.props.onScan('PID-1')]);
  assert.deepEqual(writes, [['/warehouse-documents/receipt/pallet-scans', { code: 'PID-1', expectedVersion: 3, source: 'Camera' }]]);
});

test('receiving submits each disposition and quarantine location once', async () => {
  const writes = [];
  const rows = [
    { cartonCode: 'A', disposition: 'Accepted', reason: '', quarantineLocation: '' },
    { cartonCode: 'B', disposition: 'Damaged', reason: 'Wet', quarantineLocation: 'Q-01' },
    { cartonCode: 'C', disposition: 'Missing', reason: 'Absent', quarantineLocation: '' },
  ];
  const tree = inspection([{ id: 'scan-1', documentVersion: 4, scannedAt: '2026-11-17T10:00:00Z' }, { pallet: { code: 'PID-1' }, sku: 'SKU', cartons: [] }, rows, '', false], { post: async (...args) => writes.push(args) });
  const save = all(tree, n => n.type === 'button' && n.props.children === 'Xác nhận kết quả và nhận pallet')[0];
  assert.equal(save.props.disabled, false);
  // The button only opens the confirm popup; confirming (even twice) receives once.
  save.props.onClick();
  assert.equal(writes.length, 0);
  const dialog = all(tree, n => n.type === 'confirm' && n.props.title === 'Xác nhận kết quả kiểm đếm pallet')[0];
  void dialog.props.onConfirm(); void dialog.props.onConfirm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0], ['/warehouse-documents/receipt/receive-pallet', { palletCode: 'PID-1', expectedVersion: 4, scanId: 'scan-1', cartons: rows }]);
});

test('incomplete inspection and damage without quarantine location cannot be received', () => {
  for (const row of [ { cartonCode: 'A', disposition: '', reason: '', quarantineLocation: '' }, { cartonCode: 'A', disposition: 'Damaged', reason: 'Wet', quarantineLocation: '' } ]) {
    const tree = inspection([{ id: 'scan-1', documentVersion: 4, scannedAt: '2026-11-17T10:00:00Z' }, { pallet: { code: 'PID-1' } }, [row], '', false]);
    assert.equal(all(tree, n => n.type === 'button' && n.props.children === 'Xác nhận kết quả và nhận pallet')[0].props.disabled, true);
  }
});

test('empty receipt cannot close, but recorded all-missing receipt can close', () => {
  for (const hasReport of [false, true]) {
    const tree = inspection(['', undefined, [], '', false], { reports: hasReport ? [{ palletCode: 'PID-1', cartons: [{ cartonCode: 'A', disposition: 'Missing', reason: 'Absent' }] }] : [] });
    assert.equal(all(tree, n => n.type === 'button' && n.props.children === 'Hoàn tất & Thực hiện nhập kho')[0].props.disabled, !hasReport);
  }
});


const expectedPallet = (code, received) => ({ palletId: code, palletCode: code, batchCode: 'BID-1', sku: 'SKU', productName: 'Sữa', cartonCount: 10, expirationDate: '2026-12-31', received, receivedAt: received ? '2026-11-22T02:00:00Z' : null });
const note = pallets => ({ dispatchNoteId: 'note-1', dispatchCode: 'PXN-1', vehicleNumber: '59C-123.45', driverName: 'Tài xế Ba', pallets });
const text = node => JSON.stringify(node);

test('dispatch-note PNK lists the pallets to receive and completes only after all are received', () => {
  const closeButton = tree => all(tree, n => n.type === 'button' && n.props.children === 'Hoàn tất & Thực hiện nhập kho')[0];
  const partial = inspection(['', undefined, [], '', false], { expected: note([expectedPallet('PID-1', true), expectedPallet('PID-2', false)]), reports: [{ palletCode: 'PID-1', cartons: [] }] });
  const list = all(partial, n => n.type === 'table' && n.props.columns[0].header === 'Pallet cần nhận')[0];
  assert.deepEqual(list.props.rows.map(p => p.palletCode), ['PID-1', 'PID-2']);
  assert.ok(text(partial).includes('Đã xử lý 1 / 2 pallet'));
  assert.equal(all(partial, n => n.type === 'camera').length, 1, 'scanner stays available for the next pallet');
  assert.equal(closeButton(partial).props.disabled, true);

  const done = inspection(['', undefined, [], '', false], { expected: note([expectedPallet('PID-1', true), expectedPallet('PID-2', true)]) });
  assert.equal(closeButton(done).props.disabled, false);
  assert.equal(all(done, n => n.type === 'camera').length, 0, 'no more pallets to scan');
  assert.ok(text(done).includes('Đã nhận đủ 2 pallet'));
});

test('scanning a pallet that is not on the dispatch note, or already received, is refused before calling the server', async () => {
  const writes = [];
  const tree = inspection(['', undefined, [], '', false], { expected: note([expectedPallet('PID-1', true), expectedPallet('PID-2', false)]), post: async (...args) => { writes.push(args); return { data: {} }; } });
  const camera = all(tree, n => n.type === 'camera')[0];
  await camera.props.onScan('PID-9');
  await camera.props.onScan('PID-1');
  assert.equal(writes.length, 0);
  await camera.props.onScan(' PID-2 ');
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], '/warehouse-documents/receipt/pallet-scans');
  assert.equal(writes[0][1].code, 'PID-2');
});

test('a pallet that never arrived is recorded as "Thiếu cả pallet" with a trimmed reason', async () => {
  const writes = [];
  const expected = note([expectedPallet('PID-1', true), expectedPallet('PID-2', false)]);
  // states: scan, manifest, rows, error, busy, confirming, missingTarget, missingReason
  const tree = inspection(['', undefined, [], '', false, false, 'PID-2', '  Xe giao thiếu  '], { expected, post: async (...args) => { writes.push(args); return { data: {} }; } });
  const list = all(tree, n => n.type === 'table' && n.props.columns[0].header === 'Pallet cần nhận')[0];
  const action = list.props.columns.find(c => c.header === 'Thao tác');
  assert.equal(action.cell(expected.pallets[0]), '—', 'received pallets cannot be marked missing');
  assert.equal(action.cell(expected.pallets[1]).props.children, 'Đánh dấu thiếu cả pallet');
  const dialog = all(tree, n => n.type === 'confirm' && n.props.title === 'Đánh dấu thiếu cả pallet')[0];
  assert.equal(dialog.props.open, true);
  await dialog.props.onConfirm();
  assert.deepEqual(writes, [['/warehouse-documents/receipt/missing-pallet', { palletCode: 'PID-2', expectedVersion: 3, reason: 'Xe giao thiếu' }]]);
});

test('an empty reason is refused, and a missing pallet counts as handled so the PNK can be completed', async () => {
  const writes = [];
  const blank = inspection(['', undefined, [], '', false, false, 'PID-2', '   '], { expected: note([expectedPallet('PID-2', false)]), post: async (...args) => { writes.push(args); } });
  await all(blank, n => n.type === 'confirm' && n.props.title === 'Đánh dấu thiếu cả pallet')[0].props.onConfirm();
  assert.equal(writes.length, 0);
  const done = inspection(['', undefined, [], '', false], { expected: note([expectedPallet('PID-1', true), { ...expectedPallet('PID-2', true), missing: true }]) });
  assert.equal(all(done, n => n.type === 'button' && n.props.children === 'Hoàn tất & Thực hiện nhập kho')[0].props.disabled, false);
  assert.ok(text(done).includes('thiếu cả pallet: 1'));
  const status = all(done, n => n.type === 'table' && n.props.columns[0].header === 'Pallet cần nhận')[0].props.columns.find(c => c.header === 'Trạng thái');
  assert.equal(status.cell({ ...expectedPallet('PID-2', true), missing: true }).props.children, 'Thiếu cả pallet');
});

test('transfer arrivals only offer posted issues for the receiving warehouse and open a receipt', async () => {
  const values = states(); values[13] = 'Transfer';
  const docs = [
    { document: { id: 'incoming', code: 'PXK-1', createdAt: '2026-01-01', kind: 'Issue', reason: 'Transfer', status: 'Posted', warehouseId: 'source', destinationWarehouseId: 'warehouse' }, transportStatus: 'InTransit', lines: [], cartons: [] },
    { document: { id: 'not-exported', kind: 'Issue', reason: 'Transfer', status: 'Open', warehouseId: 'source', destinationWarehouseId: 'warehouse' }, lines: [], cartons: [] },
    { document: { id: 'other-warehouse', kind: 'Issue', reason: 'Transfer', status: 'Posted', warehouseId: 'source', destinationWarehouseId: 'other' }, lines: [], cartons: [] },
  ];
  const writes = [], paths = [];
  const tree = page(values, docs, async (...args) => { writes.push(args); return { data: { document: { id: 'pnk', kind: 'Receipt', reason: 'Transfer' } } }; }, { search: '', push: path => paths.push(path) });
  const arrivalsQuery = all(tree, n => n.type === 'query').find(n => n.props.query.data === docs);
  const arrivals = arrivalsQuery.props.children();
  assert.deepEqual(arrivals.props.rows.map(w => w.issue.document.id), ['incoming']);
  arrivals.props.onRowClick(arrivals.props.rows[0]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes[0][0], '/warehouse-documents/incoming/create-document');
  assert.equal(paths[0], '/warehouse-inbound/pnk');
});

test('transfer receipt detail fetches saved outcomes and submits exceptions against the displayed version', async () => {
  const values = states(); values[13] = 'Transfer';
  const cartons = [
    { id: 'damaged-carton', cartonId: 'CID-1', lineId: 'line', scannedAt: '2026-01-01',
      receiptDisposition: 'Damaged', receiptReason: 'Wet', quarantineLocation: 'Q-01' },
    { id: 'pending-carton', cartonId: 'CID-2', lineId: 'line', scannedAt: null },
  ];
  const docs = [{
    document: { id: 'pnk', code: 'PNK-1', createdAt: '2026-01-01', kind: 'Receipt', reason: 'Transfer',
      status: 'Open', version: 4, warehouseId: 'warehouse' },
    lines: [], cartons,
  }];
  const queries = [], reads = [], writes = [];
  const tree = page(values, docs, async (...args) => { writes.push(args); return { data: docs[0] }; }, {
    search: '?document=pnk', queries,
    readGraphql: async query => { reads.push(query); return { warehouseWorkReads: docs }; },
  });
  const docQuery = queries.find(query => query.queryKey.length === 1 && query.queryKey[0] === 'warehouse-documents');
  assert.deepEqual(await docQuery.queryFn(), docs);
  assert.match(reads[0], /cartons\s*\{[^}]*\breceiptDisposition\b[^}]*\breceiptReason\b[^}]*\bquarantineLocation\b/);
  const receipt = all(tree, element => element.type === 'transfer-receipt')[0];
  assert.deepEqual(receipt.props.cartons, cartons);
  assert.equal(receipt.props.editable, true);
  const exceptions = [{ cartonCode: 'CID-2', disposition: 'Missing', reason: 'Absent' }];
  await receipt.props.post(exceptions);
  assert.deepEqual(writes, [['/warehouse-documents/pnk/post', { expectedVersion: 4, cartonExceptions: exceptions }, undefined]]);
});

test('open factory receipts apply warehouse, region, and chronological sort before pagination', () => {
  const warehouses = [
    { id: 'A', name: 'Kho A', regionId: 'north' },
    { id: 'B', name: 'Kho B', regionId: 'south' },
  ];
  const makeReceipt = (code, warehouseId, createdAt) => ({
    document: { id: code, code, warehouseId, createdAt, status: 'Open', reason: 'Factory', kind: 'Receipt' },
    lines: [], cartons: [],
  });
  const docs = [
    makeReceipt('PNK-A', 'A', '2026-11-22T03:00:00Z'),
    makeReceipt('PNK-B', 'B', '2026-11-20T03:00:00Z'),
    makeReceipt('PNK-Z', 'A', '2026-11-22T07:00:00+07:00'),
  ];
  const run = search => {
    const tree = page(states(), docs, undefined, { search, warehouses });
    return all(tree, n => n.type === 'query' && n.props.query.data === docs)[0].props.children().props.rows.map(r => r.document.code);
  };
  assert.deepEqual(run('?warehouse=A&sort=oldest'), ['PNK-Z', 'PNK-A']);
  assert.deepEqual(run('?region=south&status=Cancelled'), ['PNK-B']);
});

test('transfer filters match each side of the route independently', () => {
  const warehouses = [
    { id: 'A', name: 'Kho A', regionId: 'north' },
    { id: 'B', name: 'Kho B', regionId: 'south' },
    { id: 'C', name: 'Kho C', regionId: 'south' },
  ];
  const docs = [['A', 'B'], ['B', 'A'], ['A', 'C']].map(([warehouseId, destinationWarehouseId]) => ({
    document: { id: warehouseId + destinationWarehouseId, warehouseId, destinationWarehouseId,
      code: warehouseId + destinationWarehouseId, reason: 'Transfer', kind: 'Request', status: 'Open', createdAt: '2026-11-22' },
    lines: [], cartons: [],
  }));
  const tree = page(states(), docs, undefined, { workflow: 'transfer', role: 'Admin', search: '?region=north&destinationWarehouse=B', warehouses });
  const table = all(tree, n => n.type === 'query' && n.props.query.data === docs)[0].props.children();
  assert.deepEqual(table.props.rows.map(row => row.document.id), ['AB']);
});
