import { http, post } from '@/shared/api/http';

export interface PlanDates {
  period: 'month' | 'year';
  startDate: string;
  historyStart: string;
}

export interface PlanRun extends PlanDates {
  id: string;
  endDate: string;
  historyEnd: string;
  status: 'Published' | 'Pending' | 'Superseded' | 'Rejected';
  revision: number;
  createdAt: string;
  createdBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reason: string | null;
  rejectionReason: string | null;
  skuCount: number;
  warehouseCount: number;
  plannedCartons: number;
  activeMonths: string[];
}

export interface PlanChange {
  month: string;
  productId: string;
  warehouseId: string;
  plannedCartons: number;
}

export interface PlanLine extends PlanChange {
  historyMonth: string;
  sku: string;
  productName: string;
  warehouseCode: string;
  warehouseName: string;
  orderCount: number;
  orderedCartons: number;
  suggestedCartons: number;
  previousCartons: number | null;
  dailyCartons: number[];
}

export interface PlanDetail {
  run: PlanRun;
  lines: PlanLine[];
}

const base = '/production-plans';
const route = (id: string) => base + '/' + encodeURIComponent(id);

export const productionPlans = {
  list: async () => (await http.get<PlanRun[]>(base)).data,
  get: async (id: string) => (await http.get<PlanDetail>(route(id))).data,
  generate: ({ period, startDate, historyStart }: PlanDates) =>
    http.post<PlanDetail>(base, { period, startDate, historyStart }, { timeout: 90_000 }).then(r => r.data),
  adjust: (id: string, changes: PlanChange[], reason: string) =>
    post<PlanDetail>(route(id) + '/adjust', { changes, reason }),
  approve: (id: string) => post<PlanDetail>(route(id) + '/approve', {}),
  reject: (id: string, reason: string) => post<PlanDetail>(route(id) + '/reject', { reason }),
};
