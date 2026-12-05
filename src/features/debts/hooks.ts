import { useQuery } from '@tanstack/react-query';
import { useApiMutation } from '@/shared/hooks';
import { debtApi, type ReceivablesPageQuery } from './api';

export const useReceivables = (query: ReceivablesPageQuery) =>
  useQuery({
    queryKey: ['debts', 'list', query],
    queryFn: () => debtApi.page(query),
    placeholderData: previous => previous,
  });

export const useCollectReceivable = () =>
  useApiMutation(debtApi.collect, {
    permission: 'payments.collect',
    success: (result) =>
      `Đã ghi nhận thu đủ công nợ đơn ${result.orderCode}.`,
  });