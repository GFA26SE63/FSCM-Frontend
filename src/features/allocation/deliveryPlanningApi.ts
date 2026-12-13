import { post } from '@/shared/api/http';

export const deliveryPlanningApi = {
  allocateQueued: () => post<{ processed: number }>('/delivery-planning/allocate-now', {}),
};
