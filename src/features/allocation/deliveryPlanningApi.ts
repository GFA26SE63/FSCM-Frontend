import { http, post } from '@/shared/api/http';
import type { PreparationBatch } from '@/features/orders/delivery-waves/api';

export const deliveryPlanningApi = {
  //prepareReady: () => http.post<PreparationBatch>('/delivery-planning/prepare-ready', {}, { timeout: 120_000 }).then(r => r.data),
  //allocateQueued: () => post<{ processed: number }>('/delivery-planning/allocate-now', {}),
  allocateQueued: () => http.post<{ processed: number }>('/delivery-planning/allocate-now', {}, { timeout: 120_000 }).then(r => r.data),
};
