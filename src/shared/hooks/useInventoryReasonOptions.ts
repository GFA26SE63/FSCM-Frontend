import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import type { InventoryLockReason } from '@/shared/lib/status';

export interface StockLockReasonOption {
  code: InventoryLockReason;
  label: string;
  enabled: boolean;
}

export const useInventoryLockReasonOptions = (enabled = true) => useQuery({
  queryKey: ['inventory-reasons', 'lock'],
  queryFn: async () => (await graphql<{ inventoryLockReasonOptions: StockLockReasonOption[] }>(
    'query { inventoryLockReasonOptions { code label enabled } }',
  )).inventoryLockReasonOptions,
  enabled,
});

export const useDisposalReasonOptions = (enabled = true) => useQuery({
  queryKey: ['inventory-reasons', 'disposal'],
  queryFn: async () => (await graphql<{ disposalReasonOptions: string[] }>(
    'query { disposalReasonOptions }',
  )).disposalReasonOptions,
  enabled,
});
