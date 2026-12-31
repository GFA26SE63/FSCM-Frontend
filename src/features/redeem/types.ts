export type RedemptionStatus = 'Requested' | 'Approved' | 'Delivered' | 'Done' | 'Rejected';
export interface Redemption {
  code: string; displayCode?: string; retailerCode: string; retailerName: string; giftCode: string; giftName: string; points: number; requestedAt: string;
  status: RedemptionStatus; handledNote: string; balance: number; held: number | null; available: number; quantity: number | null; updatedAt: string;
  regionId?: string | null; salesGroupIds?: string[];
}
export type RedeemStep = 'approve' | 'reject' | 'deliver';

/**
 * The server's own shape (RedemptionResult). Kept separate from `Redemption`, which is what the
 * screen renders: the portal speaks in codes and the server in identifiers, so the mapping is
 * explicit rather than an `any` cast.
 */
export interface RedemptionApi {
  id: string;
  code?: string | null;
  retailerId: string;
  rewardId: string;
  rewardCode: string;
  rewardName: string;
  quantity: number;
  heldPoints?: number | null;
  quantityIsEstimated?: boolean;
  regionId?: string | null;
  salesGroupIds?: string[] | null;
  redeemedPoints: number;
  status: string;
  balanceAfter: number;
  clientRequestId: string;
  createdAt: string;
  updatedAt: string;
  retailerCode: string | null;
  retailerName: string | null;
}
