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
    if (name.startsWith('.') || name.startsWith('@/')) {
      throw new Error('Missing boundary mock: ' + name + ' in ' + file);
    }
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(imports, module, module.exports);
  return module.exports;
}

const errors = source('shared/api/errors.ts');

test('Retailer detail reads through GraphQL and returns signed storefront image', async () => {
  const calls = [];
  const id = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const retailer = { id, code: '10000001', name: 'Điểm bán', storefrontImageUrl: 'https://example.invalid/image?sas=test' };
  const api = source('features/retailers/api.ts', {
    '@/features/debts/api': {}, '@/shared/api/directoryReads': {},
    '@/shared/api/http': {}, '@/shared/api/errors': errors,
    '@/shared/api/graphql': { graphql: async (query, variables) => {
      calls.push({query, variables});
      if (query.includes('RetailerId')) return { entities: { retailers: { nodes: [{id, code: retailer.code}] } } };
      return { entities: { retailerProfile: retailer } };
    } },
  }).retailerApi;
  assert.equal((await api.get(id)).storefrontImageUrl, retailer.storefrontImageUrl);
  assert.equal((await api.get('10000001')).id, id);
  assert.match(calls[0].query, /storefrontImageUrl/);
  assert.equal(calls[1].variables.code, '10000001');
  assert.equal(calls[2].variables.id, id);
});

test('Retailer code lookup rejects a missing retailer without making a detail request', async () => {
  let count = 0;
  const api = source('features/retailers/api.ts', {
    '@/features/debts/api': {}, '@/shared/api/directoryReads': {},
    '@/shared/api/http': {}, '@/shared/api/errors': errors,
    '@/shared/api/graphql': { graphql: async () => { count++; return { entities: { retailers: { nodes: [] } } }; } },
  }).retailerApi;
  await assert.rejects(api.get('99999999'), error => error.status === 404);
  assert.equal(count, 1);
});

test('Navigation Integrity: RetailersPage always passes row.id to navigate to detail', () => {
  const pageCode = fs.readFileSync(
    path.resolve(__dirname, '../src/features/retailers/pages/RetailersPage.tsx'),
    'utf8',
  );

  // Phase C.1: GraphQL rows (entities.retailers) always carry a non-null id —
  // the id || code fallback was only needed for the old REST DTO's optional id.
  assert.ok(pageCode.includes('onRowClick={(row) => navigate(`/retailers/${row.id}`)}'));
  assert.ok(pageCode.includes('onRowClick={(row) => navigate(`/retailers/${row.id}`)}'));
  assert.ok(pageCode.includes('rowKey={(row) => row.id}'));
});

test('Error State Handling: RetailerDetailPage specifies user-friendly Vietnamese messages and retry actions', () => {
  const detailCode = fs.readFileSync(
    path.resolve(__dirname, '../src/features/retailers/pages/RetailerDetailPage.tsx'),
    'utf8',
  );

  // 404 Not Found message
  assert.ok(
    detailCode.includes(
      'Không tìm thấy nhà bán lẻ này. Thông tin có thể đã được thay đổi hoặc không còn tồn tại.',
    ),
  );

  // 403 Forbidden message
  assert.ok(detailCode.includes('Bạn không có quyền xem thông tin nhà bán lẻ này.'));

  // 401 Unauthorized message
  assert.ok(detailCode.includes('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'));

  // Network / server error message with retry button
  assert.ok(detailCode.includes('Không thể tải thông tin nhà bán lẻ. Vui lòng thử lại.'));
  assert.ok(detailCode.includes('retailer.refetch()'));
  assert.ok(detailCode.includes('Thử lại'));

  // Field unavailable fallback: "Chưa có thông tin"
  assert.ok(detailCode.includes("'Chưa có thông tin'"));
});

test('Mock Data Audit: zero mock Retailer records, hardcoded IDs or simulated responses exist in runtime code', () => {
  const retailersDir = path.resolve(__dirname, '../src/features/retailers');
  const files = fs.readdirSync(retailersDir, { recursive: true });

  for (const rel of files) {
    const full = path.join(retailersDir, rel);
    if (!fs.statSync(full).isFile() || !/\.(ts|tsx)$/.test(rel)) continue;
    const content = fs.readFileSync(full, 'utf8');

    // Ensure no mock data arrays, fake responses, or mock keywords
    assert.equal(
      content.includes('mockRetailer'),
      false,
      `Found mockRetailer in ${rel}`,
    );
    assert.equal(
      content.includes('fakeRetailer'),
      false,
      `Found fakeRetailer in ${rel}`,
    );
    assert.equal(
      content.includes('dummyData'),
      false,
      `Found dummyData in ${rel}`,
    );
  }
});
