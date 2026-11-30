import { qrLabelApi } from '@/features/qr-labels/api';
import { graphql } from '@/shared/api/graphql';
import { post } from '@/shared/api/http';
import type { DiscountInput, DiscountSuggestion, LabelInfo, ShelfLifeTable, ShelfLifeTier } from './types';

const tableFields = 'id version effectiveFrom effectiveTo isActive note tiers { id scope productId productCategoryId minRemainingPercent maxRemainingPercent discountType discountValue }';

export const batchPromoApi = {
  suggestions: async (): Promise<DiscountSuggestion[]> => {
    const { batchDiscountSuggestions: rows } = await graphql<{
      batchDiscountSuggestions: {
        batchId: string; batchCode: string; warehouseCode: string; sku: string; productName: string;
        expirationDate: string; availableQuantity: number; remainingShelfLifeDays: number;
        remainingShelfLifePercent: number; suggestedDiscountPercent: number; currentDiscountPercent: number | null;
      }[];
    }>(`query BatchDiscountSuggestions {
      batchDiscountSuggestions {
        batchId batchCode warehouseCode sku productName expirationDate availableQuantity
        remainingShelfLifeDays remainingShelfLifePercent suggestedDiscountPercent currentDiscountPercent
      }
    }`);
    return rows.map(row => ({
      batchId: row.batchId, batchCode: row.batchCode, warehouseCode: row.warehouseCode, warehouseName: row.warehouseCode,
      sku: row.sku, productName: row.productName, expiry: row.expirationDate, available: row.availableQuantity,
      remainingDays: row.remainingShelfLifeDays, remainingPct: row.remainingShelfLifePercent,
      suggestedPct: row.suggestedDiscountPercent, activeDiscountPct: row.currentDiscountPercent,
    }));
  },
  create: async (input: DiscountInput) => {
    const items = [];
    for (const item of input.items) {
      items.push(await post<{ promotionCode: string }>(`/batch-discounts/batches/${encodeURIComponent(item.batchId)}`, {
        discountPercent: item.discountPct,
        startAt: `${input.validFrom}T00:00:00+07:00`,
        endAt: `${input.validTo}T23:59:59+07:00`,
      }));
    }
    return { items };
  },
  label: async (code: string): Promise<LabelInfo> => {
    const { label } = await qrLabelApi.detail(code);
    return { code: label.qrCode, batchCode: label.batchCode, sku: label.sku, productName: label.productName,
      expiry: label.expirationDate, qty: label.quantity };
  },
  shelfLifeCurrent: () => graphql<{ currentShelfLifeDiscount: ShelfLifeTable }>(`query CurrentShelfLifeDiscount { currentShelfLifeDiscount { ${tableFields} } }`).then(data => data.currentShelfLifeDiscount),
  shelfLifeHistory: () => graphql<{ shelfLifeDiscountHistory: ShelfLifeTable[] }>(`query ShelfLifeDiscountHistory { shelfLifeDiscountHistory { ${tableFields} } }`).then(data => data.shelfLifeDiscountHistory),
  publishShelfLife: (v: { effectiveFrom: string; note?: string; tiers: ShelfLifeTier[] }) =>
    post<ShelfLifeTable>('/shelf-life-discounts', v),
};
