import { http } from '@/shared/api/http';
import { graphql } from '@/shared/api/graphql';
import type { Receivable } from './types';

export interface ReceivablesPageQuery {
  page: number;
  pageSize: number;
  status: string;
  search: string;
  sortField?: 'delivered' | 'due';
  oldestFirst: boolean;
}

interface ReceivablesPage {
  items: Receivable[];
  page: number;
  pageSize: number;
  totalCount: number;
  totals: { unpaidAmount: number; overdueAmount: number; overdueCount: number; paidCount: number };
}

const fields = 'id orderId orderCode orderStatus orderPaymentMethod retailerId retailerCode retailerName salesUserId status amount adjustedAmount confirmedAmount outstandingAmount pendingRefundAmount refundedAmount refundDueAmount creditTermDays deliveredDate dueDate paidDate collectionMethod confirmedByUserId version';

export const debtApi = {
  page: async (query: ReceivablesPageQuery): Promise<ReceivablesPage> => {
    const data = await graphql<{ receivablesPage: ReceivablesPage }>(`
      query ReceivablesPage($page: Int!, $pageSize: Int!, $status: String, $search: String, $oldestFirst: Boolean!, $sortField: String) {
        receivablesPage(page: $page, pageSize: $pageSize, status: $status, search: $search, oldestFirst: $oldestFirst, sortField: $sortField) {
          items { ${fields} }
          page pageSize totalCount
          totals { unpaidAmount overdueAmount overdueCount paidCount }
        }
      }
    `, { ...query });
    return data.receivablesPage;
  },
  list: async () => {
    const data = await graphql<{ receivables: Receivable[] }>(`
      query Receivables {
        receivables { ${fields} }
      }
    `);
    return data.receivables;
  },
  /** Single full collection – no partial payments (SPEC §4 Finance). */
  collect: (v: { orderId: string; collectionMethod: 'BankTransfer'; expectedVersion: number; operationKey: string; reference: string; receivedAmount: number }) =>
    http.post<Receivable>(`/payments/orders/${v.orderId}/collect`, {
      collectionMethod: v.collectionMethod,
      reference: v.reference,
      receivedAmount: v.receivedAmount,
      expectedVersion: v.expectedVersion,
      note: 'Portal xác nhận đã đối soát thu đủ công nợ',
    }, { headers: { 'Idempotency-Key': v.operationKey } }).then((r) => r.data),
};
