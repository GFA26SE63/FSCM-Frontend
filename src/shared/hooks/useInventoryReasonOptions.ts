import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { formatLockReason, type InventoryLockReason } from '@/shared/lib/status';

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

/** Label of a lock reason code as configured; unknown codes fall back to the built-in wording. */
export function useLockReasonLabel() {
  const { data } = useInventoryLockReasonOptions();
  return (code?: string | null) => data?.find(option => option.code === code)?.label ?? formatLockReason(code);
}
