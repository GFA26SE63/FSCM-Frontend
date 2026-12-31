export interface Gift { code: string; name: string; points: number; stock: number; redeemed: number; status: 'Active' | 'Paused' }
export interface LoyaltyProgram {
  id: string; code: string; name: string; description: string | null;
  spendAmountPerPoint: number; minimumRedeemPoints: number; startAt: string; endAt: string;
  pointsExpireAt: string | null; retailerIds: string[]; isActive: boolean;
  createdByUserId: string; createdAt: string; updatedAt: string;
}
export interface BalanceRow {
  retailerCode: string; retailerName: string; balance: number; held: number; available: number; pendingOrders: number; lastEarned: { date: string; points: number } | null;
}
export interface LedgerEntry {
  currentReason?: string | null;
  date: string; description: string; kind: string; points: number | null;
  balanceAfter?: number; salesOrderId?: string | null; orderCode?: string | null;
  redemptionId?: string | null; redemptionStatus?: string | null;
}
export interface RedemptionRow { code: string; displayCode?: string; giftCode: string; giftName: string; points: number; requestedAt: string; status: 'Requested' | 'Approved' | 'Delivered' | 'Done' | 'Rejected' }
export type CardProgram = Pick<LoyaltyProgram, 'id' | 'code' | 'name' | 'spendAmountPerPoint' | 'isActive' | 'startAt' | 'endAt' | 'pointsExpireAt'>;
export interface RetailerLoyalty extends BalanceRow { programCode: string; programName: string; pointsExpireOn: string; programs?: CardProgram[]; ledger: LedgerEntry[]; redemptions: RedemptionRow[] }
export interface LoyaltyCardApi {
  retailerId: string; retailerCode: string; retailerName: string; programId?: string; programCode?: string;
  programName?: string; availablePoints: number; heldPoints: number; pendingPoints: number;
  expiredPoints: number; pointsExpireAt?: string | null; eligiblePrograms?: CardProgram[];
  ledger: { transactionId: string; transactionType: string; points: number; balanceAfter: number; note?: string | null; currentReason?: string | null; createdAt: string; salesOrderId?: string | null; orderCode?: string | null; redemptionId?: string | null; redemptionStatus?: string | null }[];
}
export interface ProgramInput {
  id?: string; name: string; description?: string | null; spendAmountPerPoint: number;
  minimumRedeemPoints: number; startAt: string; endAt: string; pointsExpireAt?: string | null;
  retailerIds: string[];
}
export interface ProgramRetailerOption {
  retailerType?: string;
  id: string; code: string; name: string; status: string;
  contactName?: string | null; phone?: string | null; email?: string | null; address?: string | null;
}
