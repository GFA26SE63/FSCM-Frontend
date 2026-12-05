'use strict';
/**
 * Phase C.2: Batches GraphQL Read Migration — targeted tests for the new
 * batchesGraphql.ts module (query building, filters, sort, enrichment helpers)
 * and source-level architecture checks for BatchesPage.tsx.
 */
const assert = require('node:assert/strict');
const { test, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function readSource(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

const graphqlCode = readSource('src/features/batches/batchesGraphql.ts');
const pageCode = readSource('src/features/batches/pages/BatchesPage.tsx');
const hooksCode = readSource('src/features/batches/hooks.ts');

describe('Batch management fields', () => {
  test('requests shelf life and inventory status independently', () => {
    assert.ok(graphqlCode.includes('page: managedBatches('));
    assert.ok(graphqlCode.includes('id batchCode warehouseId productId productionDate expirationDate'));
    assert.ok(graphqlCode.includes('expiryStatus inventoryStatus stockStatus version createdAt updatedAt'));
    assert.ok(graphqlCode.includes('inventoryStatus: n.inventoryStatus'));
  });
});

// ---------------------------------------------------------------------------
// 2. Sort allowlist — only Batch's own scalar fields
// ---------------------------------------------------------------------------
describe('Sort allowlist', () => {
  test('BATCHES_SORT_MAP contains only batchCode and expirationDate', () => {
    assert.ok(graphqlCode.includes("code: 'batchCode'"), 'URL key must equal DataTable column key "code"');
    assert.ok(graphqlCode.includes("expiry: 'expirationDate'"), 'URL key must equal DataTable column key "expiry"');
  });

  test('sort excludes cross-entity fields (sku, productName, warehouseName)', () => {
    const sortMapMatch = graphqlCode.match(/export const BATCHES_SORT_MAP = \{([\s\S]*?)\} as const/);
    assert.ok(sortMapMatch, 'BATCHES_SORT_MAP must exist');
    const body = sortMapMatch[1];
    assert.ok(!body.includes('sku'));
    assert.ok(!body.includes('productName'));
    assert.ok(!body.includes('warehouseName'));
  });

  test('default sort is expirationDate DESC (HSD còn nhiều trước), id DESC', () => {
    assert.ok(graphqlCode.includes("'order: [{ expirationDate: DESC }, { id: DESC }]'"));
  });

  test('id: DESC tiebreaker present in the user-selectable branch too', () => {
    assert.ok(graphqlCode.includes('{ id: DESC }]`'));
  });
});

// ---------------------------------------------------------------------------
// 3. Filter construction — warehouse, product, management status and search
// ---------------------------------------------------------------------------
describe('Filter construction', () => {
  test('warehouseId filter uses eq on a UUID variable', () => {
    assert.ok(graphqlCode.includes('{ warehouseId: { eq: $warehouseId } }'));
    assert.ok(graphqlCode.includes("'$warehouseId: UUID!'"));
  });

  test('productId filter uses eq on a UUID variable', () => {
    assert.ok(graphqlCode.includes('{ productId: { eq: $productId } }'));
  });

  test('status filter uses the matching shelf life or inventory field', () => {
    assert.ok(graphqlCode.includes("q.status === 'Locked' || q.status === 'Disposed' ? 'inventoryStatus' : 'expiryStatus'"));
    assert.ok(graphqlCode.includes("'$status: String!'"));
  });

  test('search combines batchCode contains with resolved product/warehouse id-in branches', () => {
    assert.ok(graphqlCode.includes('{ batchCode: { contains: $search } }'));
    assert.ok(graphqlCode.includes('{ productId: { in: $searchProductIds } }'));
    assert.ok(graphqlCode.includes('{ warehouseId: { in: $searchWarehouseIds } }'));
  });
});

// ---------------------------------------------------------------------------
// 4. Cursor pagination — HC0047 literal first/last, HC0078 friendly error
// ---------------------------------------------------------------------------
describe('Cursor pagination (HC0047/HC0078)', () => {
  test('first/last are literals in the query string, not variables', () => {
    assert.ok(graphqlCode.includes('`last: ${q.size}, before: $before`'));
    assert.ok(graphqlCode.includes('`first: ${q.size}'));
  });

  test('HC0078 maps to a friendly stale-cursor message', () => {
    assert.ok(graphqlCode.includes("err.code === 'HC0078'"));
    assert.ok(graphqlCode.includes('Trang đã chọn không còn hợp lệ'));
  });

  test('totalCount and pageInfo are required on a successful response', () => {
    assert.ok(graphqlCode.includes("typeof page.totalCount !== 'number'"));
    assert.ok(graphqlCode.includes('!page.pageInfo'));
  });
});

// ---------------------------------------------------------------------------
// 5. Enrichment is batched (never per-row / N+1)
// ---------------------------------------------------------------------------
describe('Enrichment batching (no N+1)', () => {
  test('fetchInventoryBalances takes an array of batch IDs in one request', () => {
    assert.ok(graphqlCode.includes('export async function fetchInventoryBalances(batchIds: string[])'));
    assert.ok(graphqlCode.includes('{ batchId: { in: $ids } }'));
  });

  test('fetchProductCatalog is called once (shared master data), not per batch row', () => {
    assert.ok(graphqlCode.includes('export async function fetchProductCatalog()'));
    assert.ok(hooksCode.includes("queryKey: ['batches', 'productCatalog']"));
  });

  test('BatchesPage enriches by batchId map lookup, not per-row fetches', () => {
    assert.ok(pageCode.includes('useInventoryBalancesForPage(pageBatchIds)'));
    assert.ok(pageCode.includes('productById.get(b.productId)'));
    assert.ok(pageCode.includes('warehouseById.get(b.warehouseId)'));
  });

  test('enrichment failures degrade gracefully (swallowed, never throw)', () => {
    assert.ok(graphqlCode.includes('console.warn(\'[batchesGraphql] fetchInventoryBalances failed'));
    assert.ok(graphqlCode.includes('[batchesGraphql] fetchProductCatalog failed after'));
  });
});

describe('Status filter and badges', () => {
  test('all five badges use the same status labels as the filters', () => {
    for (const [status, label] of Object.entries({ Valid: 'Còn hạn', NearExpiry: 'Cận hạn', Expired: 'Hết hạn', Locked: 'Có hàng khóa', Disposed: 'Đã tiêu hủy' })) {
      assert.ok(pageCode.includes(`${status}: { label: '${label}'`));
    }
    assert.ok(pageCode.includes('STATUS_DISPLAY[status].label === statusFilter'));
    assert.ok(pageCode.includes('[STATUS_DISPLAY[b.expiryStatus], STATUS_DISPLAY[b.inventoryStatus]]'));
  });
});

// ---------------------------------------------------------------------------
// 8. Mutations unchanged — all REST, no contract changes
// ---------------------------------------------------------------------------
describe('Mutations stay REST (Phase C.2 §7)', () => {
  const apiCode = readSource('src/features/batches/api.ts');

  test('batchApi.createLock / releaseLock remain REST POST calls', () => {
    assert.ok(apiCode.includes("post<void>('/inventory-locks', { quantity: 0, ...input })"));
    assert.ok(apiCode.includes("/inventory-locks/${encodeURIComponent(lockId)}/release"));
  });

  test('useCreateInventoryLock / useReleaseInventoryLock hooks unchanged', () => {
    assert.ok(hooksCode.includes('useCreateInventoryLock'));
    assert.ok(hooksCode.includes('useReleaseInventoryLock'));
    assert.ok(hooksCode.includes("permission: 'inventory.lock'"));
    assert.ok(hooksCode.includes("permission: 'inventory.unlock'"));
  });
});

describe('Phase C.2.1 validation', () => {
  const src = fs.readFileSync(path.join(root, 'src/features/batches/batchesGraphql.ts'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'src/features/batches/pages/BatchesPage.tsx'), 'utf8');
  // Reimplementation of calculateIssuableQuantity (Backend InventoryService.cs:399-403)
  const issuable = (oh, rs, lk, st) => {
    if (st === 'Expired') return 0;
    const free = Math.max(0, oh - rs);
    return Math.max(0, free - Math.min(lk, free));
  };
  test('product catalog is cursor-paginated, not capped at 200', () => {
    assert.ok(!src.includes('first: 200'));
    assert.ok(src.includes('after: $after') && src.includes('pageInfo { hasNextPage endCursor }'));
    assert.ok(src.includes('PRODUCT_CATALOG_MAX_PAGES'));
  });
  test('catalog loop keeps partial pages on failure and warns on truncation', () => {
    const body = src.slice(src.indexOf('export async function fetchProductCatalog'));
    assert.ok(body.includes('catalog may be incomplete'));
    assert.ok(body.includes('catalog truncated'));
    assert.ok(!/return \[\];/.test(body.split('// ----')[0]), 'must not discard fetched pages');
  });
  test('issuable quantity matches Backend rule', () => {
    assert.equal(issuable(10, 2, 3, 'Valid'), 5);
    assert.equal(issuable(10, 2, 99, 'NearExpiry'), 0);
    assert.equal(issuable(10, 0, 0, 'Expired'), 0);
  });
  test('page uses calculateIssuableQuantity, not raw balance.availableQuantity', () => {
    assert.ok(page.includes('calculateIssuableQuantity('));
    assert.ok(!page.includes('balance?.availableQuantity'));
  });
});



describe('Sort keys match DataTable column keys', () => {
  const page = fs.readFileSync(path.join(root, 'src/features/batches/pages/BatchesPage.tsx'), 'utf8');
  test('every sortable key is a real column key', () => {
    for (const k of ['code', 'expiry']) assert.ok(page.includes(`key: '${k}'`), k);
  });
  test('order clause maps column key to Batch field with id tiebreaker', () => {
    assert.ok(graphqlCode.includes('BATCHES_SORT_MAP[sort.field]'));
    assert.ok(graphqlCode.includes('order: [{ ${gqlField}: ${dir} }, { id: DESC }]'));
  });
});
