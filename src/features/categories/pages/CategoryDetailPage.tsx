import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { can } from '@/shared/auth/permissions';
import { useState } from 'react';
import { useNavigate, useParams } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { Button, Card, Fields, PageHeader, QueryState, SimpleTable, StatusChip } from '@/shared/ui';
import { formatMoney } from '@/shared/lib';
import { useCategory } from '../hooks';
import { CategoryDialog } from '../components/CategoryDialog';

export function CategoryDetailPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = can(user, 'categories.manage');
  const query = useCategory(code);
  const products = [...(query.data?.products ?? [])].sort((a, b) => a.sku.localeCompare(b.sku, 'vi', { numeric: true }));
  const [edit, setEdit] = useState(false);

  return (
    <QueryState query={query}>
      {(c) => (
        <>
          <PageHeader
            back="/cats"
            title={`${c.code} · ${c.name}`}
            chips={<StatusChip domain="active" value={c.status} />}
            actions={isAdmin ? <Button onClick={() => setEdit(true)}>Sửa</Button> : undefined}
          />
          <Card>
            <Fields
              items={[
                { label: 'Mã danh mục', value: c.code },
                { label: 'Tên danh mục', value: c.name },
                { label: 'Mô tả', value: c.description || '—' },
                { label: 'Số sản phẩm', value: `${c.products?.length ?? c.productCount ?? 0} sản phẩm` },
              ]}
            />
          </Card>
          <Card title="Sản phẩm trong danh mục" flush actions={<div className="row-wrap">
            <Button loading={query.isFetching} onClick={() => void query.refetch()}>Tải lại</Button>
            <ListExcelButton title="Sản phẩm trong danh mục" disabled={!products.length}
              headers={['SKU', 'Tên', 'Quy cách', 'Giá', 'Trạng thái']}
              rows={() => products.map(p => [p.sku, p.name, p.packSpec, p.basePrice, p.status])} />
          </div>}>
            <SimpleTable
              rows={products}
              empty="Danh mục chưa có sản phẩm."
              columns={[
                {
                  header: 'SKU',
                  cell: (p) => (
                    <a
                      href={`/skus/${p.sku}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/skus/${p.sku}`);
                      }}
                    >
                      {p.sku}
                    </a>
                  ),
                },
                { header: 'Tên', cell: (p) => p.name },
                { header: 'Quy cách', cell: (p) => p.packSpec },
                { header: 'Giá', align: 'right', cell: (p) => formatMoney(p.basePrice) },
                { header: 'Trạng thái', cell: (p) => <StatusChip domain="product" value={p.status} /> },
              ]}
            />
          </Card>
          <CategoryDialog open={edit} category={c} onClose={() => setEdit(false)} />
        </>
      )}
    </QueryState>
  );
}

