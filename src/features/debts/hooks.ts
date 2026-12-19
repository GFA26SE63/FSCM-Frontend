import { useQuery } from '@tanstack/react-query';
import { useApiMutation } from '@/shared/hooks';
import { formatMoney } from '@/shared/lib';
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
    success: (result) => result.outstandingAmount > 0
      ? `Đã ghi nhận thanh toán ${result.invoiceCode ?? result.orderCode}. Còn phải thu ${formatMoney(result.outstandingAmount)}.`
      : `Đã ghi nhận thu đủ công nợ ${result.invoiceCode ?? result.orderCode}.`,
  });
