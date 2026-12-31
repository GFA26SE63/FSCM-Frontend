const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, mocks) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  return mod.exports;
}

function render(queryKeys) {
  const router = { useNavigate: () => () => {} };
  const listState = { useReturnToList: () => () => {}, useEnumParam: (_, __, initial) => [initial, () => {}] };
  const { PageHeader } = load('shared/ui/PageHeader.tsx', {
    './PageReportContext': { PageReportContext: require('react').createContext(null) },
    '@/shared/router/compat': router, '@/shared/router/listState': listState, './Button': { Button: () => null },
  });
  const { AllocationRunPage } = load('features/allocation/pages/AllocationRunPage.tsx', {
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role: 'Operator' } }) },
    '@/shared/auth/permissions': { hasOperation: () => false },
    '../allocationTraceApi': { allocationTracePermission: 'api:PurchaseOrderBatches.Trace' },
    '@tanstack/react-query': { useQuery: options => { queryKeys.push(options.queryKey); return { data: { items: [] } }; } },
    '@/shared/api/http': { http: {} }, '@/shared/router/compat': router, '@/shared/router/listState': listState,
    '@/shared/pagination': { useRestPagination: () => ({ page: 1, pageSize: 20, search: '', pagingProps: {} }), paginationQueryKeys: { restPage: () => ['orders'] } },
    '@/shared/ui': { PageHeader, DataTable: () => null, Select: () => null, StatusChip: () => null, Tabs: () => null },
    '@/shared/lib/exportPages': {},
    '@/shared/lib': {}, '../allocationOrdersApi': {}, '../allocation.css': {}, '../components/DeliveryPlanningBatches': { DeliveryPlanningBatches: () => null }, '../components/PurchaseOrderBatches': { PurchaseOrderBatches: () => null },
  });
  return renderToStaticMarkup(React.createElement(AllocationRunPage));
}

test('allocation page no longer displays or fetches the introductory cutoff schedule', () => {
  const queryKeys = [];
  const html = render(queryKeys);
  assert.match(html, /Phân bổ đơn hàng/);
  assert.doesNotMatch(html, /Yêu cầu đặt hàng được gom|Đang tải lịch phân bổ|09:00|13:00|17:00/);
  assert.equal(queryKeys.some(key => key[0] === 'allocation-cutoff-times'), false);
});
