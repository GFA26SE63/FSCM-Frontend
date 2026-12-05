import { graphql } from '@/shared/api/graphql';
import { post, put } from '@/shared/api/http';
import type { CountInput, Stocktake, StocktakeAction, StocktakeCandidate, StocktakeCreateInput, StocktakePage, StocktakeStatus, StocktakeWarehouse } from './types';

const stocktakeFields = `
  id code warehouseId warehouseName status version createdByUserId createdByName createdAt snapshotAt
  submittedAt reviewedAt reviewedByName note reviewNote lineCount differenceCount
`;

export const stocktakesApi = {
  list: async (params: { warehouseId?: string; regionId?: string; search?: string; status?: StocktakeStatus; page: number; pageSize: number }) => {
    const data = await graphql<{ stocktakes: StocktakePage }>(`
      query Stocktakes($warehouseId: UUID, $regionId: UUID, $search: String, $status: String, $page: Int!, $pageSize: Int!) {
        stocktakes(warehouseId: $warehouseId, regionId: $regionId, search: $search, status: $status, page: $page, pageSize: $pageSize) {
          page pageSize totalCount
          items { ${stocktakeFields} }
        }
      }
    `, params);
    return data.stocktakes;
  },

  warehouses: async () => (await graphql<{ stocktakeWarehouses: StocktakeWarehouse[] }>(
    'query StocktakeWarehouses { stocktakeWarehouses { id code name regionId regionName } }',
  )).stocktakeWarehouses,

  candidates: async (warehouseId: string) => (await graphql<{ stocktakeCandidates: StocktakeCandidate[] }>(`
    query StocktakeCandidates($warehouseId: UUID!) {
      stocktakeCandidates(warehouseId: $warehouseId) {
        batchId batchCode sku productName expirationDate physicalQuantity reservedQuantity lockedQuantity qrTracked
      }
    }
  `, { warehouseId })).stocktakeCandidates,

  get: async (id: string) => (await graphql<{ stocktake: Stocktake }>(`
    query Stocktake($id: UUID!) {
      stocktake(id: $id) {
        ${stocktakeFields}
        lines {
          id batchId batchCode sku productName expirationDate systemQuantity reservedQuantity lockedQuantity
          actualQuantity difference reason qrTracked stale
          labels { id qrCode quantity status counted recoverable }
        }
      }
    }
  `, { id })).stocktake,

  create: (input: StocktakeCreateInput) => post<Stocktake>('/stocktakes', input),
  save: (id: string, expectedVersion: number, lines: CountInput[]) => put<Stocktake>(`/stocktakes/${id}/counts`, { expectedVersion, lines }),
  action: (id: string, action: StocktakeAction, expectedVersion: number, note: string | null = null) => post<Stocktake>(`/stocktakes/${id}/${action}`, { expectedVersion, note }),
};
