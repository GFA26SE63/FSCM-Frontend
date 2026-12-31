import type { SalesGroup, SalesStaff, TransferInput } from './types';

export function staffTransferDestinations(groups: SalesGroup[], selected: SalesStaff[]): SalesGroup[] {
  if (!selected.length) return [];
  return groups.filter(group => group.isActive !== false && group.id && selected.some(member =>
    member.groupId !== group.id && member.groupCode?.toUpperCase() !== group.code.toUpperCase()));
}

export async function transferStaffBatch(
  selected: SalesStaff[], destination: SalesGroup, transfer: (input: TransferInput) => Promise<unknown>,
) {
  const succeeded: string[] = [];
  const failed: { member: SalesStaff; error: unknown }[] = [];
  for (const member of selected) {
    try {
      await transfer({ name: member.name, userId: member.userId, toGroup: destination.code, destinationSalesGroupId: destination.id });
      succeeded.push(member.userId);
    } catch (error) {
      failed.push({ member, error });
    }
  }
  return { succeeded, failed };
}
