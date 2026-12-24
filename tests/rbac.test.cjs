const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Execute the real TS/TSX modules with explicit boundary mocks; no browser or DB required.
function source(file, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const module = { exports: {} };
  const imports = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('.') || name.startsWith('@/')) {
      throw new Error('Missing boundary mock: ' + name + ' in ' + file);
    }
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(imports, module, module.exports);
  return module.exports;
}

const errors = source('shared/api/errors.ts');
const permissions = source('shared/auth/permissions.ts', {
  '../api/errors': errors,
  '../lib/env': { env: { useMock: false } },
});
const reportLayout = source('features/reports/reportLayout.ts', {
  '@/shared/auth/permissions': permissions,
  '@/shared/lib/status': source('shared/lib/status.ts'),
});
const roles = ['Admin', 'Operator', 'WarehouseKeeper', 'SalesManager'];
const user = (role) => ({ permissions: require('./authorization-fixtures.cjs').grantsFor(role, permissions), id: 'user-' + role, role, name: role, email: role + '@example.com' });

test('role assignment sends the configured role code and rejects Admin before issuing a command', async () => {
  const writes = [];
  const policy = source('features/users/userPolicy.ts', { '@/shared/api/errors': errors });
  const { userApi } = source('features/users/api.ts', {
    '@/shared/api/errors': errors,
    '@/shared/api/http': { http: { patch: async (url, body) => writes.push({ url, body }) } },
    '@/shared/api/graphql': { graphql: async () => ({}) },
    './userPolicy': policy,
  });
  await userApi.assignRole('account-1', 'CUSTOM_WAREHOUSE');
  assert.deepEqual(writes, [{ url: '/users/account-1/role', body: { role: 'CUSTOM_WAREHOUSE' } }]);
  await assert.rejects(userApi.assignRole('account-1', 'Admin'), { status: 400 });
  assert.equal(writes.length, 1);
});

test('server grants override role defaults, preserve empty revocations and support delegated screens', () => {
  for (const permission of Object.keys(permissions.ACTION_SCREENS)) {
    const key = permissions.ACTION_SCREENS[permission];
    assert.equal(permissions.can({ ...user('Operator'), permissions: [] }, permission), false);
    assert.equal(permissions.can({ ...user('CustomRole'), permissions: [key, ...(permissions.ACTION_OPERATIONS[permission] ?? [])] }, permission), true);
    assert.equal(permissions.can({ ...user('CustomRole'), permissions: ['unrelated'] }, permission), false);
    assert.equal(permissions.can({ ...user('Admin'), permissions: [] }, permission), true);
  }
});

test('direct guards require the selected screen, resolve legacy aliases and reject wildcard grants', () => {
  let current = { ...user('CustomRole'), permissions: ['warehouse-inbound'] };
  const { RequireRole } = source('shared/auth/guards.tsx', {
    '@/shared/router/compat': { useLocation: () => ({ pathname: '/receipts' }), Navigate: () => null },
    './AuthContext': { useAuth: () => ({ status: 'authenticated', user: current }) },
    './roles': source('shared/auth/roles.ts'),
    '../ui/EmptyState': { EmptyState: ({ title }) => React.createElement('p', null, title) },
  });
  const render = (routeKey) => renderToStaticMarkup(React.createElement(RequireRole,
    { roles: ['Admin'], routeKey }, 'GRANTED'));
  assert.match(render('receipts'), /GRANTED/);
  assert.match(render('users'), /403/);
  assert.match(render(undefined), /403/);
  current = { ...user('WarehouseKeeper'), permissions: [] };
  assert.match(render('warehouse-inbound'), /403/);
});

test('overview shows reports granted by the server and highlights the active report', () => {
  const { MemoryRouter } = require('react-router-dom');
  const router = source('shared/router/compat.tsx');
  const routes = source('app/routes.tsx');
  let current = user('Admin');
  const { Sidebar } = source('app/layout/Sidebar.tsx', {
    '@/shared/lib/branding': { branding: { logo: '/fscm-logo.png' } },
    '@/shared/router/listState': { listHref: value => value },
    '@/shared/router/compat': router,
    '@/shared/auth/permissions': permissions,
    '@/features/reports/reportLayout': reportLayout,
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: current, logout() {} }) },
    '@/shared/auth/roles': source('shared/auth/roles.ts'),
    '@/shared/ui': { useToast: () => ({ show() {} }) },
    './ChangePasswordDialog': {},
    './SidebarIcon': source('app/layout/SidebarIcon.tsx'),
    '../routes': routes,
  });
  const render = (url) => renderToStaticMarkup(React.createElement(MemoryRouter, {
    initialEntries: [url],
  }, React.createElement(Sidebar)));
  const kinds = Object.keys(reportLayout.REPORT_TITLES);
  for (const kind of kinds) {
    const html = render(`/reports?kind=${kind}`);
    for (const report of kinds) assert.ok(html.includes(`href="/reports?kind=${report}"`));
    assert.equal((html.match(/class="menu menu-sub active(?: active)?"/g) ?? []).length, 1);
    assert.match(html, new RegExp(`class="menu menu-sub active(?: active)?"[^>]*href="/reports\\?kind=${kind}"`));
  }

  current = { ...user('Operator'), permissions: ['reports', 'api:BusinessReports.Claims'] };
  const limited = render('/reports');
  assert.deepEqual([...limited.matchAll(/href="\/reports\?kind=([^"]+)"/g)].map(match => match[1]), ['claims']);
  assert.match(limited, /class="menu menu-sub active(?: active)?"[^>]*href="\/reports\?kind=claims"/);
  assert.equal(reportLayout.canAccessReport('financial', current), false);
  assert.deepEqual(reportLayout.normalizeReportKind('financial', current), { kind: 'financial' });

  current = { ...user('WarehouseKeeper'), permissions: ['reports', 'api:BusinessReports.Financial'] };
  assert.match(render('/reports'), /href="\/reports\?kind=financial"/);
  current = { ...current, permissions: ['api:BusinessReports.Financial'] };
  assert.doesNotMatch(render('/reports'), /href="\/reports\?kind=/);
  current = { ...current, permissions: ['reports'] };
  assert.doesNotMatch(render('/reports'), /href="\/reports\?kind=/);
});

test('Admin has every portal capability while delegated roles stay scoped', () => {
  for (const role of roles) {
    assert.equal(permissions.can(user(role), 'salesGroups.manage'), role === 'Admin');
    assert.equal(permissions.can(user(role), 'loyalty.manage'), role === 'Admin');
    assert.equal(permissions.can(user(role), 'payments.collect'), ['Admin', 'Operator'].includes(role));
    assert.equal(permissions.can(user(role), 'territory.assign'), ['Admin', 'SalesManager'].includes(role));
  }
  assert.throws(() => permissions.assertPermission(null, 'users.manage'), { status: 401 });
  assert.throws(() => permissions.assertPermission(user('Operator'), 'loyalty.manage'), { status: 403 });
});

test('sidebar and direct URL guard handle all Portal roles, loading and anonymous sessions', () => {
  let session = { status: 'authenticated', user: null };
  const auth = { useAuth: () => session };
  const routes = source('app/routes.tsx');
  const Link = ({ to, children }) => React.createElement('a', { href: to }, children);
  const ui = {
    useToast: () => ({ error() {} }),
    EmptyState: ({ title }) => React.createElement('p', null, title),
  };
  const router = { NavLink: Link, useNavigate: () => () => {}, useLocation: () => ({ pathname: '/users' }),
    Navigate: () => React.createElement('p', null, 'LOGIN') };
  const { Sidebar } = source('app/layout/Sidebar.tsx', {
    '@/shared/lib/branding': { branding: { logo: '/fscm-logo.png' } },
    '@/shared/router/listState': { listHref: value => value },
    '@/shared/router/compat': router,
    '@/features/reports/reportLayout': reportLayout,
    '@/shared/hooks': { useCurrentTime: () => Date.now() },
    '@/shared/auth/permissions': { hasOperation: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true, hasScreen: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true },
    '@/shared/auth/AuthContext': auth,
    '@/shared/auth/roles': source('shared/auth/roles.ts'),
    '@/shared/lib/env': { env: { useMock: false } },
    '@/shared/ui': ui,
    '@/features/notifications': { useMenuBadges: () => ({ data: {} }) },
    './ChangePasswordDialog': {},
    './SidebarIcon': source('app/layout/SidebarIcon.tsx'),
    '../routes': routes,
  });
  const { RequireRole, RequireAuth } = source('shared/auth/guards.tsx', {
    '@/shared/router/compat': router,
    './AuthContext': auth,
    './roles': source('shared/auth/roles.ts'),
    '../ui/EmptyState': ui,
  });
  for (const role of roles) {
    session = { status: 'authenticated', user: user(role) };
    const menu = renderToStaticMarkup(React.createElement(Sidebar));
    assert.equal(menu.includes('href="/users"'), role === 'Admin');
    assert.match(menu, /lucide-house/);
    assert.match(menu, /Hồ sơ tài khoản/);
    assert.match(menu, /Đổi mật khẩu/);
    const direct = renderToStaticMarkup(React.createElement(RequireRole, { roles: ['Admin'] }, 'SECRET'));
    assert.equal(direct.includes('SECRET'), role === 'Admin');
    assert.equal(direct.includes('403'), role !== 'Admin');
  }
  session = { status: 'loading', user: null };
  assert.ok(!renderToStaticMarkup(React.createElement(RequireRole, { roles: ['Admin'] }, 'SECRET')).includes('SECRET'));
  session = { status: 'anonymous', user: null };
  assert.match(renderToStaticMarkup(React.createElement(RequireAuth, null, 'SECRET')), /LOGIN/);
});

test('Operator can view loyalty but cannot open its edit form or run program mutations', async () => {
  let current = user('Operator');
  let writes = 0;
  const auth = { useAuth: () => ({ user: current }) };
  const hookMocks = {
    '@tanstack/react-query': { useQuery() {} },
    '@/shared/auth/permissions': { hasOperation: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true, hasScreen: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true },
    '@/shared/auth/AuthContext': auth,
    '@/shared/hooks': {
      useApiMutation: (fn, options) => ({ mutateAsync: async (input) => {
        permissions.assertPermission(current, options.permission);
        return fn(input);
      } }),
    },
    './api': { loyaltyApi: {
      updateProgram: async () => { writes += 1; },
      createProgram: async () => { writes += 1; },
      setProgramActive: async () => { writes += 1; },
    } },
  };
  const mutationHooks = source('features/loyalty/hooks.ts', hookMocks);
  for (const hook of ['useUpdateProgram', 'useCreateProgram', 'useSetProgramActive']) {
    await assert.rejects(mutationHooks[hook]().mutateAsync({}), { status: 403 });
  }
  assert.equal(writes, 0);
  const fixture = { id: 'p1', code: 'LP-001', name: 'Program', spendAmountPerPoint: 100000,
    minimumRedeemPoints: 0, retailerIds: ['r1'], isActive: true,
    startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z' };
  const Wrapper = ({ children, actions }) => React.createElement('div', null, actions, children);
  const ui = {
    Button: ({ children, onClick }) => React.createElement('button', { onClick }, children),
    ActionDropdown: ({ items }) => React.createElement('div', null,
      items.map(item => React.createElement('button', { key: item.key, disabled: item.disabled, onClick: item.onClick }, item.label))),
    Card: Wrapper, Modal: () => null, Fields: () => null, Chip: Wrapper,
    DataTable: ({ rows, rowActions, actions }) => React.createElement('div', null,
      actions, rows?.map((r) => React.createElement('div', { key: r.id }, rowActions?.(r)))),
  };
  const { LoyaltyProgramsPanel } = source('features/loyalty/components/LoyaltyProgramsPanel.tsx', {
    './programTables': { useProgramTableSort: rows => ({ rows }) },
    '@/shared/router/compat': { useNavigate: () => () => {} },
    '@/shared/auth/permissions': { hasOperation: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true, hasScreen: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true },
    '@/shared/auth/AuthContext': auth,
    '@/shared/auth/permissions': permissions,
    '@/shared/api/errors': { errorMessage: String },
    '@/shared/ui': ui,
    '@/shared/lib': { formatInstantDateTime: String, formatMoney: String, formatNumber: String },
    '../hooks': { usePrograms: () => ({ data: [fixture] }), useSetProgramActive: () => ({}) },
    '../programForm': { programStatus: () => 'Running' },
    './ProgramDialog': { ProgramDialog: () => React.createElement('p', null, 'EDIT FORM') },
  });
  const operator = renderToStaticMarkup(React.createElement(LoyaltyProgramsPanel));
  for (const action of ['Sửa', 'Tạo chương trình', 'Tạm dừng', 'EDIT FORM']) {
    assert.ok(!operator.includes(action));
  }
  current = user('Admin');
  const admin = renderToStaticMarkup(React.createElement(LoyaltyProgramsPanel));
  assert.match(admin, /Sửa/);
  assert.match(admin, /Tạo chương trình/);
  assert.match(admin, /Tạm dừng/);
  await mutationHooks.useUpdateProgram().mutateAsync({});
  assert.equal(writes, 1);
});

test('manager territory uses scoped assignment reads and never the Admin user directory', async () => {
  const calls = [];
  const current = { ...user('SalesManager'), scope: { salesGroupIds: ['g1'] } };
  const { loadManagerTerritory, requireManagedGroup } = source('features/regions/managerTerritory.ts', {
    '@/shared/api/errors': errors,
    '@/shared/api/directoryReads': source('shared/api/directoryReads.ts', { './graphql': { graphql: async (query, params) => {
      calls.push({ query, params });
      if (query.includes('salesGroupReads(')) return { salesGroupReads: [
        { id: 'g1', code: 'A', name: 'Own', regionId: 'r1', regionCode: 'R', regionName: 'Region', isActive: true },
        { id: 'g2', code: 'B', regionId: 'r2', isActive: true },
      ] };
      if (query.includes('regionReads(')) return { regionReads: [{ id: 'r1', code: 'R', name: 'Region', isActive: true }, { id: 'r2' }] };
      assert.equal(params.salesGroupId, 'g1');
      if (query.includes('salesMembershipReads(')) return { salesMembershipReads: [{ userId: 's1', userFullName: 'Sales', userEmail: 's@example.com', isActive: true }] };
      if (query.includes('retailerAssignmentReads(')) return { retailerAssignmentReads: [{ retailerId: 'ret1', isActive: true }] };
      throw new Error('Unexpected request: ' + query);
    } } }),
  });
  const data = await loadManagerTerritory(current);
  assert.deepEqual(data.groups.map((g) => g.id), ['g1']);
  assert.deepEqual(data.areas.map((r) => r.id), ['r1']);
  assert.equal(data.staff[0].userId, 's1');
  assert.ok(!calls.some((c) => c.query.includes('userReads')));
  assert.equal(requireManagedGroup(data, 'A').id, 'g1');
  assert.throws(() => requireManagedGroup(data, 'g2'), { status: 403 });
  calls.length = 0;
  assert.deepEqual(await loadManagerTerritory({ ...current, scope: undefined }), { areas: [], groups: [], staff: [] });
  assert.equal(calls.length, 0);
});

test('revoked manager scope errors propagate instead of becoming an empty successful result', async () => {
  const forbidden = new errors.ApiError(403, 'Scope revoked');
  const { loadManagerTerritory } = source('features/regions/managerTerritory.ts', {
    '@/shared/api/errors': errors,
    '@/shared/api/directoryReads': source('shared/api/directoryReads.ts', { './graphql': { graphql: async (query) => {
      if (query.includes('salesGroupReads(')) return { salesGroupReads: [{ id: 'g1', isActive: true }] };
      if (query.includes('regionReads(')) return { regionReads: [] };
      throw forbidden;
    } } }),
  });
  await assert.rejects(loadManagerTerritory({ ...user('SalesManager'), scope: { salesGroupIds: ['g1'] } }), (e) => e === forbidden);
});

test('REST and GraphQL distinguish forbidden operations from expired sessions', async () => {
  let unauthorized = 0;
  let rejectResponse;
  const tokenStore = {
    get: () => 'test-token',

    getSession: () => null,

    onUnauthorized: () => {
      unauthorized += 1;
    },
  };
  source('shared/api/http.ts', {
    axios: { __esModule: true, default: { create: () => ({
      interceptors: {
        request: { use() {} },
        response: { use: (_success, failure) => { rejectResponse = failure; } },
      },
    }) } },
    '../lib/env': { env: { apiBaseUrl: 'https://api.example.test' } },
    '../auth/tokenStore': { tokenStore },
    './errors': errors,
  });
  await assert.rejects(rejectResponse(new errors.ApiError(403, 'Denied')), { status: 403 });
  assert.equal(unauthorized, 0);
  await assert.rejects(rejectResponse(new errors.ApiError(401, 'Expired')), { status: 401 });
  assert.equal(unauthorized, 1);

  let code = 'AUTH_NOT_AUTHORIZED';
  const { graphql } = source('shared/api/graphql.ts', {
    './http': { http: { post: async () => ({ data: { errors: [{ message: 'Access denied', extensions: { code } }] } }) } },
    './errors': errors,
    '../lib/env': { env: { apiBaseUrl: 'https://api.example.test' } },
    '../auth/tokenStore': { tokenStore },
  });
  await assert.rejects(graphql('query {}'), { status: 403, detail: 'Access denied' });
  assert.equal(unauthorized, 1);
  code = 'AUTH_NOT_AUTHENTICATED';
  await assert.rejects(graphql('query {}'), { status: 401 });
  assert.equal(unauthorized, 2);
});
