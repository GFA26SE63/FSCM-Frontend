import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { Button, Modal, QueryState } from '@/shared/ui';
import { deliveryPlanApi } from './api';
import { ReceiptInvoices } from './ReceiptInvoices';

export function DeliveryInvoiceAction({ orderId }: { orderId: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const allowed = hasOperation(user, 'api:DeliveryPlans.Billing');
  const query = useQuery({ queryKey: ['delivery-plan', orderId, 'billing'],
    queryFn: () => deliveryPlanApi.billing(orderId), enabled: allowed && open });
  if (!allowed) return null;
  return <>
    <Button onClick={() => setOpen(true)}>Xem hóa đơn</Button>
    {open && <Modal open title="Hóa đơn phần giao" width={1120} onClose={() => setOpen(false)}>
      <QueryState query={query}>{billing => <ReceiptInvoices invoices={(billing?.invoices ?? []).filter(invoice => invoice.executionOrderId === orderId)} link={false} />}</QueryState>
    </Modal>}
  </>;
}
