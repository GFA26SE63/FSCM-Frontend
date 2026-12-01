const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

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
    throw new Error('Missing boundary mock: ' + name + ' in ' + file);
  };
  new Function('require', 'module', 'exports', 'window', code)(
    imports, module, module.exports, mocks.window,
  );
  return module.exports;
}

test('forgot-password submits only the normalized email to the backend contract', async () => {
  const calls = [];
  const identityHttp = {
    post: async (url, body) => {
      calls.push({ url, body });
      return { data: { message: 'Accepted' } };
    },
  };
  const errors = source('shared/api/errors.ts', {
    axios: { __esModule: true, default: { isAxiosError: () => false } },
  });
  const { authApi } = source('shared/auth/authApi.ts', {
    '../api/graphql': {},
    axios: { __esModule: true, default: { create: () => identityHttp } },
    '../api/http': { get: async () => ({}) },
    './tokenStore': {},
    '../api/errors': errors,
    '../lib/env': { env: { apiBaseUrl: 'https://api.example.test' } },
    './roles': { isPortalRole: () => true },
  });

  const result = await authApi.requestPasswordReset('  user@example.com  ');

  assert.deepEqual(calls, [{
    url: '/password-reset/request',
    body: { email: 'user@example.com' },
  }]);
  assert.equal(result.message, 'Accepted');
});

test('changing a password replaces the tokens without changing the active session', async () => {
  const tokens = {
    accessToken: 'new-access',
    accessTokenExpiresAt: '2099-01-01T00:00:00Z',
    refreshToken: 'new-refresh',
    refreshTokenExpiresAt: '2099-01-10T00:00:00Z',
  };
  const calls = [];
  const errors = source('shared/api/errors.ts', {
    axios: { __esModule: true, default: { isAxiosError: () => false } },
  });
  const { authApi } = source('shared/auth/authApi.ts', {
    '../api/graphql': {},
    axios: { __esModule: true, default: { create: () => ({}) } },
    '../api/http': {
      http: {
        post: async (path, body) => {
          calls.push([path, body]);
          return { data: { ...tokens, user: { id: 'user', fullName: 'Test', role: 'Admin' } } };
        }
      }
    },
    './tokenStore': {
      tokenStore: {
        getSession: () => ({ id: 'active-session' }),
        rotate: (id, updated) => { calls.push([id, updated]); return true; },
      }
    },
    '../api/errors': errors,
    '../lib/env': { env: { apiBaseUrl: 'https://api.example.test' } },
    './roles': { isPortalRole: () => true },
  });
  await authApi.changePassword('Old#Password1', 'New#Password2', 'New#Password2');
  assert.deepEqual(calls, [
    ['/auth/password/change', { currentPassword: 'Old#Password1', newPassword: 'New#Password2', confirmPassword: 'New#Password2' }],
    ['active-session', tokens],
  ]);
});

test('reset-password confirms with the emailed token and the new password', async () => {
  const calls = [];
  const identityHttp = { post: async (url, body) => { calls.push({ url, body }); return { data: undefined }; } };
  const errors = source('shared/api/errors.ts', {
    axios: { __esModule: true, default: { isAxiosError: () => false } },
  });
  const { authApi } = source('shared/auth/authApi.ts', {
    '../api/graphql': {},
    axios: { __esModule: true, default: { create: () => identityHttp } },
    '../api/http': { get: async () => ({}) },
    './tokenStore': {},
    '../api/errors': errors,
    '../lib/env': { env: { apiBaseUrl: 'https://api.example.test' } },
    './roles': { isPortalRole: () => true },
  });

  await authApi.confirmPasswordReset('token-1', 'Another#Pass2');

  assert.deepEqual(calls, [{
    url: '/password-reset/confirm',
    body: { token: 'token-1', password: 'Another#Pass2' },
  }]);
});

test('reset-password page is public and mirrors the backend password rule', () => {
  const routerSource = fs.readFileSync(path.resolve(__dirname, '../src/app/router.tsx'), 'utf8');
  assert.match(routerSource, /<Route path="\/reset-password" exact><ResetPasswordPage \/><\/Route>/);
  assert.ok(routerSource.indexOf('/reset-password') < routerSource.indexOf('<RequireAuth>'));

  const { passwordRuleError } = source('app/pages/ResetPasswordPage.tsx', {
    react: { useState: () => [] },
    '@/shared/router/compat': {},
    '@/shared/auth/authApi': {},
    '@/shared/api/errors': {},
    '@/shared/ui': {},
    'react/jsx-runtime': {},
  });
  assert.equal(passwordRuleError('Another#Pass2'), null);
  for (const weak of ['Short#1a', 'another#pass2', 'ANOTHER#PASS2', 'Another#Passx', 'AnotherPass22'])
    assert.notEqual(passwordRuleError(weak), null, weak);
});

test('remember-login UI never persists the password', () => {
  const loginSource = fs.readFileSync(
    path.resolve(__dirname, '../src/app/pages/LoginPage.tsx'),
    'utf8',
  );

  assert.match(loginSource, /fscm\.remembered-login-email/);
  assert.doesNotMatch(loginSource, /localStorage\.setItem\([^,]+,\s*password/);
  assert.match(loginSource, /Quên mật khẩu\?/);
  assert.match(loginSource, /aria-label=\{showPassword \? 'Ẩn mật khẩu' : 'Hiện mật khẩu'\}/);
});

test('Google sign-in initializes once when the login button is remounted', async () => {
  const credentials = [];
  const initializeCalls = [];
  const renderCalls = [];
  const cleanups = [];
  const errors = [];
  const identity = {
    initialize(options) { initializeCalls.push(options); },
    renderButton(host, options) { renderCalls.push(options); },
  };
  const { GoogleSignInButton } = source('shared/auth/GoogleSignInButton.tsx', {
    window: { google: { accounts: { id: identity } } },
    react: {
      useRef: (initial) => ({ current: initial ?? { replaceChildren() { } } }),
      useEffect: (effect) => cleanups.push(effect()),
    },
    'react/jsx-runtime': { jsx: () => null },
  });
  const mount = (name) => GoogleSignInButton({
    clientId: 'test-client',
    onCredential: (credential) => credentials.push([name, credential]),
    onError: () => errors.push(name),
  });

  mount('first');
  await Promise.resolve();
  assert.equal(initializeCalls.length, 1);
  const callback = initializeCalls[0].callback;
  cleanups.splice(0).forEach((cleanup) => cleanup?.());
  callback({ credential: 'unmounted' });

  mount('second');
  await Promise.resolve();
  callback({ credential: 'token' });
  callback({});

  assert.equal(initializeCalls.length, 1);
  assert.deepEqual(renderCalls.map(({ locale, width }) => [locale, width]), [['vi', 368], ['vi', 368]]);
  assert.deepEqual(credentials, [['second', 'token']]);
  assert.deepEqual(errors, ['second']);
});

test('successful login uses the user returned with the session without a second me request', () => {
  const contextSource = fs.readFileSync(
    path.resolve(__dirname, '../src/shared/auth/AuthContext.tsx'),
    'utf8',
  );

  const authenticateBody = contextSource.slice(
    contextSource.indexOf('const authenticate'),
    contextSource.indexOf('const loginWithPassword'),
  );

  assert.match(authenticateBody, /const currentUser = session\.user/);
  assert.doesNotMatch(authenticateBody, /authApi\.me\(\)/);
});
