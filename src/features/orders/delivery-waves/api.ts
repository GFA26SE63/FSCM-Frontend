import { http, post, put } from '@/shared/api/http';
import type { DeliveryPlan, DeliveryWaveEdit } from './types';

const path = (id: string) => `/orders/${id}/delivery-plan`;
export const deliveryPlanApi = {
  get: (id: string) => http.get<DeliveryPlan>(path(id)).then(response => response.data),
  act: (id: string, action: 'propose' | 'approve' | 'confirm' | 'allocate-now', expectedVersion: number) =>
    post<DeliveryPlan>(`${path(id)}/${action}`, { expectedVersion }),
  wave: (id: string, waveId: string, action: 'prepare' | 'approve-quote', expectedVersion: number) =>
    post<DeliveryPlan>(`${path(id)}/waves/${waveId}/${action}`, { expectedVersion }),
  update: (id: string, expectedVersion: number, waves: DeliveryWaveEdit[], note: string) =>
    put<DeliveryPlan>(path(id), { expectedVersion, waves, note }),
};
