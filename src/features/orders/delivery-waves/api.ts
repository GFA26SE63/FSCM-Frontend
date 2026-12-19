import { http, post, put } from '@/shared/api/http';
import type { DeliveryBilling, OrderBillingStatus } from './billingTypes';
import type { DeliveryPlan, DeliveryWaveEdit, SaveDeliveryOptions } from './types';

// Lập lịch/giữ nguồn chạy phân bổ phía server, có thể quá timeout mặc định 20s.
const slowPost = (url: string, body: unknown) =>
  http.post<DeliveryPlan>(url, body, { timeout: 120_000 }).then(r => r.data);
const path = (id: string) => `/orders/${id}/delivery-plan`;
export interface PreparationBatch { prepared: number; failed: number; results: {
  salesOrderId: string; waveId: string; executionOrderId: string | null; prepared: boolean; error: string | null;
}[] }
export const deliveryPlanApi = {
  statuses: (ids: string[]) => {
    const params = new URLSearchParams();
    ids.forEach(id => params.append('ids', id));
    return http.get<OrderBillingStatus[]>('/orders/delivery-plan/billing/statuses', { params }).then(r => r.data);
  },
  billing: (id: string) => http.get<DeliveryBilling>(`${path(id)}/billing`).then(r => r.status === 204 ? null : r.data),
  prepareReady: (id: string) => http.post<PreparationBatch>(`${path(id)}/prepare-ready`, {}, { timeout: 120_000 }).then(r => r.data),
  get: (id: string) => http.get<DeliveryPlan>(path(id)).then(response => response.data),
  act: (id: string, action: 'propose' | 'approve' | 'confirm', expectedVersion: number,
    options: { termsAcknowledgement?: string; warningOverrideReason?: string } = {}) =>
    slowPost(`${path(id)}/${action}`, { expectedVersion, ...options }),
  wave: (id: string, waveId: string, action: 'prepare' | 'approve-quote', expectedVersion: number) =>
    post<DeliveryPlan>(`${path(id)}/waves/${waveId}/${action}`, { expectedVersion }),
  update: (id: string, expectedVersion: number, waves: DeliveryWaveEdit[], note: string, options: SaveDeliveryOptions = {}) =>
    put<DeliveryPlan>(path(id), { expectedVersion, waves, note, resolveSources: true, ...options }),
  renewHold: (id: string, expectedVersion: number) => slowPost(`${path(id)}/holds/renew`, { expectedVersion }),
  releaseHold: (id: string, expectedVersion: number, reason: string) => post<DeliveryPlan>(`${path(id)}/holds/release`, { expectedVersion, reason }),
};
