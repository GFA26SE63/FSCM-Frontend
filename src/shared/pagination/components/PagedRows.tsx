import { useState, type ReactNode } from 'react';
import { Pagination } from './Pagination';

export function PagedRows<T>({ rows, children }: {
  rows: readonly T[];
  children: (rows: T[]) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, totalPages);
  const offset = (current - 1) * pageSize;

  return <>
    {children(rows.slice(offset, offset + pageSize))}
    <Pagination currentPage={current} totalPages={totalPages} totalCount={rows.length} pageSize={pageSize}
      hasPrev={current > 1} hasNext={current < totalPages} onPage={setPage}
      onPrev={() => setPage(current - 1)} onNext={() => setPage(current + 1)}
      onPageSizeChange={size => { setPageSize(size); setPage(1); }} />
  </>;
}
