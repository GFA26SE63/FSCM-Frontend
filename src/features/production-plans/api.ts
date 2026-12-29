import { http, post } from '@/shared/api/http';

export interface PlanDates {
  period: 'month' | 'year' | 'range';
  startDate: string;
  endDate?: string;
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
  publishedAt?: string | null;
  reason: string | null;
  rejectionReason: string | null;
  skuCount: number;
  warehouseCount: number;
  plannedCartons: number;
  activeMonths: string[];
  overriddenDates?: string[] | null;
  effectiveCartons?: number | null;
  algorithmVersion?: number;
  blocked?: boolean;
  forecastAsOf?: string | null;
  warnings?: string[] | null;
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
  publishedCartons?: number | null;
  modifiedAt?: string | null;
  modifiedBy?: string | null;
  recalculated?: boolean;
  dailyCartons: number[];
}

export interface PlanDetail {
  run: PlanRun;
  lines: PlanLine[];
}

export interface PlanOrder {
  orderId: string;
  orderCode: string;
  acceptedAt: string;
  retailerCode: string | null;
  retailerName: string | null;
  region: string | null;
  cartons: number;
}

export interface PlanOrders {
  reconstructed: boolean;
  orders: PlanOrder[];
}

interface AnalysisWarehouse {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  month: string;
}

export interface DemandMonth extends AnalysisWarehouse {
  orderedCartons: number;
  orderCount: number;
  orders: PlanOrder[] | null;
}

interface ForecastCandidate {
  method: string;
  forecast: number;
  wapePercent: number | null;
}

export interface Forecast extends ForecastCandidate {
  monthlyForecast?: number | null;
  formula: string;
  explanation: string;
  historyMonths: number;
  activeMonths: number;
  horizonMonths: number;
  average6: number;
  average12: number;
  average24: number;
  trendPercent: number | null;
  lastClosedCartons?: number | null;
  seasonalMonth: string | null;
  seasonalCartons: number | null;
  season: string | null;
  validationMonths: number;
  confidence: 'low' | 'medium' | 'high';
  candidates: ForecastCandidate[];
}

export interface Supply {
  suggestedCartons: number;
  forecast: number;
  safetyCartons: number;
  safetyDays: number;
  transitDays: number;
  openingStock: number;
  inboundCartons: number;
  expiredCartons: number;
  deferredCartons: number;
  minimumRemainingDays: number;
  shelfLifeDays: number | null;
  priorConsumption: number;
  usableStock: number;
  netRequirement: number;
  closingStock: number;
  fixedProduction: number | null;
  warnings: string[];
}

export interface AnalysisLine extends AnalysisWarehouse {
  coveredByMonthlyPlan: boolean;
  stockAsOf: string;
  comparison?: {
    period: PlanDates['period'];
    revision: number;
    previousSuggestedCartons: number;
    previousPlannedCartons: number;
    reasons: string[];
  } | null;
  suggestedCartons: number;
  plannedCartons: number;
  forecast: Forecast;
  supply: Supply;
  schedule: {
    workingDays: number;
    unassignedCartons?: number;
    blocked?: boolean;
    transitDays: number;
    lines: { code: string; cartons: number; dailyCartons: number[]; capacityPerDay: number | null }[];
    warnings: string[];
  };
}

export interface SkuAnalysis {
  productId: string;
  sku: string;
  productName: string;
  historyStart: string;
  historyEnd: string;
  history: DemandMonth[];
  lines: AnalysisLine[];
}

export interface FiscalYearOption {
  code: string;
  startDate: string;
  endDate: string;
  closingAt: string;
  closed: boolean;
  previousCode: string | null;
  previousEndDate: string | null;
  previousClosingAt: string | null;
  planStartDate: string | null;
  canPlan: boolean;
  blocker: string | null;
}

export interface PlanSettings {
  enabled: boolean;
  fiscalYears: FiscalYearOption[];
}

const base = '/production-plans';
const route = (id: string) => base + '/' + encodeURIComponent(id);

export const productionPlans = {
  list: async () => (await http.get<PlanRun[]>(base)).data,
  settings: async () => (await http.get<PlanSettings>(base + '/settings')).data,
  get: async (id: string) => (await http.get<PlanDetail>(route(id))).data,
  analysis: async (id: string, productId: string, signal: AbortSignal) =>
    (await http.get<SkuAnalysis>(route(id) + '/analysis', { params: { productId }, signal })).data,
  orders: async (id: string, params: { productId: string; warehouseId: string; month?: string }, signal: AbortSignal) =>
    (await http.get<PlanOrders>(route(id) + '/orders', { params, signal })).data,
  generate: (fiscalYearCode: string) =>
    http.post<PlanDetail>(base, { fiscalYearCode }, { timeout: 90_000 }).then(r => r.data),
  adjust: (id: string, changes: PlanChange[], reason: string) =>
    post<PlanDetail>(route(id) + '/adjust', { changes, reason }),
  approve: (id: string) => post<PlanDetail>(route(id) + '/approve', {}),
  reject: (id: string, reason: string) => post<PlanDetail>(route(id) + '/reject', { reason }),
};
