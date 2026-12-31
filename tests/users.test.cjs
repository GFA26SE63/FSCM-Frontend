const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function source(file, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('.') || name.startsWith('@/')) throw new Error('Missing mock: ' + name);
    return require(name);
  }, module, module.exports);
  return module.exports;
}

const errors = source('shared/api/errors.ts');
function apiWith(graphql) {
  return source('features/users/api.ts', {
    '@/shared/api/errors': errors,
    '@/shared/api/http': {},
    '@/shared/api/graphql': { graphql },
    './userPolicy': { assertCreatableRole() {} },
  }).userApi;
}

test('account history is filtered by target entity, paginated and excludes raw sensitive snapshots', async () => {
  let request;
  const page = { totalCount: 21, nodes: [], pageInfo: { hasNextPage: true, endCursor: 'next' } };
  const api = apiWith(async (query, variables) => {
    request = { query, variables };
    return { entities: { auditLogs: page } };
  });
  assert.deepEqual(await api.audit('target-user', 'previous'), page);
  assert.deepEqual(request.variables, { userId: 'target-user', after: 'previous' });
  assert.match(request.query, /entityName:\s*\{ eq: "UserAccount" \}/);
  assert.match(request.query, /entityId:\s*\{ eq: \$userId \}/);
  assert.match(request.query, /first: 20/);
  assert.match(request.query, /after: \$after/);
  assert.match(request.query, /createdAt: DESC/);
  assert.doesNotMatch(request.query, /oldValues|newValues|password|token|email|phone/i);
});

test('history authorization failures remain errors rather than empty successful history', async () => {
  const denied = new errors.ApiError(403, 'Forbidden');
  const api = apiWith(async () => { throw denied; });
  await assert.rejects(api.audit('target-user', null), (error) => error === denied);
});

test('account history resolves distinct actor names in one lookup for the current page', async () => {
  const requests = [];
  const page = {
    totalCount: 4,
    nodes: [
      { id: '1', userAccountId: 'actor-1' },
      { id: '2', userAccountId: 'actor-2' },
      { id: '3', userAccountId: 'actor-1' },
      { id: '4', userAccountId: null },
    ],
    pageInfo: { endCursor: null, hasNextPage: false },
  };
  const api = apiWith(async (query, variables) => {
    requests.push({ query, variables });
    return query.includes('UserAuditActors')
      ? { entities: { userAccounts: { nodes: [{ id: 'actor-1', fullName: 'Nguyễn Văn An' }] } } }
      : { entities: { auditLogs: page } };
  });
  const history = await api.audit('target', null);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].variables, { ids: ['actor-1', 'actor-2'] });
  assert.deepEqual(history.nodes.map(entry => entry.actorName), ['Nguyễn Văn An', null, 'Nguyễn Văn An', null]);
});

test('account history page size is sent to GraphQL and total count stays server-provided', async () => {
  const requests = [];
  const api = apiWith(async (query, variables) => {
    requests.push({ query, variables });
    return { entities: { auditLogs: { totalCount: 45, nodes: [], pageInfo: { hasNextPage: true, endCursor: 'next' } } } };
  });
  const page = await api.audit('target-user', null, 50);
  assert.match(requests[0].query, /first: 50/);
  assert.match(requests[0].query, /totalCount/);
  assert.equal(page.totalCount, 45);
  assert.deepEqual(requests[0].variables, { userId: 'target-user', after: null });
  await assert.rejects(api.audit('target-user', null, 500));
  assert.equal(requests.length, 1);
});

test('missing history or unusable next cursor is not treated as an empty page', async () => {
  for (const result of [
    { entities: null },
    { entities: { auditLogs: { totalCount: 21, nodes: [], pageInfo: { hasNextPage: true, endCursor: null } } } },
    { entities: { auditLogs: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } },
  ]) {
    const api = apiWith(async () => result);
    await assert.rejects(api.audit('target-user', null), { status: 502 });
  }
});

test('history is Admin-only and renders backend audit metadata without inventing a locking reason', () => {
  let role = 'Admin';
  const requests = [];
  const Wrap = ({ children }) => React.createElement('section', null, children);
  const { UserAuditPanel } = source('features/users/components/UserAuditPanel.tsx', {
    '@/shared/ui/ListExcelButton': { ListExcelButton: () => null },
    '@/shared/lib/exportPages': {}, '../api': { userApi: {} },
    '@/shared/auth/permissions': { hasOperation: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true, hasScreen: (user, key) => user?.role === 'Admin' || user?.permissions?.includes(key) === true },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user: { role } }) },
    '@/shared/lib': { formatDateTime: (value) => value },
    '@/shared/ui': {
      Card: Wrap,
      Button: ({ children }) => React.createElement('button', null, children),
      Pagination: ({ totalCount }) => React.createElement('nav', null, `${totalCount} bản ghi`),
      QueryState: ({ query, children }) => children(query.data),
      SimpleTable: ({ rows, columns }) => React.createElement('div', null,
        rows.map((row) => React.createElement('div', { key: row.id },
          columns.map((column) => React.createElement('span', { key: column.header }, column.cell(row)))))),
    },
    '../hooks': { useUserAudit: (...args) => {
      requests.push(args);
      return { data: {
        totalCount: 1,
        nodes: [{ id: 'audit1', action: 'Deactivated', userAccountId: 'actor-id', actorName: 'Nguyễn Văn An', createdAt: '2026-11-10', reason: null }],
        pageInfo: { hasNextPage: false, endCursor: null },
      } };
    } },
  });
  const render = () => renderToStaticMarkup(React.createElement(UserAuditPanel, { userId: 'target-user' }));
  const html = render();
  assert.match(html, /Vô hiệu hóa tài khoản/);
  assert.match(html, /Nguyễn Văn An/);
  assert.doesNotMatch(html, /actor-id/);
  assert.match(html, /Không được ghi nhận/);
  assert.deepEqual(requests.at(-1), ['target-user', null, true, 20]);
  role = 'Operator';
  assert.equal(render(), '');
  assert.deepEqual(requests.at(-1), ['target-user', null, false, 20]);
});

test('create-user dialog provides an accessible password visibility toggle', () => {
  const dialog = fs.readFileSync(
    path.resolve(__dirname, '../src/features/users/components/UserDialog.tsx'),
    'utf8',
  );

  assert.match(dialog, /const \[showPassword, setShowPassword\] = useState\(false\)/);
  assert.match(dialog, /type=\{showPassword \? 'text' : 'password'\}/);
  assert.match(dialog, /className="password-toggle"/);
  assert.match(dialog, /aria-label=\{showPassword \? 'Ẩn mật khẩu' : 'Hiện mật khẩu'\}/);
  assert.match(dialog, /onClick=\{\(\) => setShowPassword\(\(visible\) => !visible\)\}/);
});
