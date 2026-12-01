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
const production = 'production';
const staging = 'staging';

test('staging environment resumes test APK, retaining PayOS query', () => {
  assert.equal(payOsAppReturnUrl('?status=PAID&orderCode=123', staging),
    'fscm-test://payos/return?status=PAID&orderCode=123');
  assert.equal(payOsAppReturnUrl('?cancel=true', staging), 'fscm-test://payos/return?cancel=true');
});

test('production environment selects production callback and official branding', () => {
  assert.equal(payOsAppReturnUrl('', production), 'fscm://payos/return');
  assert.equal(deployment.exports.deploymentBranding(production).logo, '/fscm-logo.png');
});

test('environment normalization and default keep branding and callback aligned', () => {
  assert.equal(payOsAppReturnUrl('', ' Production '), 'fscm://payos/return');
  assert.equal(payOsAppReturnUrl('', ''), 'fscm-test://payos/return');
  assert.equal(deployment.exports.deploymentBranding(staging).logo, '/branding/fscm-test.png');
});

test('callback parameters cannot select an arbitrary scheme', () => {
  assert.equal(payOsAppReturnUrl('?scheme=evil&redirect=https://example.com', staging),
    'fscm-test://payos/return?scheme=evil&redirect=https://example.com');
});
