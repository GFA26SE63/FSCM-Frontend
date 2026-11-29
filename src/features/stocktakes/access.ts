import { hasOperation } from '@/shared/auth/permissions';
import type { CurrentUser } from '@/shared/auth/authApi';
import type { StocktakeStatus } from './types';

export function stocktakeAccess(user: CurrentUser | null, status?: StocktakeStatus) {
  const has = (operation: string) => hasOperation(user, `api:Stocktakes.${operation}`);
  const live = status === 'Draft' || status === 'Submitted' || status === 'Rejected';
  return {
    list: has('List'), warehouses: has('Warehouses'), candidates: has('Candidates'), get: has('Get'), create: has('Create'),
    save: status === 'Draft' && has('SaveCounts'), submit: status === 'Draft' && has('Submit'),
    refresh: live && has('Refresh'), cancel: live && has('Cancel'),
    approve: status === 'Submitted' && has('Approve'), reject: status === 'Submitted' && has('Reject'),
  };
}
