import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';

export function useCreditTermOptions() {
  const query = useQuery({ queryKey: ['retailer-credit-term-days'], queryFn: async () =>
    (await graphql<{ retailerCreditTermDays: number[] }>('query { retailerCreditTermDays }')).retailerCreditTermDays });
  return { ...query, options: (query.data ?? []).map(days => ({ value: String(days), label: days === 0 ? 'Không công nợ' : `${days} ngày` })) };
}
