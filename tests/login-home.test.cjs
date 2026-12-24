const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function home(user) {
  const mocks = {
    '@/shared/router/compat': {
      Link: ({ to, children, ...props }) => React.createElement('a', { href: to, ...props }, children),
    },
    '@/shared/auth/AuthContext': { useAuth: () => ({ user }) },
    '@/shared/auth/permissions': { hasScreen: (account, key) => account?.role === 'Admin' || account?.permissions?.includes(key) },
    '@/shared/lib/branding': { branding: { logo: '/logo.svg' } },
    '@/shared/router/listState': { listHref: value => value },
    './home.css': {},
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/app/pages/HomePage.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(
    name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod,
  );
  return renderToStaticMarkup(React.createElement(mod.exports.HomePage));
}

test('authenticated home is the root route and shows the main shortcuts to Admin', () => {
  const router = fs.readFileSync(path.join(__dirname, '../src/app/router.tsx'), 'utf8');
  assert.match(router, /<Route path="\/" exact><HomePage \/><\/Route>/);
  const html = home({ role: 'Admin', name: 'Admin', permissions: [] });
  assert.match(html, /Xin chào, Admin/);
  assert.match(html, /href="\/dashboard"/);
  assert.match(html, /href="\/orders"/);
});

test('home shortcuts respect delegated screens', () => {
  const html = home({ role: 'WarehouseKeeper', permissions: ['warehouse-factory-requests'] });
  assert.match(html, /href="\/warehouse-factory-requests"/);
  assert.doesNotMatch(html, /href="\/orders"/);
});

test('home offers notifications when no shortcuts are available', () => {
  assert.match(home({ role: 'Operator', permissions: [] }), /href="\/notifications"/);
});
