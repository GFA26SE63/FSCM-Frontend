const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('.') || name.startsWith('@/')) throw Error('Missing mock: ' + name);
    return require(name);
  }, module, module.exports);
  return module.exports;
}
function nodes(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...[node.props?.children, node.props?.actions, node.props?.footer].flat(Infinity).flatMap(child => nodes(child, predicate))];
}
const ui = Object.fromEntries(['ActionDropdown', 'Button', 'Callout', 'Card', 'Chip', 'DataTable', 'Fields', 'Modal', 'StatusChip'].map(key => [key, key]));

function redemptionHarness(dropdown = true) {
  let role = 'Admin'; let pending = false; let failure;
  const calls = [];
  const slots = []; let cursor = 0; let callbacks;
  let row = { code: 'request', status: 'Requested', retailerName: 'An Phúc', retailerCode: 'R01',
    giftCode: 'QUA-001', giftName: 'Bộ ly', quantity: 2, points: 40 };
  const { RedeemActions } = load('features/redeem/components/RedeemActions.tsx', {
    react: {
      useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = value; }]; },
      useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    },
    '@/shared/ui': ui, '@/shared/api/errors': { errorMessage: error => error.message },
    '@/shared/lib': { formatNumber: String },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role } }) },
    '@/shared/auth/permissions': { can: user => ['Admin', 'Operator'].includes(user.role) },
    '../hooks': { useRedeemStep: () => ({ isPending: pending, error: failure, reset: () => { failure = undefined; },
      mutate: (value, handlers) => { calls.push(value); callbacks = handlers; } }) },
    '../policy': load('features/redeem/policy.ts'),
  });
  const render = changes => { row = { ...row, ...changes }; cursor = 0; return RedeemActions({ x: row, dropdown }); };
  return { calls, render,
    menu: changes => nodes(render(changes), n => n.type === 'ActionDropdown')[0].props,
    modal: () => nodes(render(), n => n.type === 'Modal')[0],
    setRole: value => { role = value; }, setPending: value => { pending = value; },
    fail: () => { failure = new Error('Request failed'); callbacks?.onSettled(); },
    succeed: () => { callbacks.onSuccess(); callbacks.onSettled(); },
  };
}

test('redemption dropdown retains lifecycle choices, permissions, pending protection and mutation payloads', () => {
  const h = redemptionHarness();
  for (const [status, keys] of [['Requested', ['approve', 'reject']], ['Approved', ['deliver', 'reject']], ['Delivered', []], ['Done', []], ['Rejected', []]]) {
    assert.deepEqual(h.menu({ status }).items.map(item => item.key), keys);
  }
  h.menu({ status: 'Requested' }).items[1].onClick();
  assert.deepEqual(h.calls, [{ code: 'request', step: 'reject' }]);
  h.succeed(); h.setPending(true);
  const busy = h.menu();
  assert.equal(busy.showDisabledItems, true); assert.ok(busy.items.every(item => item.disabled));
  busy.items[0].onClick(); assert.equal(h.calls.length, 1);
  h.setPending(false); h.setRole('Sales'); assert.equal(h.render(), null);
  h.setRole('Operator'); assert.equal(h.menu().items.length, 2);
  h.fail(); assert.equal(nodes(h.render(), n => n.type === 'Callout').length, 1);
});

test('approve and deliver require confirmation in dropdown and detail actions; cancel sends nothing', () => {
  for (const dropdown of [true, false]) for (const [status, action] of [['Requested', 'approve'], ['Approved', 'deliver']]) {
    const h = redemptionHarness(dropdown);
    const tree = h.render({ status });
    if (dropdown) nodes(tree, n => n.type === 'ActionDropdown')[0].props.items.find(x => x.key === action).onClick();
    else nodes(tree, n => n.type === 'Button')[0].props.onClick();
    assert.equal(h.calls.length, 0);
    let modal = h.modal(); assert.ok(modal);
    const text = JSON.stringify(modal.props.children);
    for (const expected of ['An Phúc', 'R01', 'QUA-001', 'Bộ ly', '2 quà', '40']) assert.ok(text.includes(expected), expected);
    nodes(modal, n => n.type === 'Button' && n.props.children === 'Hủy')[0].props.onClick();
    assert.equal(h.modal(), undefined); assert.equal(h.calls.length, 0);
    if (dropdown) h.menu().items.find(x => x.key === action).onClick();
    else nodes(h.render(), n => n.type === 'Button')[0].props.onClick();
    modal = h.modal();
    const confirm = nodes(modal, n => n.type === 'Button' && n.props.children === 'Xác nhận')[0];
    confirm.props.onClick(); confirm.props.onClick();
    assert.deepEqual(h.calls, [{ code: 'request', step: action }]);
    modal.props.onClose(); assert.ok(h.modal(), 'cannot dismiss an in-flight request');
    h.succeed(); assert.equal(h.modal(), undefined);
  }
});

test('failed confirmation remains visible for retry and unknown legacy quantity is not invented', () => {
  const h = redemptionHarness();
  h.menu({ quantity: null }).items[0].onClick();
  assert.ok(JSON.stringify(h.modal()).includes('Chưa lưu (yêu cầu cũ)'));
  const confirm = () => nodes(h.modal(), n => n.type === 'Button' && n.props.children === 'Xác nhận')[0].props.onClick();
  confirm(); h.fail();
  assert.ok(h.modal()); assert.equal(nodes(h.modal(), n => n.type === 'Callout').length, 1);
  confirm(); assert.equal(h.calls.length, 2);
  h.succeed(); assert.equal(h.modal(), undefined);
});

test('a stale confirmation cannot approve a different request or a changed lifecycle state', () => {
  for (const changes of [{ code: 'another-request' }, { status: 'Delivered' }]) {
    const h = redemptionHarness();
    h.menu().items[0].onClick();
    const stale = nodes(h.modal(), n => n.type === 'Button' && n.props.children === 'Xác nhận')[0];
    h.render(changes);
    assert.equal(h.modal(), undefined);
    // The current UI contains no confirmation button for the new request/state.
    assert.equal(h.calls.length, 0); assert.ok(stale);
  }
});

test('loyalty menus keep edit/status handlers and disabled expired activation; Operator gets view only', () => {
  let role = 'Admin'; let pending = false; const updates = [];
  const react = { useState: initial => [typeof initial === 'function' ? initial() : initial, value => updates.push(value)], useEffect() {} };
  const { LoyaltyProgramsPanel } = load('features/loyalty/components/LoyaltyProgramsPanel.tsx', {
    './programTables': { useProgramTableSort: rows => ({ rows }) },
    react, '@/shared/ui': ui,
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role } }) },
    '@/shared/auth/permissions': { can: user => user.role === 'Admin' },
    '@/shared/api/errors': { errorMessage: String },
    '@/shared/router/compat': { useNavigate: () => () => {} },
    '@/shared/lib': { formatInstantDateTime: String, formatMoney: String, formatNumber: String },
    '../hooks': { usePrograms: () => ({}), useSetProgramActive: () => ({ isPending: pending, reset() {} }) },
    '../programForm': { programStatus: () => 'Status' }, './ProgramDialog': { ProgramDialog: 'Editor' },
  });
  const program = { id: 'p', code: 'LP', endAt: '2099-01-01T00:00:00Z', isActive: true };
  const actions = p => nodes(LoyaltyProgramsPanel(), n => n.type === 'DataTable')[0].props.rowActions(p);
  let tree = actions(program);
  assert.equal(typeof nodes(LoyaltyProgramsPanel(), n => n.type === 'DataTable')[0].props.onRowClick, 'function');
  const menu = nodes(tree, n => n.type === 'ActionDropdown')[0].props;
  assert.deepEqual(menu.items.map(item => item.key), ['edit', 'status']);
  menu.items[0].onClick(); assert.deepEqual(updates.at(-1), { program });
  menu.items[1].onClick(); assert.equal(updates.at(-1), program);
  tree = actions({ ...program, isActive: false, endAt: '2000-01-01T00:00:00Z' });
  const expired = nodes(tree, n => n.type === 'ActionDropdown')[0].props;
  assert.equal(expired.showDisabledItems, true);
  assert.equal(expired.items[1].label, 'Kích hoạt'); assert.equal(expired.items[1].disabled, true);
  pending = true; assert.equal(nodes(actions(program), n => n.type === 'ActionDropdown')[0].props.items[1].disabled, true);
  role = 'Operator';
  assert.equal(nodes(LoyaltyProgramsPanel(), n => n.type === 'DataTable')[0].props.rowActions, undefined);
});

test('dropdown can show disabled actions without allowing their handlers to run', t => {
  const original = global.document;
  global.document = { body: {} };
  t.after(() => { if (original === undefined) delete global.document; else global.document = original; });
  let calls = 0; let state;
  const { ActionDropdown } = load('shared/ui/ActionDropdown.tsx', {
    react: { useState: () => state++ === 0 ? [true, () => {}] : [{ top: 0, right: 0 }, () => {}], useRef: () => ({ current: null }), useEffect() {} },
    'react-dom': { createPortal: node => node },
  });
  const items = [{ key: 'a', label: 'Allowed', onClick: () => calls++ }, { key: 'd', label: 'Disabled', disabled: true, onClick: () => calls++ }];
  state = 0;
  assert.equal(nodes(ActionDropdown({ items }), n => n.props.role === 'menuitem').length, 1);
  state = 0;
  const buttons = nodes(ActionDropdown({ items, showDisabledItems: true }), n => n.props.role === 'menuitem');
  assert.equal(buttons.length, 2); assert.equal(buttons[1].props.disabled, true);
  buttons[1].props.onClick({ stopPropagation() {} }); assert.equal(calls, 0);
  buttons[0].props.onClick({ stopPropagation() {} }); assert.equal(calls, 1);
});

test('gift view is read-only and preserves image, description, program, zero stock and unknown redeemed total', () => {
  const { GiftDetailDialog } = load('features/gifts/components/GiftDetailDialog.tsx', {
    '@/shared/ui': ui, '@/shared/lib': { formatNumber: String },
  });
  const gift = { code: 'G1', name: 'Gift', loyaltyProgramId: 'lp', points: 50, stock: 0, redeemed: null, status: 'Paused', imageUrl: 'https://example.test/gift.png', description: 'Full description' };
  const tree = GiftDetailDialog({ gift, program: { code: 'LP', name: 'Program' }, onClose() {} });
  const fields = nodes(tree, n => n.type === 'Fields')[0].props.items;
  assert.equal(fields.find(f => f.label === 'Còn có thể cấp').value, '0');
  assert.equal(fields.find(f => f.label === 'Đã đổi').value, 'Chưa xác định');
  assert.equal(fields.find(f => f.label === 'Mô tả').value, 'Full description');
  assert.equal(fields.find(f => f.label === 'Chương trình khách hàng thân thiết').value, 'LP · Program');
  assert.equal(nodes(tree, n => n.type === 'img')[0].props.src, gift.imageUrl);
  assert.equal(nodes(tree, n => n.type === 'Input').length, 0);
});
