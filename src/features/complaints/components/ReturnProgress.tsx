import { useQuery } from '@tanstack/react-query';
import { CollectionClosureNote } from '@/features/warehouse-work/CloseCollectionDialog';
import { ReturnReceiptHistory } from '@/features/warehouse-work/ReturnReceiptHistory';
import { warehouseReturnsApi } from '@/features/warehouse-work/returns';
import { errorMessage } from '@/shared/api/errors';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation, hasScreen } from '@/shared/auth/permissions';
import { Button, Callout, Fields } from '@/shared/ui';

/** Collection progress of a request; the receipts are listed only for people who may open them. */
export function ReturnProgress({ receiptId, waiting, approved, received }: {
  receiptId: string; waiting: boolean; approved: number; received: number;
}) {
  const { user } = useAuth();
  const mayList = hasOperation(user, 'api:WarehouseDocuments.ListReturns') && hasScreen(user, 'warehouse-inbound');
  const query = useQuery({ queryKey: ['warehouse-returns'], queryFn: warehouseReturnsApi.list, enabled: mayList });
  const receipt = query.data?.find(row => row.id === receiptId);
  const several = !!receipt?.supplements.length;
  return <>
    {(waiting || several) && <Fields cols={3} items={[
      { label: 'Được duyệt', value: `${approved} thùng` },
      { label: 'Kho đã nhận', value: `${received} thùng` },
      { label: 'Còn thiếu', value: `${Math.max(0, approved - received)} thùng` },
    ]} />}
    {waiting && mayList && query.isError && <Callout tone="danger">Không tải được các lần nhận hàng: {errorMessage(query.error)} <Button size="sm" onClick={() => { void query.refetch(); }}>Thử lại</Button></Callout>}
    {receipt && <CollectionClosureNote receipt={receipt} />}
    {receipt && (waiting || several) && <ReturnReceiptHistory receipt={receipt}
      receiptPath={(id, posted) => `/warehouse-inbound/${encodeURIComponent(id)}?source=Return&tab=${posted ? 'history' : 'todo'}`} />}
  </>;
}
