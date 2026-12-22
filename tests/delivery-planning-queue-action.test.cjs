const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

function queue(role = 'Admin', queued = true, pending = false) {
  const buttons = [], calls = [], invalidated = [];
  const mocks = {
    '@tanstack/react-query': {
      useQuery: () => ({ data: [{ cutoffAt: '2026-12-13T10:00:00Z', orders: [{ salesOrderId: 'so', status: queued ? 'Queued' : 'AwaitingApproval' }] }] }),
      useQueryClient: () => ({ invalidateQueries: options => invalidated.push(options.queryKey) }),
      useMutation: options => ({ isPending: pending, mutate: async () => { const result = await options.mutationFn(); options.onSuccess?.(result); } }),
    },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role } }) },
    '@/shared/auth/permissions': { hasOperation: user => user.role === 'Admin' },
    '@/shared/api/http': { http: {}, post: () => { calls.push('due'); return Promise.resolve({ processed: 0 }); } },
    '../deliveryPlanningApi': { deliveryPlanningApi: { allocateQueued: (...args) => { calls.push(args); return Promise.resolve({ processed: 5 }); } } },
    '@/shared/api/errors': {}, '@/shared/ui': { Button: 'button', Card: 'card', Callout: 'callout' },
    'react-router-dom': { Link: 'a' }, './deliveryPlanning.css': {},
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/allocation/components/DeliveryPlanningBatches.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => mocks[name] ?? require(name), mod.exports, mod);
  function visit(node) { if (!node || typeof node !== 'object') return; if (node.type === 'button') buttons.push(node); React.Children.forEach(node.props?.children, visit); }
  visit(mod.exports.DeliveryPlanningBatches());
  return { button: buttons.find(x => x.props.children === 'Phân bổ tất cả đơn chờ'), calls, invalidated };
}

test('Admin queue action processes all queued orders and refreshes plans, orders and queue', async () => {
  const view = queue(); assert.ok(view.button);
  await view.button.props.onClick();
  assert.deepEqual(view.calls, [[]]);
  for (const key of ['delivery-plan', 'delivery-planning-batches', 'orders']) assert.ok(view.invalidated.some(k => k[0] === key));
});
test('global action is Admin-only and disabled with no queued demand or while running', () => {
  assert.equal(queue('Operator').button, undefined);
  assert.equal(queue('Admin', false).button?.props.disabled, true);
  assert.equal(queue('Admin', true, true).button?.props.disabled, true);
});
