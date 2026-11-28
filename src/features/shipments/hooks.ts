import { useQueries } from '@tanstack/react-query';
import { shipmentsApi } from './api';
import type { OrderShipmentReadiness } from './types';

/**
 * Readiness of several orders at once.
 *
 * Bounded batches share the server's authoritative readiness rules without one request per order.
 */
export const useOrdersReadiness = (orderIds: string[]) => {
  const ids = [...new Set(orderIds)].sort();
  const batches = Array.from({ length: Math.ceil(ids.length / 50) }, (_, index) => ids.slice(index * 50, (index + 1) * 50));
  return useQueries({
    queries: batches.map((batch) => ({
      queryKey: ['shipments', 'readiness', 'batch', batch],
      queryFn: () => shipmentsApi.readinessBatch(batch),
      staleTime: 10000,
      refetchInterval: 15000,
    })),
    combine: (results) => ({
      loading: results.some((result) => result.isPending),
      /** First failure, if any: a missing readiness is worth saying out loud, not hiding. */
      error: results.find((result) => result.isError)?.error ?? null,
      failedIds: results.flatMap((result, index) => result.isError ? batches[index] : []),
      refetch: () => Promise.all(results.map(result => result.refetch())),
      data: results
        .flatMap((result): OrderShipmentReadiness[] => result.data ?? []),
    }),
  });
};
