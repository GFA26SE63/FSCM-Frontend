const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const expired = [
  { batchCode: 'EXPIRED-A', warehouseCode: 'A', warehouseName: 'Kho A', sku: 'SKU-1', productName: 'Sữa', daysOverdue: 40, qty: 9 },
  { batchCode: 'EXPIRED-B', warehouseCode: 'B', warehouseName: 'Kho B', sku: 'SKU-2', productName: 'Trà', daysOverdue: 10, qty: 3 },
];
const locked = ['Batch', 'Pallet', 'Carton'].map(kind => ({
  id: kind + '-id', kind, code: kind + '-code', warehouseName: 'Kho A',
  warehouseCode: 'A', batchCodes: ['LOT-1'], qty: 1,
}));
const overlapping = { ...locked[2], id: 'overlap-id', code: 'overlap-code', batchCodes: ['EXPIRED-A'] };

function formHarness(search = '', extraLocks = []) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname,
    '../src/features/disposal/pages/DisposalFormPage.tsx'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const state = [];
  const calls = [];
  const navigation = [];
  let cursor = 0;
  let failNext = true;
  const mutation = { isPending: false, mutateAsync: async input => {
    calls.push(structuredClone(input));
    if (failNext) { failNext = false; throw new Error('response lost'); }
    return { items: [{ code: 'HUY-TEST' }] };
  } };
  const mocks = {
    '@/features/warehouses/components/WarehouseRegionFilters': { WarehouseRegionFilters: 'warehouse-region-filters' },
    '@/features/warehouses/hooks': { useWarehouseFilterOptions: () => ({ data: [] }) },
    react: { useState: initial => {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    } },
    '@/shared/router/compat': { useNavigate: () => path => navigation.push(path), useLocation: () => ({ search }) },
    '@/shared/api/errors': { ApiError: class extends Error {} },
    '@/shared/ui': { Button: 'button', Callout: 'callout', Card: 'card', Checkbox: 'checkbox',
      ConfirmDialog: 'confirm', FormField: 'field', Input: 'input', PageHeader: 'header',
      QueryState: 'query', AdvancedFilterCard: 'filters', SearchSelect: 'search-select', Select: 'select', SimpleTable: 'table', TextArea: 'textarea' },
    '@/shared/lib': { formatCases: String, formatDate: String, formatMoney: String },
    '@/shared/hooks/useInventoryReasonOptions': { useDisposalReasonOptions: () => ({ data: ['Hết hạn', 'Hư hỏng', 'Không đạt chất lượng', 'Thu hồi'] }) },
    '../hooks': {
      useLockedDisposalTargets: () => ({ data: [...locked, ...extraLocks] }),
      useDisposalCandidates: () => ({ data: expired }),
      useCreateDisposal: () => mutation,
    },
    '../types': { disposalTargetNames: { Batch: 'Lô hàng', Pallet: 'Pallet', Carton: 'Thùng' } },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);

  function find(node, matches) {
    if (!node || typeof node !== 'object') return undefined;
    if (matches(node)) return node;
    const children = node.type === 'query' ? node.props.children(node.props.query.data) : node.props?.children;
    return [children].flat(Infinity).map(child => find(child, matches)).find(Boolean);
  }

  function get(matches) {
    cursor = 0;
    return find(mod.exports.DisposalFormPage(), matches);
  }
  const warehouseFilters = () => get(node => node.type === 'warehouse-region-filters').props;
  const field = label => get(node => node.type === 'field' && node.props.label === label)?.props.children;
  const table = () => get(node => node.type === 'table');
  const checkbox = code => {
    const { rows, columns } = table().props;
    const row = rows.find(candidate => candidate.code === code);
    return columns[0].cell(row).props.children;
  };
  const confirm = () => get(node => node.type === 'confirm');
  const button = label => get(node => node.type === 'button' && node.props.children === label);
  const review = () => button('Tiếp tục').props.onClick();
  const back = () => get(node => node.type === 'header').props.actions.props.onClick();
  const submit = () => button('Tạo phiếu hủy').props.onClick();
  const change = (label, value) => {
    if (label === 'Kho') warehouseFilters().onWarehouseChange(value);
    else if (label === 'Vùng') warehouseFilters().onRegionChange(value);
    else { const control = field(label); control.props.onChange(control.type === 'search-select' ? value : { target: { value } }); }
  };
  async function confirmSubmit() {
    submit();
    assert.equal(confirm().props.open, true);
    await confirm().props.onConfirm();
  }
  return { field, warehouseFilters, table, checkbox, confirm, change, button, review, back, submit, confirmSubmit, calls, navigation, mutation };
}

test('disposal uses one list with condition-specific filters and supports the old locked URL', () => {
  const h = formHarness();
  assert.equal(h.table().props.rows.length, expired.length + locked.length);
  assert.equal(h.field('Đối tượng'), undefined);
  assert.equal(h.field('Thời gian quá hạn'), undefined);
  assert.deepEqual(h.warehouseFilters().warehouses.map(option => option.id), ['A', 'B']);
  h.change('Tình trạng', 'expired');
  assert.equal(h.field('Đối tượng'), undefined);
  h.change('Thời gian quá hạn', '30');
  assert.deepEqual(h.table().props.rows.map(row => row.code), ['EXPIRED-A']);
  h.change('Tình trạng', 'locked');
  assert.equal(h.field('Thời gian quá hạn'), undefined);
  h.change('Đối tượng', 'Pallet');
  assert.deepEqual(h.table().props.rows.map(row => row.code), ['Pallet-code']);
  h.change('Tình trạng', '');
  h.change('Kho', 'B');
  assert.deepEqual(h.table().props.rows.map(row => row.code), ['EXPIRED-B']);
  assert.ok(formHarness('?scope=locked').table().props.rows.every(row => row.source === 'locked'));
});

test('review lists only selected stock, requires a reason and submits only after the popup', async () => {
  const h = formHarness();
  h.change('Tình trạng', 'expired');
  h.checkbox('EXPIRED-A').props.onChange(true);
  h.change('Tình trạng', 'locked');
  for (const row of locked) {
    const checkbox = h.checkbox(row.code);
    assert.equal(checkbox.props.ariaLabel, `Chọn ${row.code}`);
    const properties = h.table().props;
    const lines = properties.columns[1].cell(properties.rows.find(item => item.code === row.code)).props.children;
    assert.equal(lines.length, 2);
    assert.ok(lines.every(line => line.props.style.whiteSpace === 'nowrap'));
    checkbox.props.onChange(true);
  }
  h.review();
  assert.deepEqual(h.table().props.rows.map(row => row.code), ['EXPIRED-A', ...locked.map(row => row.code)]);
  assert.equal(h.button('Tạo phiếu hủy').props.disabled, true);
  h.back();
  assert.ok(h.checkbox('Pallet-code').props.checked);
  h.review();
  h.change('Lý do hủy', 'other');
  h.change('Nhập lý do hủy', '   ');
  assert.equal(h.button('Tạo phiếu hủy').props.disabled, true);
  h.change('Nhập lý do hủy', '  Kiểm tra chất lượng  ');
  h.submit();
  assert.equal(h.confirm().props.open, true);
  assert.deepEqual(h.calls, []);
  await h.confirm().props.onConfirm();
  await h.confirmSubmit();
  assert.deepEqual(h.calls[1], h.calls[0]);
  assert.deepEqual(h.calls[1].batchCodes, ['EXPIRED-A']);
  assert.deepEqual(h.calls[1].lockedTargetIds, locked.map(row => row.id));
  assert.equal(h.calls[1].reason, 'Kiểm tra chất lượng');
  assert.deepEqual(h.navigation, ['/disposal/HUY-TEST']);
  h.change('Lý do hủy', 'Hư hỏng');
  await h.confirmSubmit();
  assert.notEqual(h.calls[2].operationId, h.calls[1].operationId);
});

test('whole expired batches cannot duplicate locked stock in either selection order', () => {
  for (const [first, second] of [['EXPIRED-A', 'overlap-code'], ['overlap-code', 'EXPIRED-A']]) {
    const h = formHarness('', [overlapping]);
    h.checkbox(first).props.onChange(true);
    assert.equal(h.checkbox(second).props.disabled, true);
    h.checkbox(first).props.onChange(false);
    assert.equal(h.checkbox(second).props.disabled, false);
  }
});

test('pending disposal cannot change the reason or return to the selection', async () => {
  const h = formHarness();
  h.checkbox('EXPIRED-A').props.onChange(true);
  h.review();
  h.change('Lý do hủy', 'Hết hạn');
  await h.confirmSubmit();
  h.mutation.isPending = true;
  assert.equal(h.button('Tạo phiếu hủy').props.disabled, true);
  h.change('Lý do hủy', 'Thu hồi');
  h.mutation.isPending = false;
  await h.confirmSubmit();
  assert.deepEqual(h.calls[1], h.calls[0]);
});

test('disposal detail shows the disposed pallet or carton as the main code and shows its parent batch', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/features/disposal/pages/DisposalDetailPage.tsx'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;

  let lines;
  const mocks = {
    '@/shared/ui/ListExcelButton': { ListExcelButton: () => null },
    '@/shared/router/compat': { useParams: () => ({ code: 'HUY-TEST' }) },
    '@/shared/lib': { formatCases: String, formatDate: String, formatDateTime: String, formatMoney: String },
    '@/shared/ui': {
      Card: ({ children }) => children, Fields: () => null, PageHeader: () => null, StatusChip: () => null,
      QueryState: ({ children }) => children({ code: 'HUY-TEST', lines }),
      SimpleTable: ({ columns, rows }) => rows.map((row, index) => React.createElement('div', { key: index }, columns[0].cell(row))),
    },
    '../hooks': { useDisposal: () => ({}) },
    '../types': { disposalTargetNames: { Batch: 'Lô hàng', Pallet: 'Pallet', Carton: 'Thùng' } },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', compiled)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  const render = items => {
    lines = items;
    return renderToStaticMarkup(React.createElement(mod.exports.DisposalDetailPage));
  };

  const pallet = render([{ batchCode: 'LOT-1', targetKind: 'Pallet', targetCode: 'PALLET-1', cartonCodes: ['BOX-1', 'BOX-2'] }]);
  assert.match(pallet, /Pallet<\/div><strong>PALLET-1<\/strong>/);
  assert.match(pallet, /Lô hàng · LOT-1/);
  assert.match(pallet, /Tem QR đã hủy \(2\)/);
  assert.match(pallet, /<li>BOX-1<\/li><li>BOX-2<\/li>/);
  const carton = render([{ batchCode: 'LOT-1', targetKind: 'Carton', targetCode: 'BOX-3', cartonCodes: ['BOX-3'] }]);
  assert.match(carton, /Thùng<\/div><strong>BOX-3<\/strong>/);
  assert.match(carton, /Lô hàng · LOT-1/);
  assert.equal((carton.match(/BOX-3/g) ?? []).length, 1);
  assert.match(render([{ batchCode: 'EXPIRED-A' }]), /Lô hàng<\/div><strong>EXPIRED-A<\/strong>/);
});
