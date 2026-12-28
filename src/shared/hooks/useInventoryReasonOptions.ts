import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { formatLockReason, type InventoryLockReason } from '@/shared/lib/status';

export interface StockLockReasonOption {
  code: InventoryLockReason;
  label: string;
  enabled: boolean;
  /** Lý do đã xóa khỏi danh sách cấu hình; chỉ giữ để lịch sử khóa hiện đúng tên. */
  archived?: boolean;
}

export interface ReasonSetting {
  label: string;
  enabled: boolean;
}

export const useInventoryLockReasonOptions = (enabled = true) => useQuery({
  queryKey: ['inventory-reasons', 'lock'],
  queryFn: async () => (await graphql<{ inventoryLockReasonOptions: StockLockReasonOption[] }>(
    'query { inventoryLockReasonOptions { code label enabled archived } }',
  )).inventoryLockReasonOptions,
  enabled,
});

export const useDisposalReasonOptions = (enabled = true, forReturns = false) => useQuery({
  queryKey: ['inventory-reasons', 'disposal', forReturns],
  queryFn: async () => (await graphql<{ disposalReasonOptions: string[] }>(
    `query { disposalReasonOptions: ${forReturns ? 'returnDisposalReasonOptions' : 'disposalReasonOptions'} }`,
  )).disposalReasonOptions,
  enabled,
});

/** Label of a lock reason code as configured; unknown codes fall back to the built-in wording. */
export function useLockReasonLabel() {
  const { data } = useInventoryLockReasonOptions();
  return (code?: string | null) => data?.find(option => option.code === code)?.label ?? formatLockReason(code);
}

export const useDisposalReasonSettings = () => useQuery({
  queryKey: ['inventory-reasons', 'disposal-settings'],
  queryFn: async () => (await graphql<{ disposalReasonSettings: ReasonSetting[] }>(
    'query { disposalReasonSettings { label enabled } }',
  )).disposalReasonSettings,
});

export const useReplenishmentReasonSettings = () => useQuery({
  queryKey: ['inventory-reasons', 'replenishment-settings'],
  queryFn: async () => (await graphql<{ replenishmentReasonSettings: ReasonSetting[] }>(
    'query { replenishmentReasonSettings { label enabled } }',
  )).replenishmentReasonSettings,
});

export interface ReceivingReasonLists {
  quarantineReasons: ReasonSetting[];
  quarantineLocations: ReasonSetting[];
  discrepancyReasons: ReasonSetting[];
}
export interface ReceivingReasonSettings extends ReceivingReasonLists {
  returnDiscrepancyReasons: ReasonSetting[];
}
const receivingFields = 'quarantineReasons { label enabled } quarantineLocations { label enabled } discrepancyReasons { label enabled }';

/** Mục đang dùng, cho form nhận hàng từ nhà máy; `forReturns` lấy lý do chênh lệch nhập trả. */
export const useReceivingReasonOptions = (forReturns = false) => useQuery({
  queryKey: ['inventory-reasons', 'receiving-options', forReturns],
  queryFn: async () => (await graphql<{ receivingReasonOptions: ReceivingReasonLists }>(
    `query { receivingReasonOptions: ${forReturns ? 'returnReceivingReasonOptions' : 'receivingReasonOptions'} { ${receivingFields} } }`,
  )).receivingReasonOptions,
});

/** Toàn bộ mục kèm công tắc, cho trang cấu hình. */
export const useReceivingReasonSettings = () => useQuery({
  queryKey: ['inventory-reasons', 'receiving-settings'],
  queryFn: async () => (await graphql<{ receivingReasonSettingsRead: ReceivingReasonSettings }>(
    `query { receivingReasonSettingsRead { ${receivingFields} returnDiscrepancyReasons { label enabled } } }`,
  )).receivingReasonSettingsRead,
});
