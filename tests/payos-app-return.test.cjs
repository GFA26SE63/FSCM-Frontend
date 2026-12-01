const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const mod = { exports: {} };
const deployment = { exports: {} };
new Function('exports', 'module', ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../src/shared/lib/deploymentEnvironment.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
).outputText)(deployment.exports, deployment);
new Function('exports', 'module', 'require', ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../src/app/pages/payOsAppReturnUrl.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
).outputText)(mod.exports, mod, () => deployment.exports);
const { payOsAppReturnUrl } = mod.exports;
const production = 'https://app-fscm-api-production-g0hmgne5cvetgzby.southeastasia-01.azurewebsites.net/api/v1';
const staging = 'https://app-fmcg-api-dev-e4f6bdg2h2bfehbq.southeastasia-01.azurewebsites.net/api/v1';

test('test backend always resumes test APK, retaining PayOS query', () => {
  assert.equal(payOsAppReturnUrl('?status=PAID&orderCode=123', staging, 'https://fscm-frontend.vercel.app'),
    'fscm-test://payos/return?status=PAID&orderCode=123');
  assert.equal(payOsAppReturnUrl('?cancel=true', staging, 'https://fscm-frontend-production.vercel.app'),
    'fscm-test://payos/return?cancel=true');
});
test('production backend resumes production APK even on a preview domain', () => {
  assert.equal(payOsAppReturnUrl('', production, 'https://preview.vercel.app'), 'fscm://payos/return');
});
test('relative API uses deployed production domain; local and test use test APK', () => {
  assert.equal(payOsAppReturnUrl('', '/api/v1', 'https://fscm-frontend-production.vercel.app'), 'fscm://payos/return');
  assert.equal(payOsAppReturnUrl('', '', 'http://localhost:5173'), 'fscm-test://payos/return');
  assert.equal(payOsAppReturnUrl('', '/api/v1', 'https://fscm-frontend.vercel.app'), 'fscm-test://payos/return');
});
test('callback parameters cannot select an arbitrary scheme', () => {
  assert.equal(payOsAppReturnUrl('?scheme=evil&redirect=https://example.com', staging, 'https://fscm-frontend.vercel.app'),
    'fscm-test://payos/return?scheme=evil&redirect=https://example.com');
});
