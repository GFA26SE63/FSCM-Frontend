const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => Object.hasOwn(mocks, name)
    ? mocks[name]
    : name === '@/shared/api/graphql' ? { graphql: async () => ({ entities: { promotionReads: [] } }) } : require(name), module, module.exports);
  return module.exports;
}

test('promoApi.usage sends exact program, selected pagination and reporting window to GraphQL', async () => {
  const calls = [];
  const { promoApi } = load('features/promos/api.ts', {
    '@/shared/api/http': {},
    '@/features/reports/reportsGraphql': load('features/reports/reportsGraphql.ts', {
      '@/shared/api/graphql': { graphql: async (query, { query: params }) => {
        assert.match(query, /promotionsReport\(query: \$query\)/);
        calls.push({ params });
        return { promotionsReport: {
          items: {
            totalCount: 1,
            items: [{
              id: '1', acceptedAt: '2026-11-10T00:00:00Z', retailerCode: 'RT01', retailerName: 'Cửa hàng 1',
              orderId: 'ord-1', orderCode: 'SO-001', sku: 'SKU-1', productName: 'Sữa', quantity: 5,
              totalDiscountAmount: 50000, orderStatus: 'Completed',
            }],
          },
        } };
      } },
    }),
  });

  const res = await promoApi.usage('KM-SUMMER', {
    page: 2, pageSize: 20, itemSearch: 'SO-001', itemOrderStatus: 'Completed',
    itemSort: 'quantity', itemSortDescending: false,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.page, 2);
  assert.equal(calls[0].params.pageSize, 20);
  assert.equal(calls[0].params.exactProgramCode, 'KM-SUMMER');
  assert.equal(calls[0].params.itemSearch, 'SO-001');
  assert.equal(calls[0].params.itemOrderStatus, 'Completed');
  assert.equal(calls[0].params.itemSort, 'quantity');
  assert.equal(calls[0].params.itemSortDescending, false);
  const rangeDays = (Date.parse(calls[0].params.toDate) - Date.parse(calls[0].params.fromDate)) / 86400000;
  assert.ok(rangeDays <= 366, 'Promo usage window must respect backend 367-day limit');
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].orderCode, 'SO-001');
  assert.equal(res.items[0].discountAmount, 50000);
});

test('PromotionsReportView contains promotion-grouping tabs and program summary columns', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/features/reports/PromotionsReportView.tsx'), 'utf8');
  assert.ok(source.includes('byProgram'));
  assert.ok(source.includes('Tổng hợp theo khuyến mãi'));
  assert.ok(source.includes('Chi tiết các đơn hàng áp dụng'));
  assert.ok(source.includes('Hiệu quả từng chương trình khuyến mãi'));
  assert.ok(source.includes("header: 'Tổng giảm'"));
  assert.ok(source.includes('formatNumber(p.discountRatePercent, 1)}% trước giảm'));
  assert.ok(source.includes('Xem đơn'));
});

test('PromoDetailPage links to the authorized promotion report instead of embedding usage', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/features/promos/pages/PromoDetailPage.tsx'), 'utf8');
  assert.ok(!source.includes('usePromoUsage'));
  assert.ok(!source.includes('Đơn hàng đã sử dụng & Hiệu quả khuyến mãi'));
  assert.ok(source.includes("canAccessReport('promotions', user)"));
  assert.ok(source.includes('/reports?kind=promotions&program='));
});
