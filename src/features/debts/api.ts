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

const fields = 'id orderId orderCode hasDeliveryInvoice invoiceCode orderStatus orderPaymentMethod retailerId retailerCode retailerName salesUserId status amount adjustedAmount confirmedAmount outstandingAmount pendingRefundAmount refundedAmount refundDueAmount creditTermDays deliveredDate dueDate paidDate collectionMethod confirmedByUserId version';

export const debtApi = {
  byOrder: async (orderId: string): Promise<Receivable> => {
    const data = await graphql<{ orderPayment: Receivable }>(`
      query OrderPayment($orderId: UUID!) { orderPayment(orderId: $orderId) { ${fields} } }
    `, { orderId });
    return data.orderPayment;
  },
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
  /** Partial bank transfers apply only to issued delivery invoices. */
  collect: (v: { orderId: string; collectionMethod: 'BankTransfer'; expectedVersion: number; operationKey: string; reference: string; receivedAmount: number }) =>
    http.post<Receivable>(`/payments/orders/${v.orderId}/collect`, {
      collectionMethod: v.collectionMethod,
      reference: v.reference,
      receivedAmount: v.receivedAmount,
      expectedVersion: v.expectedVersion,
      note: 'Đã đối soát giao dịch chuyển khoản trên cổng quản trị',
    }, { headers: { 'Idempotency-Key': v.operationKey } }).then((r) => r.data),
};
