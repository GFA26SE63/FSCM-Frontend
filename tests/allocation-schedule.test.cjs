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

function render(schedule) {
  const router = { useNavigate: () => () => {} };
  const listState = { useReturnToList: () => () => {}, useEnumParam: (_, __, initial) => [initial, () => {}] };
  const { PageHeader } = load('shared/ui/PageHeader.tsx', {
    '@/shared/router/compat': router, '@/shared/router/listState': listState, './Button': { Button: () => null },
  });
  const { AllocationRunPage } = load('features/allocation/pages/AllocationRunPage.tsx', {
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role: 'Operator' } }) },
    '@/shared/auth/permissions': { hasOperation: () => false },
    '../allocationTraceApi': { allocationTracePermission: 'api:PurchaseOrderBatches.Trace' },
    '@tanstack/react-query': { useQuery: options => options.queryKey[0] === 'allocation-cutoff-times' ? schedule : { data: { items: [] } } },
    '@/shared/api/http': { http: {} }, '@/shared/router/compat': router, '@/shared/router/listState': listState,
    '@/shared/pagination': { useRestPagination: () => ({ page: 1, pageSize: 20, search: '', pagingProps: {} }), paginationQueryKeys: { restPage: () => ['orders'] } },
    '@/shared/ui': { PageHeader, DataTable: () => null, Select: () => null, StatusChip: () => null },
    '@/shared/lib': {}, '../allocationOrdersApi': {}, '../components/DeliveryPlanningBatches': { DeliveryPlanningBatches: () => null }, '../components/PurchaseOrderBatches': { PurchaseOrderBatches: () => null },
  });
  return renderToStaticMarkup(React.createElement(AllocationRunPage));
}

test('allocation page visibly renders server cutoff times with the real top-level PageHeader', () => {
  const html = render({ data: ['08:30', '12:15', '18:45'] });
  assert.match(html, /08:30, 12:15, 18:45/);
  assert.match(html, /giờ Việt Nam/);
  assert.doesNotMatch(html, /09:00/);
});

test('allocation page shows a loading state instead of invented cutoff defaults', () => {
  const html = render({ data: undefined, isError: false });
  assert.match(html, /Đang tải lịch phân bổ/);
  assert.doesNotMatch(html, /09:00|13:00|17:00/);
});

test('allocation page explains a failed schedule read instead of displaying stale hours', () => {
  const html = render({ data: undefined, isError: true });
  assert.match(html, /Không đọc được lịch phân bổ/);
  assert.doesNotMatch(html, /09:00|13:00|17:00/);
});
