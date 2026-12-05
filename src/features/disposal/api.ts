import { post } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import type { Disposal, DisposalCandidate, DisposalInput, LockedDisposalTarget } from './types';

export const disposalApi = {
  list: () => graphql<{ entities: { disposalReads: Disposal[] } }>(`query DisposalReads { entities { disposalReads { code warehouseCode warehouseName createdAt createdBy reason method batchCount totalQty totalValue lines { sku productName batchCode expiry qty } } } }`).then(x => x.entities.disposalReads),
  get: (code: string) => graphql<{ disposalRead: Disposal }>(`query DisposalRead($code: String!) { disposalRead(code: $code) { code warehouseCode warehouseName createdAt createdBy reason method batchCount totalQty totalValue lines { sku productName batchCode expiry qty targetKind targetCode cartonCodes } } }`, { code }).then(data => data.disposalRead),
  candidates: () => graphql<{ disposalCandidates: DisposalCandidate[] }>(`query DisposalCandidates { disposalCandidates { batchCode warehouseCode warehouseName sku productName expiry daysOverdue qty value } }`).then(data => data.disposalCandidates),
  lockedTargets: () => graphql<{ lockedDisposalTargets: LockedDisposalTarget[] }>(
    'query LockedDisposalTargets { lockedDisposalTargets { id kind code warehouseCode warehouseName batchCodes qty } }',
  ).then(data => data.lockedDisposalTargets),
  create: (input: DisposalInput) => post<{ items: Disposal[] }>('/disposals', input),
};
