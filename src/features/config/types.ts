import type { Complaint } from '@/features/complaints/types';

export interface Weights { wE: number; wD: number; wQ: number }
export interface DeliveryPreparationSettings {
  enabled: boolean;
  leadHours: number;
  retryMinutes: number;
}

export interface SystemSettings {
  deliveryPreparation?: DeliveryPreparationSettings;
  allocationRecovery?: BackgroundJobs['allocationRecovery'];
  allocation: Weights;
  allocationCutoffTimes: string[];
  dmaxRetailerKm: number;
  orderStepCartons: number;
  maxComplaintImages?: number;
  defaultMlorRatio: number;
  orderCompletionGraceDays: number;
  quoteResponseWindowMinutes?: number;
  /** Minutes a PayOS payment link stays open; 0 = no deadline. */
  payOsLinkLifetimeMinutes: number;
  /** Shows the demo "Quét nhanh" button on the mobile receiving screens. */
  demoFastScanEnabled: boolean;
}

/**
 * Shared transit table (F54). One table applies to every warehouse; each edit publishes a new
 * version instead of overwriting, so a run that already used an older version can be explained.
 * Distances are metres and durations minutes, matching the backend contract.
 */
export interface TransitBand {
  id?: string;
  minDistanceMeters: number;
  /** Exclusive: a band ends where the next one starts. */
  maxDistanceMeters: number;
  handlingMinutes: number;
  transitMinutes: number;
  estimatedCostAmount: number;
}

export interface TransitTable {
  id: string;
  version: number;
  maxServingDistanceMeters: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  note: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  bands: TransitBand[];
}

export interface PublishTransitTablePayload {
  maxServingDistanceMeters: number;
  effectiveFrom: string;
  note: string | null;
  bands: TransitBand[];
}

export interface ConfigDraft { settings: SystemSettings; keys?: readonly string[] }

/** One point in the run day, already resolved to an instant for a business date by the server. */
export interface ScheduleMilestone {
  key: string;
  label: string;
  /** "HH:mm:ss" in the published time zone. */
  localTime: string;
  at: string;
  /** Dispatch slots are operational milestones, not allocation gates. */
  isAdvisory: boolean;
}

export interface RunSchedule {
  businessDate: string;
  timeZone: string;
  scheduleVersion: number;
  milestones: ScheduleMilestone[];
  preparationMinutes: number;
  bufferMinutes: number;
  dispatchSlotsLocalTime: string[];
}

/** Operational timing used after real-time allocation. */
export interface RunSchedulePayload {
  timeZone: string;
  preparationMinutes: number;
  bufferMinutes: number;
  dispatchSlotsLocalTime: string[];
}

export interface FiscalYearConfig {
  code: string;
  startDate: string;
  endDate: string;
  closingAt: string;
}

export interface BackgroundJobs {
  dateTracker: { enabled: boolean; timeZone: string; runAtLocalTime: string };
  inventoryOutbox: { enabled: boolean; pollIntervalSeconds: number; batchSize: number };
  orderDeadline: { enabled: boolean; pollIntervalMinutes: number; prepaidPaymentWindowDays: number };
  allocationRecovery: { enabled: boolean };
  productionPlanning?: {
    enabled: boolean;
    period?: 'month' | 'year';
    fiscalYearStartMonth?: number;
    fiscalYears?: FiscalYearConfig[];
  };
}

export interface EmailTemplate { subject: string; body: string }
export interface RetailerOtpPolicy {
  codeLength: number; lifetimeMinutes: number; maxFailedAttempts: number; resendCooldownSeconds: number;
  accountRequestsPerHour: number; ipRequestsPerHour: number; setupTokenLifetimeMinutes: number;
}
export interface PasswordResetPolicy { resendCooldownSeconds: number; linkLifetimeMinutes: number }
export interface PasswordSecurityPolicy {
  maxFailedAttempts: number; lockoutMinutes: number;
  notifyFailedPassword: boolean; notifyAccountLocked: boolean;
}
export interface EmailTemplates {
  accountCreated: EmailTemplate; otp: EmailTemplate; policy: RetailerOtpPolicy;
  passwordReset: EmailTemplate; passwordResetPolicy: PasswordResetPolicy;
  failedPassword: EmailTemplate; accountLocked: EmailTemplate; passwordSecurityPolicy: PasswordSecurityPolicy;
}

export interface ReturnReason {
  code: string;
  name: string;
  requestType: NonNullable<Complaint['requestType']>;
  issueType: Complaint['issueType'];
  isActive: boolean;
  options: { code: NonNullable<Complaint['requestedHandling']>; name: string }[];
}

export interface ReturnReasonConfig {
  version: number;
  reasons: ReturnReason[];
}
