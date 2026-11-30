import { graphql } from '@/shared/api/graphql';
import { listWarehouseOptions } from '@/shared/api/directoryReads';
import type { PickingList, WarehouseOption } from './types';

export const pickingApi = {
  lists: async (warehouseId?: string, status?: string) => {
    const data = await graphql<{ entities: { deliveryPickingReads: PickingList[] } }>(`
      query PickingOptions($warehouseId: UUID, $status: String) {
        entities { deliveryPickingReads(warehouseId: $warehouseId, status: $status) {
          id pickingCode orderId orderCode warehouseId warehouseCode warehouseName retailerCode retailerName
          assignedToUserId status version startedAt confirmedAt
          items { id allocationId sku productName batchId batchCode expirationDate requestedQuantity pickedQuantity remainingQuantity status }
          scans { operationKey qrCode quantity performedByUserId occurredAt }
        } }
      }
    `, { warehouseId: warehouseId || undefined, status: status || undefined });
    return data.entities.deliveryPickingReads;
  },
  warehouses: () => listWarehouseOptions<WarehouseOption>(),
};
