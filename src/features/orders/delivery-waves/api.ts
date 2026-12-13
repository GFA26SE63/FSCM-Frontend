import { http, post, put } from '@/shared/api/http';
import type { DeliveryPlan, DeliveryWaveEdit, SaveDeliveryOptions } from './types';

const path = (id: string) => `/orders/${id}/delivery-plan`;
export const deliveryPlanApi = {
  get: (id: string) => http.get<DeliveryPlan>(path(id)).then(response => response.data),
  act: (id: string, action: 'propose' | 'approve' | 'confirm', expectedVersion: number,
    options: { termsAcknowledgement?: string; warningOverrideReason?: string } = {}) =>
    post<DeliveryPlan>(`${path(id)}/${action}`, { expectedVersion, ...options }),
  wave: (id: string, waveId: string, action: 'prepare' | 'approve-quote', expectedVersion: number) =>
    post<DeliveryPlan>(`${path(id)}/waves/${waveId}/${action}`, { expectedVersion }),
  update: (id: string, expectedVersion: number, waves: DeliveryWaveEdit[], note: string, options: SaveDeliveryOptions = {}) =>
    put<DeliveryPlan>(path(id), { expectedVersion, waves, note, resolveSources: true, ...options }),
  renewHold: (id: string, expectedVersion: number) => post<DeliveryPlan>(`${path(id)}/holds/renew`, { expectedVersion }),
  releaseHold: (id: string, expectedVersion: number, reason: string) => post<DeliveryPlan>(`${path(id)}/holds/release`, { expectedVersion, reason }),
};
