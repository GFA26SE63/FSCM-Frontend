const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const page = fs.readFileSync('src/features/allocation/pages/AllocationRunPage.tsx', 'utf8');

test('allocation page splits its three blocks into URL-backed tabs', () => {
  assert.match(page, /useEnumParam\('tab', \['batches', 'delivery', 'history'\] as const, 'batches'\)/);
  for (const [key, block] of [['batches', 'PurchaseOrderBatches'], ['delivery', 'DeliveryPlanningBatches'], ['history', 'DataTable']]) {
    assert.match(page, new RegExp(`hidden=\\{tab !== '${key}'\\}>\\s*<${block}\\b`));
  }
});
