import {
  Link,
  useParams,
} from '@/shared/router/compat';
import { useReturnToList } from '@/shared/router/listState';

import {
  Button,
  Callout,
  Card,
  Fields,
  PageHeader,
  QueryState,
  StatusChip,
} from '@/shared/ui';

import { formatDate } from '@/shared/lib';
import { useProduct } from '../hooks';
import { ProductActions } from '../components/ProductActions';

import { lifeText, priceText } from '../utils';
import { ProductImageEditor } from '../components/ProductImageEditor';

export function ProductDetailPage() {
  const { sku: productId = '' } = useParams();

  const returnToList = useReturnToList();
  const query = useProduct(productId);

  return (
    <>
      {query.error && (
        <div className="row-wrap">
          <Button
            onClick={() => returnToList('/skus')}
          >
            Về danh sách
          </Button>

          <Button
            onClick={() => void query.refetch()}
          >
            Thử lại
          </Button>
        </div>
      )}

      <QueryState query={query}>
        {(p) => (
          <>
            <PageHeader
              back="/skus"
              title={p.sku + ' · ' + p.name}
              subtitle={p.categoryName}
              chips={
                <StatusChip
                  domain="product"
                  value={p.status}
                />
              }
              actions={
                <ProductActions
                  p={p}
                  size="md"

                  onDeleted={() =>
                    returnToList('/skus')
                  }
                />
              }
            />


            {p.status === 'Inactive' && <Callout tone="neutral">Sản phẩm đã ngừng bán. Thông tin và giá chỉ được xem.</Callout>}

            {p.status === 'Draft' &&
              p.currentUnitPrice == null && (
                <Callout tone="info">
                  Sản phẩm chưa có giá.
                  Chọn “Sửa nháp / giá”
                  trước khi đăng bán.
                </Callout>
              )}

            {p.replacesProductId && (
              <Callout tone="info">
                Đây là bản thay thế cho{' '}
                <Link
                  to={
                    '/skus/' +
                    p.replacesProductId
                  }
                >
                  sản phẩm nguồn
                </Link>
                .
              </Callout>
            )}

            <ProductImageEditor key={p.id} product={p} onRefresh={() => void query.refetch()} />

            <Card title="Thông tin sản phẩm">
              <Fields
                cols={3}
                items={[
                  {
                    label: 'SKU',
                    value: p.sku,
                  },
                  {
                    label: 'Tên sản phẩm',
                    value: p.name,
                  },
                  {
                    label: 'Danh mục',
                    value:
                      p.categoryCode +
                      ' · ' +
                      p.categoryName,
                  },
                  {
                    label: 'Đơn vị bán',
                    value: p.unit,
                  },
                  {
                    label: 'Giá / đơn vị',
                    value: priceText(
                      p.currentUnitPrice,
                    ),
                  },
                  {
                    label: 'Tổng hạn dùng',
                    value: lifeText(
                      p.shelfLifeHours,
                    ),
                  },
                  {
                    label: 'Cận hạn khi còn',
                    value: lifeText(
                      p.nearDateThresholdHours,
                    ),
                  },
                  {
                    label: 'Ngày tạo',
                    value: formatDate(
                      p.createdAt,
                    ),
                  },
                  {
                    label: 'Cập nhật gần nhất',
                    value: formatDate(
                      p.updatedAt,
                    ),
                  },
                  {
                    label: 'Ngày đăng bán',
                    value: p.publishedAt
                      ? formatDate(p.publishedAt)
                      : '—',
                  },
                  {
                    label: 'Ngày ngừng bán',
                    value: p.inactivatedAt
                      ? formatDate(p.inactivatedAt)
                      : '—',
                  },
                ]}
              />
            </Card>
          </>
        )}
      </QueryState>
    </>
  );
}
