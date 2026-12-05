const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function render(overrides = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/features/batches/components/AllocationRecoveryPanel.tsx'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const mocks = {
    '@tanstack/react-query': {}, '@/shared/auth/AuthContext': {}, '@/shared/auth/permissions': {},
    '@/shared/hooks': {}, '@/shared/api/http': {}, '@/shared/api/graphql': {},
    '@/shared/router/compat': { Link: ({ to, children }) => React.createElement('a', { href: to }, children) },
    '@/shared/lib': { formatMoney: value => `${value} VND`, formatDateTime: String },
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => mocks[name] ?? require(name), mod.exports, mod);
  const entry = { id: 'recovery', orderId: 'order-id', orderCode: 'DH-123', outcome: 'Replaced',
    previousAmount: 100000, replacementAmount: 140000, chargedAmount: 100000, companyDifference: 40000,
    debtReduction: 0, refundAmount: 0, refundId: null, message: 'Đã thay lô', occurredAt: '2026-12-05', parts: [],
    ...overrides };
  return renderToStaticMarkup(React.createElement(mod.exports.AllocationRecoveryHistory, { entries: [entry] }));
}

test('recovery report distinguishes replacement market price from protected charge and links the order by id', () => {
  const html = render();
  assert.match(html, /140000 VND/);
  assert.match(html, /100000 VND/);
  assert.match(html, /40000 VND/);
  assert.match(html, /href="\/orders\/order-id"/);
  assert.doesNotMatch(html, /href="\/refunds\//);
});

test('cheaper replacement links its actual refund voucher rather than reporting it as already paid', () => {
  const html = render({ replacementAmount: 80000, chargedAmount: 80000, companyDifference: 0,
    refundAmount: 20000, refundId: 'refund-id' });
  assert.match(html, /Tiền chờ hoàn/);
  assert.match(html, /20000 VND/);
  assert.match(html, /href="\/refunds\/refund-id"/);
});

test('handling outcome does not display an invented zero-priced replacement', () => {
  const html = render({ outcome: 'NeedsHandling', message: 'Kho phải xử lý thùng đã soạn' });
  assert.match(html, /Kho phải xử lý thùng đã soạn/);
  assert.doesNotMatch(html, /Giá tính lại/);
});
