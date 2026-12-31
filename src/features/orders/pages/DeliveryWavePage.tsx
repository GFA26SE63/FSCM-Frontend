import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { Card, Callout, PageHeader, QueryState, StatusChip } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { deliveryPlanApi } from '../delivery-waves/api';
import { DeliveryWaveDetails } from '../delivery-waves/DeliveryWaveDetails';
import { deliveryWaveStatus } from '../delivery-waves/DeliveryWaveTable';
import type { DeliveryPlan } from '../delivery-waves/types';

export function DeliveryWavePage() {
  const { orderId = '', waveId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const client = useQueryClient();
  const [withdrawn, setWithdrawn] = useState<string | null>(null);
  const key = ['delivery-plan', orderId];
  const query = useQuery({ queryKey: key, queryFn: () => deliveryPlanApi.get(orderId), enabled: !!orderId });
  const mutation = useMutation({ mutationFn: (operation: () => Promise<DeliveryPlan>) => operation(),
    onSuccess: plan => { client.setQueryData(key, plan); void client.invalidateQueries({ queryKey: ['orders'] });
      void client.invalidateQueries({ queryKey: ['delivery-plan'] }); void client.invalidateQueries({ queryKey: ['delivery-planning-batches'] }); },
    onError: () => { void query.refetch(); } });
  return <QueryState query={query}>{plan => {
    const wave = plan.waves.find(item => item.id === waveId);
    return <>
      <PageHeader back={`/orders/${orderId}`} title={wave ? `Chi tiết đợt giao ${wave.sequence}` : 'Chi tiết đợt giao'}
        chips={wave && <StatusChip value={deliveryWaveStatus(plan, wave)} />} />
      {mutation.error && <Callout tone="danger">{errorMessage(mutation.error)}</Callout>}
      {withdrawn && <Callout tone="warn">Đã hủy DO {withdrawn}. Cần đề xuất lại lịch giao.</Callout>}
      {wave ? <Card><DeliveryWaveDetails inline plan={plan} wave={wave} orderId={orderId}
        staff={user?.role === 'Admin' || user?.role === 'Operator'} busy={mutation.isPending}
        perform={operation => mutation.mutate(operation)} onWithdrawn={setWithdrawn} onClose={() => navigate(`/orders/${orderId}`)} /></Card>
        : <Callout tone="warn">Không tìm thấy đợt giao trong đơn hàng này.</Callout>}
    </>;
  }}</QueryState>;
}
