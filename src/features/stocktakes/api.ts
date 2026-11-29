import { get, post, put } from '@/shared/api/http';
import type { CountInput, Stocktake, StocktakeAction, StocktakeCandidate, StocktakeCreateInput, StocktakePage, StocktakeStatus, StocktakeWarehouse } from './types';

export const stocktakesApi = {
  list: (params: { warehouseId?: string; status?: StocktakeStatus; page: number; pageSize: number }) => get<StocktakePage>('/stocktakes', params),
  warehouses: () => get<StocktakeWarehouse[]>('/stocktakes/warehouses'),
  candidates: (warehouseId: string) => get<StocktakeCandidate[]>('/stocktakes/candidates', { warehouseId }),
  get: (id: string) => get<Stocktake>(`/stocktakes/${id}`),
  create: (input: StocktakeCreateInput) => post<Stocktake>('/stocktakes', input),
  save: (id: string, expectedVersion: number, lines: CountInput[]) => put<Stocktake>(`/stocktakes/${id}/counts`, { expectedVersion, lines }),
  action: (id: string, action: StocktakeAction, expectedVersion: number, note: string | null = null) => post<Stocktake>(`/stocktakes/${id}/${action}`, { expectedVersion, note }),
};
