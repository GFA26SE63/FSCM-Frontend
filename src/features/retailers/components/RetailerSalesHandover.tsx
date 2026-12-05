import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http, put } from '@/shared/api/http';
import { Button } from '@/shared/ui';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';

interface Assignment {
  salesUserId: string | null;
  salesName: string | null;
  candidates: { id: string; name: string }[];
}

function useSalesOwner(retailerId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['retailer-sales-owner', user?.id, retailerId],
    enabled: hasOperation(user, 'api:TerritoryAssignments.GetRetailerSalesOwner'),
    queryFn: () => http.get<Assignment>('/territory-assignments/retailers/' + retailerId + '/sales-owner').then(result => result.data),
  });
}

export function RetailerSalesOwnerName({ retailerId }: { retailerId: string }) {
  const { user } = useAuth();
  const query = useSalesOwner(retailerId);
  if (!hasOperation(user, 'api:TerritoryAssignments.GetRetailerSalesOwner')) return <span>Không có quyền xem</span>;
  if (query.isLoading) return <span>Đang tải…</span>;
  if (query.isError || !query.data) return <span>Không thể tải</span>;
  return <span>{query.data.salesName ?? query.data.candidates.find(candidate => candidate.id === query.data.salesUserId)?.name ?? (query.data.salesUserId ? 'Không tìm thấy Sales' : 'Chưa phân công')}</span>;
}

export function RetailerSalesHandover({ retailerId }: { retailerId: string }) {
  const { user } = useAuth();
  const [selected, setSelected] = useState('');
  const queryClient = useQueryClient();
  const url = '/territory-assignments/retailers/' + retailerId + '/sales-owner';
  const queryKey = ['retailer-sales-owner', user?.id, retailerId];
  const canRead = hasOperation(user, 'api:TerritoryAssignments.GetRetailerSalesOwner');
  const canSave = hasOperation(user, 'api:TerritoryAssignments.SetRetailerSalesOwner');
  const query = useSalesOwner(retailerId);
  const mutation = useMutation({
    mutationFn: (expectedSalesUserId: string | null) => put(url, {
      salesUserId: selected, expectedSalesUserId,
    }),
    onSuccess: async () => {
      setSelected('');
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });

  if (!canRead) return null;
  const assignment = query.data;
  const current = assignment?.candidates.find(candidate => candidate.id === assignment.salesUserId);
  return (
    <section aria-labelledby="retailer-sales-owner" style={{ marginBlock: '1rem' }}>
      <h2 id="retailer-sales-owner">Sales phụ trách Retailer</h2>
      {query.isLoading && <p role="status">Đang tải phân công…</p>}
      {query.isError && <p role="alert">{query.error.message}</p>}
      {assignment && (
        <>
          <p>{assignment.salesName ?? current?.name ?? (assignment.salesUserId ? 'Sales đã rời nhóm hoặc ngừng hoạt động' : 'Chưa phân công')}</p>
          {canSave && (
            <form onSubmit={event => { event.preventDefault(); mutation.mutate(assignment.salesUserId); }}>
              <label>Sales tiếp nhận{' '}
                <select value={selected} onChange={event => setSelected(event.target.value)} required disabled={mutation.isPending}>
                  <option value="">Chọn Sales trong nhóm</option>
                  {assignment.candidates.filter(candidate => candidate.id !== assignment.salesUserId).map(candidate => (
                    <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
                  ))}
                </select>
              </label>{' '}
              <Button type="submit" variant="primary" disabled={!selected || mutation.isPending}>
                {assignment.salesUserId ? 'Bàn giao Retailer' : 'Gán Sales'}
              </Button>
              {mutation.isSuccess && <p role="status">Đã lưu người phụ trách.</p>}
              {mutation.isError && <p role="alert">{mutation.error.message}</p>}
            </form>
          )}
        </>
      )}
    </section>
  );
}
