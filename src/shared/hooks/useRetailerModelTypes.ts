import { useQuery } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';

export interface RetailerModelType {
  code: string;
  label: string;
  enabled: boolean;
}

export function useRetailerModelTypes(enabled = true) {
  return useQuery({
    queryKey: ['retailer-model-types'],
    queryFn: async () => (await graphql<{ retailerModelTypes: RetailerModelType[] }>(
      'query { retailerModelTypes { code label enabled } }',
    )).retailerModelTypes,
    enabled,
  });
}
