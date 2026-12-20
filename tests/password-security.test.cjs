const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), mod.exports, mod);
  return mod.exports;
}

test('security settings select server policy and both templates through GraphQL without client defaults', async () => {
  const policy = { maxFailedAttempts: 3, lockoutMinutes: 7, notifyFailedPassword: false, notifyAccountLocked: true };
  const template = { subject: 'Cảnh báo', body: '{{failedAttempts}}' };
  const rows = ['email.failed_password', 'email.account_locked', 'email.password_reset', 'email.retailer_account_created', 'email.retailer_activation_otp']
    .map(key => ({ key, value: template }));
  rows.push({ key: 'auth.password_security', value: policy }, { key: 'auth.retailer_otp', value: { lifetimeMinutes: 5 } },
    { key: 'auth.password_reset', value: { resendCooldownSeconds: 60, linkLifetimeMinutes: 30 } });
  const { emailTemplatesApi } = load('features/config/api.ts', {
    '@/shared/api/graphql': { graphql: async query => {
      assert.match(query, /businessConfigurations\s*\{\s*key value\s*\}/);
      return { businessConfigurations: rows };
    } },
    '@/shared/api/http': { post() { throw new Error('Unexpected REST'); }, put() {} },
  });
  const result = await emailTemplatesApi.current();
  assert.deepEqual(result.passwordSecurityPolicy, policy);
  assert.deepEqual(result.failedPassword, template);
  assert.deepEqual(result.accountLocked, template);
  rows.splice(rows.findIndex(row => row.key === 'auth.password_security'), 1);
  await assert.rejects(emailTemplatesApi.current(), /quy tắc nhập sai mật khẩu/);
});

test('security form blocks invalid submissions and preserves independent email switches', () => {
  for (const [attempts, minutes, valid] of [['3', '7', true], ['0', '15', false], ['21', '15', false],
    ['5', '1441', false], ['1.5', '15', false], ['', '15', false]]) {
    const state = [attempts, minutes, false, true];
    let index = 0;
    const writes = [];
    const Button = () => null;
    let rejected = null;
    const validationHook = load('features/config/useSaveValidation.ts', {
      react: { useState: () => [rejected, value => { rejected = value; }] },
    });
    const { PasswordSecurityPolicyForm } = load('features/config/components/PasswordSecurityPolicyForm.tsx', {
      '../useSaveValidation': validationHook,
      react: { useState: () => [state[index++], () => {}] },
      '@/shared/ui': { Button, Callout: 'div', Card: 'section', FormField: 'label', Input: 'input', ToggleSwitch: 'input' },
      '../validation': load('features/config/validation.ts', {}),
      '../hooks': { useSaveConfigurationEntries: () => ({ mutate: entries => writes.push(entries), isPending: false }) },
    });
    const render = () => PasswordSecurityPolicyForm({ initial: { maxFailedAttempts: 5, lockoutMinutes: 15,
      notifyFailedPassword: true, notifyAccountLocked: true } });
    const find = node => !node || typeof node !== 'object' ? undefined : node.type === Button ? node :
      [node.props?.children].flat(Infinity).map(find).find(Boolean);
    const button = find(render());
    assert.ok(!button.props.disabled);
    assert.equal(rejected, null);
    button.props.onClick();
    assert.equal(rejected !== null, !valid);
    assert.deepEqual(writes, valid ? [[{ key: 'auth.password_security', value: {
      maxFailedAttempts: 3, lockoutMinutes: 7, notifyFailedPassword: false, notifyAccountLocked: true,
    } }]] : []);
  }
});
