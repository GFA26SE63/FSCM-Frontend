const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function render(role = 'Admin') {
  const line = { productId: 'p', sku: 'SKU001', quantity: 5, sourceKey: 'Inventory:b', sourceKind: 'Inventory' };
  const plan = { salesOrderId: 'so', isDemandOrder: true, planId: 'plan', status: 'AwaitingApproval', version: 3,
    orderedQuantity: 10, remainingQuantity: 10, receivedQuantity: 0, waves: [1, 2].map(i => ({ id: 'w' + i,
      sequence: i, warehouseId: 'wh', warehouseCode: 'WH-TD', deliveryDate: '2026-12-15', status: 'Planned', version: 1,
      lines: [line], executionOrderId: null })) };
  const ui = { Button: ({ children, ...props }) => React.createElement('button', props, children),
    Card: ({ children }) => React.createElement('section', null, children),
    Callout: ({ children }) => React.createElement('p', null, children),
    QueryState: ({ query, children }) => children(query.data) };
  const mocks = { '@tanstack/react-query': { useQuery: () => ({ data: plan }), useQueryClient: () => ({}), useMutation: () => ({}) },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role } }) }, '@/shared/auth/permissions': { can: () => false },
    '@/shared/ui': ui, '@/shared/lib': { formatDate: String, formatMoney: String, formatShortDateTime: String },
    '@/shared/api/errors': {}, '@/shared/api/http': { http: {} }, 'react-router-dom': { Link: ({ children }) => React.createElement('a', null, children) },
    './api': { deliveryPlanApi: {} }, '@/features/allocation/deliveryPlanningApi': {}, '../api': {}, './deliveryPlan.css': {},
  };
  function load(file) {
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'exports', 'module', code)(name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith('./')) {
        const base = path.join(path.dirname(file), name);
        return load(fs.existsSync(base + '.tsx') ? base + '.tsx' : base + '.ts');
      }
      return require(name);
    }, mod.exports, mod); return mod.exports;
  }
  const { DeliveryPlanPanel } = load(path.join(__dirname, '../src/features/orders/delivery-waves/DeliveryPlanPanel.tsx'));
  return renderToStaticMarkup(React.createElement(DeliveryPlanPanel, { orderId: 'so' }));
}

test('delivery overview is a table with one row per wave and a details action', () => {
  const html = render();
  assert.match(html, /<table/);
  assert.equal((html.match(/Chi tiết đợt [12]/g) ?? []).length, 2);
  assert.match(html, /Ngày giao/); assert.match(html, /Booking/);
});
