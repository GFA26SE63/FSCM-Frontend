import { graphql } from '@/shared/api/graphql';

export interface QrStock {
  cartonCode: string; palletCode: string; productionBatchCode: string;
  stockBatchId: string; stockBatchCode: string;
  warehouseId: string; warehouseCode: string; warehouseName: string;
  sku: string; productName: string; status: string;
  productionDate: string; expirationDate: string; unitsPerCarton: number;
  receiptCode: string | null; receivedAt: string | null;
  syncedAt: string | null; hasAcknowledgement: boolean; syncAttempts: number; syncError: string | null;
}
interface QrPage { items: QrStock[]; totalCount: number; page: number; pageSize: number }

export async function loadQrInventory(filters: {
  warehouseId?: string;
  regionId?: string;
  status?: string;
  syncStatus?: string;
  search?: string;
  page: number;
  pageSize: number;
}): Promise<QrPage> {
  const data = await graphql<{ factoryQrInventory: QrPage }>(`
    query FactoryQrInventory($warehouseId: UUID, $regionId: UUID, $status: String, $syncStatus: String, $search: String, $page: Int!, $pageSize: Int!) {
      factoryQrInventory(warehouseId: $warehouseId, regionId: $regionId, status: $status, syncStatus: $syncStatus, search: $search, page: $page, pageSize: $pageSize) {
        page pageSize totalCount
        items {
          cartonCode palletCode productionBatchCode stockBatchId stockBatchCode warehouseId warehouseCode warehouseName
          sku productName status productionDate expirationDate unitsPerCarton receiptCode receivedAt
          syncedAt hasAcknowledgement syncAttempts syncError
        }
      }
    }
  `, { ...filters, warehouseId: filters.warehouseId || undefined, regionId: filters.regionId || undefined });
  return data.factoryQrInventory;
}

export async function loadWarehousePalletCount(warehouseId: string): Promise<number> {
  const data = await graphql<{ warehousePalletCount: { currentPalletCount: number } }>(`
    query WarehousePalletCount($warehouseId: UUID!) {
      warehousePalletCount(warehouseId: $warehouseId) { currentPalletCount }
    }
  `, { warehouseId });
  return data.warehousePalletCount.currentPalletCount;
}

export const loadBatchInventory = (params: { warehouseId?: string; productId?: string; includeExpired?: boolean } = {}) =>
  graphql<{ batchInventoryReads: Record<string, unknown>[] }>(`query BatchInventoryReads($warehouseId: UUID, $productId: UUID, $includeExpired: Boolean!) { batchInventoryReads(warehouseId: $warehouseId, productId: $productId, includeExpired: $includeExpired) { batchId batchCode warehouseId warehouseCode warehouseName productId sku productName shelfLifeHours expirationDate expiryStatus stockStatus onHandQuantity reservedQuantity lockedQuantity availableQuantity hasLockRequiringResolution version updatedAt } }`, { includeExpired: false, ...params }).then(data => data.batchInventoryReads);

export const loadBatchInventoryDetail = (id: string) =>
  graphql<{ batchInventoryRead: Record<string, unknown> }>(`query BatchInventoryRead($id: UUID!) { batchInventoryRead(id: $id) { batchId batchCode warehouseId warehouseCode warehouseName productId sku productName shelfLifeHours expirationDate expiryStatus stockStatus onHandQuantity reservedQuantity lockedQuantity availableQuantity hasLockRequiringResolution version updatedAt } }`, { id }).then(data => data.batchInventoryRead);
