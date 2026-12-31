const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

function panel(role = 'Admin', status = 'Queued', pending = false) {
  const calls = [], invalidated = [], buttons = [];
  let success;
  const plan = { isDemandOrder: true, planId: 'plan', status, version: 7, waves: [], orderedQuantity: 10 };
  const mocks = {
    react: { useState: initial => [initial, () => {}] },
    'react-router-dom': { Link: 'a' },
    '@tanstack/react-query': {
      useQuery: () => ({ data: plan }),
      useQueryClient: () => ({ setQueryData() {}, invalidateQueries: arg => invalidated.push(arg.queryKey) }),
      useMutation: options => { success = options.onSuccess; return { isPending: pending, mutate: op => op() }; },
    },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role } }) },
    '@/shared/auth/permissions': { can: () => false },
    '@/shared/api/errors': { errorMessage: String },
    '@/shared/lib': {},
    '@/shared/ui': { QueryState: 'query', Card: 'card', Callout: 'callout', Button: 'button' },
    './api': { deliveryPlanApi: { get: () => Promise.resolve(plan) } },
    '@/features/allocation/deliveryPlanningApi': { deliveryPlanningApi: { allocateQueued: (...args) => { calls.push(args); return Promise.resolve({ processed: 5 }); } } },
    './DeliveryWaveWorkspace': { DeliveryWaveWorkspace: 'workspace' }, './DeliveryPlanApproval': { DeliveryPlanApproval: 'approval' },
    './DeliveryBillingPanel': { DeliveryBillingPanel: 'billing' }, './billing': { hasInvalidShelfLife: () => false },
    './planLabels': { deliveryPlanLabels: {} },
    '../api': {}, './planEditing': { canWithdrawDemandPlan: () => false }, './deliveryPlan.css': {},
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/orders/delivery-waves/DeliveryPlanPanel.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => mocks[name] ?? require(name), mod.exports, mod);
  const query = mod.exports.DeliveryPlanPanel({ orderId: 'so' });
  const tree = query.props.children(plan);
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'button') buttons.push(node);
    React.Children.forEach(node.props?.children, visit);
  }
  visit(tree);
  return { button: buttons.find(b => b.props.children === 'Phân bổ tất cả đơn chờ'), calls, invalidated, success };
}

test('Admin action from SO detail allocates the whole queue without an order ID or version', async () => {
  const view = panel();
  assert.ok(view.button, 'queued Admin view must offer the global queue action');
  await view.button.props.onClick();
  assert.deepEqual(view.calls, [[]]);
  view.success({ status: 'AwaitingApproval' });
  assert.ok(view.invalidated.some(key => key[0] === 'delivery-planning-batches'));
  assert.ok(view.invalidated.some(key => key[0] === 'delivery-plan'), 'earlier SO plans must refresh too');
});

test('manual allocation is hidden from Operator/Retailer and after planning, disabled while running', () => {
  assert.equal(panel('Operator').button, undefined);
  assert.equal(panel('Retailer').button, undefined);
  assert.equal(panel('Admin', 'AwaitingApproval').button, undefined);
  assert.equal(panel('Admin', 'Withdrawn').button, undefined);
  assert.equal(panel('Admin', 'Queued', true).button?.props.disabled, true);
});
