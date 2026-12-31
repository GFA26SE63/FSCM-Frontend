import { useState } from 'react';

import {
  Link,
  useLocation,
  useParams,
} from '@/shared/router/compat';
import { allocationTracePath, allocationTracePermission } from '@/features/allocation/allocationTraceApi';
import {
  useAuth,
} from '@/shared/auth/AuthContext';
import {
  can,
  hasOperation,
  hasScreen,
} from '@/shared/auth/permissions';
import {
  Button,
  Callout,
  Card,
  Fields,
  PageHeader,
  QueryState,
  SimpleTable,
  StatusChip,
  Tabs,
} from '@/shared/ui';
import {
  formatCases,
  formatDate,
  formatDateTime,
  formatHours,
  formatMoney,
  formatPercent,
  paymentLabel,
  statusLabel,
} from '@/shared/lib';
import { useOrder } from '../hooks';
import { OrderTotals } from '../components/OrderTotals';
import { DeliveryPlanPanel } from '../delivery-waves/DeliveryPlanPanel';
import { InvoicePrintButton } from '../delivery-waves/InvoicePrintButton';
import { WarehouseCartonsDialog } from '../components/WarehouseCartonsDialog';
import { CollectReceivableAction } from '@/features/debts/components/CollectReceivableAction';
import { DeliveryInvoiceAction } from '../delivery-waves/DeliveryInvoiceAction';
import { useOrderSales } from '../orderSales';
import {
  AllocationTraceDialog,
} from '../components/AllocationTraceDialog';
import {
  OrderActions,
} from '../components/OrderActions';
import {
  hasReconciledOfficialTotal,
  officialFragmentTotal,
} from '../priceBreakdown';
import type {
  OrderDetail,
  OrderLine,
  OrderLineMlor,
} from '../types';

const MLOR_SOURCES:
  Record<
    OrderLineMlor['sourceScope'],
    string
  > = {
    Sku: 'SKU riêng của nhà bán lẻ',
    Category: 'Danh mục của nhà bán lẻ',
    CategoryDefault: 'Mặc định danh mục',
    Default: 'Mặc định hệ thống',
  };

function PriceBreakdown({
  line, flat = false,
}: {
  line: OrderLine; flat?: boolean;
}) {
  const Wrapper = flat ? 'section' : 'details';
  const Heading = flat ? 'div' : 'summary';
  return (
    <Wrapper
      style={{
        borderTop:
          '1px solid var(--c-border)',
      }}
    >
      <Heading
        style={{
          cursor: flat ? 'default' : 'pointer',
          padding: '12px 16px',
        }}
      >
        <b>
          Dòng {line.lineNumber}
          {' · '}{line.sku}
          {' · '}{line.productName}
        </b>
        {' '}
        <span className="muted">
          —{' '}
          {
            line.allocationFragments
              .length
          }
          {' '}phần lô hàng ·{' '}
          {line.allocationFragments.length > 0
            ? formatMoney(officialFragmentTotal(line))
            : '—'}
        </span>
      </Heading>

      <SimpleTable
        compact
        rows={
          line.allocationFragments
        }
        empty="Chưa có giá chính thức theo lô hàng."
        columns={[
          {
            header: 'Kho / lô hàng',
            width: '240px',
            cell: (item) => (
              <>
                {item.warehouseCode}
                <br />
                <b>
                  {item.batchCode}
                </b>
                <br />
                <span className="muted small">
                  HSD{' '}
                  {formatDate(
                    item.batchExpirationDate,
                  )}
                </span>
              </>
            ),
          },
          {
            header: 'Lượng',
            align: 'right',
            cell: (item) =>
              formatCases(
                item.quantity,
              ),
          },
          {
            header:
              'Giá niêm yết',
            align: 'right',
            cell: (item) =>
              formatMoney(
                item.listUnitPrice,
              ),
          },
          {
            header: 'KM thường',
            align: 'right',
            cell: (item) => (
              <>
                −{formatMoney(
                  item.ordinaryPromotionDiscountPerUnit,
                )}
                <br />
                <span className="muted small">
                  Cơ sở{' '}
                  {formatMoney(
                    item.baseUnitPrice,
                  )}
                </span>
              </>
            ),
          },
          {
            header:
              'HSD tại mốc giá',
            align: 'right',
            cell: (item) => (
              <>
                {formatPercent(
                  item.remainingShelfLifePercent,
                  2,
                )}
                <br />
                <span className="muted small">
                  HSD còn khi nhận dự kiến:{' '}
                  {formatHours(
                    item.remainingLifeHoursAtArrival,
                  )}
                </span>
              </>
            ),
          },
          {
            header:
              'Quy tắc giảm HSD',
            cell: (item) => (
              <>
                {item.discountRuleId ==
                null
                  ? 'Không khớp bậc giảm'
                  : [
                      item.discountRuleScope,
                      item.discountRuleCode,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                <br />
                <span className="muted small">
                  v{
                    item.discountRuleVersion
                  }
                  {' · '}
                  {item.discountReason}
                </span>
              </>
            ),
          },
          {
            header: 'Giảm HSD',
            align: 'right',
            cell: (item) => (
              <>
                −{formatMoney(
                  item.shelfLifeDiscountPerUnit,
                )}
                <br />
                <span className="muted small">
                  {item.discountType ??
                    'Không giảm'}
                  {item.discountValue ==
                  null
                    ? ''
                    : ` · ${item.discountValue}`}
                </span>
              </>
            ),
          },
          {
            header: 'Đơn giá phân bổ',
            align: 'right',
            cell: (item) => (
              <>
                <b>
                  {formatMoney(
                    item.finalUnitPrice,
                  )}
                </b>
                <br />
                <span className="muted small">
                  {formatMoney(
                    item.netAmount,
                  )}
                </span>
              </>
            ),
          },
        ]}
      />

      {line.allocationFragments
        .length > 0 && (
        <div
          className="kv"
          style={{
            padding:
              '10px 16px',
          }}
        >
          <span className="muted">
            Tổng giá theo lô hàng
            của dòng
          </span>
          <b>
            {formatMoney(
              officialFragmentTotal(
                line,
              ),
            )}
          </b>
        </div>
      )}
    </Wrapper>
  );
}

function OrderBody({
  order,
  invoiceId,
}: {
  order: OrderDetail;
  invoiceId: string | null;
}) {
  const { user } = useAuth();
  const { salesNameOf } = useOrderSales([order.createdByUserId]);

  const [trace, setTrace] =
    useState(false);

  const [priceTab, setPriceTab] = useState('summary');
  const [progress, setProgress] = useState<OrderDetail['warehouseProgress'][number] | null>(null);
  const canViewTrace = can(
    user,
    'allocation.view',
  );

  const reconciled =
    hasReconciledOfficialTotal(
      order,
    );
  const orderStatus = (status: string) => {
    if (order.parentSalesOrderId && status === 'Quoted') return 'Chờ xác nhận DO và cách thanh toán';
    if (order.parentSalesOrderId && status === 'ConvertedToPo') return 'Đã xác nhận DO';
    return statusLabel('order', status);
  };

  if (order.isDemandOrder) return <>
    <PageHeader back="/orders" title={order.orderCode} subtitle={`${order.retailerName} · Nhu cầu giao nhiều đợt`} />
    <DeliveryPlanPanel key={order.id} orderId={order.id} orderCode={order.orderCode} />
    <Card title="Nhu cầu đặt hàng"><SimpleTable rows={order.lines} columns={[
      { header: 'SKU', cell: line => line.sku }, { header: 'Sản phẩm', cell: line => line.productName },
      { header: 'Số thùng', align: 'right', cell: line => line.quantity },
    ]} /></Card>
  </>;

  return (
    <OrderActions>
      {({
        buttons,
        dialogs,
      }) => (
        <>
          <PageHeader
            back={order.parentSalesOrderId ? `/orders/${order.parentSalesOrderId}` : invoiceId ? '/orders/invoices' : '/orders'}
            title={
              `${order.parentSalesOrderId ? 'Phiếu giao hàng' : 'Đơn'} ${order.orderCode}`
            }
            subtitle={
              `${order.retailerName} · ${order.retailerCode} · tạo ${formatDateTime(order.createdAt)}`
            }
            chips={
              <StatusChip value={order.parentSalesOrderId && order.awaitingStaffReview ? 'Chờ duyệt lô và giá' : orderStatus(order.status)} />
            }
            actions={
              <div className="row-wrap">
                {invoiceId && <InvoicePrintButton invoice={{ id: invoiceId, executionOrderId: order.id }} />}
                {order.parentSalesOrderId && <>
                  <Link className="btn" to={`/orders/${order.parentSalesOrderId}`}>Về SO tổng</Link>
                  <DeliveryInvoiceAction orderId={order.id} />
                </>}
                {order.status === 'Delivered' && <CollectReceivableAction orderId={order.id} />}
                {canViewTrace && (
                  <Button
                    onClick={() =>
                      setTrace(true)
                    }
                  >
                    Giải thích phân bổ
                  </Button>
                )}

                {buttons(
                  {
                    id: order.id,
                    orderCode:
                      order.orderCode,
                    status:
                      order.status,
                    version:
                      order.version,
                  },
                  'md',
                )}
              </div>
            }
          />

          <DeliveryPlanPanel key={order.id} orderId={order.id} orderCode={order.orderCode} waveId={order.deliveryWaveId} />
          {order.rejectionReason && (
            <Callout tone="danger">
              <b>
                Lý do xử lý:
              </b>
              {' '}
              {order.rejectionReason}
            </Callout>
          )}

          {order.hasOfflineDifference && (
            <Callout tone="warn">
              Điều kiện/giá máy chủ
              khác bản tạm tính đã lưu trên máy.
              Giá dự kiến ngoại tuyến:{' '}
              {formatMoney(
                order.offlineEstimatedAmount,
              )}.
            </Callout>
          )}

          {!reconciled && (
            <Callout tone="danger">
              Tổng giá chính thức
              không khớp tổng các
              phần giá theo lô hàng.
              Cần đối soát trước khi thu.
            </Callout>
          )}

          <Card title="Thông tin đơn hàng">
            <Fields
              cols={3}
              items={[
                {
                  label:
                    'Nhà bán lẻ',
                  value:
                    `${order.retailerName} (${order.retailerCode})`,
                },
                {
                  label:
                    'Địa chỉ giao',
                  value:
                    order.deliveryAddress || '—',
                },
                {
                  label:
                    'Ngày yêu cầu nhận',
                  value:
                    order.requestedDeliveryDate
                      ? formatDate(
                          order.requestedDeliveryDate,
                        )
                      : '—',
                },
                {
                  label: 'Nguồn',
                  value:
                    order.source === 'Offline'
                      ? 'Offline'
                      : 'Online',
                },
                {
                  label:
                    'Thanh toán',
                  value:
                    order.paymentMethod
                      ? paymentLabel(
                          order.paymentMethod,
                          order.creditTermDays,
                        )
                      : '—',
                },
                {
                  label:
                    'Kỳ hạn chốt lúc đặt đơn',
                  value:
                    order.paymentMethod === 'Credit' && order.creditTermDays != null
                      ? `${order.creditTermDays} ngày`
                      : '—',
                },
                {
                  label:
                    'Hạn thanh toán',
                  value:
                    order.paymentMethod === 'Credit'
                      ? (order.payment?.dueDate
                          ? formatDate(order.payment.dueDate)
                          : (order.creditTermDays != null
                              ? `${order.parentSalesOrderId ? 'Từ ngày xác nhận POD' : 'Sau khi nhận đủ'} + ${order.creditTermDays} ngày`
                              : '—'))
                      : '—',
                },
                {
                  label:
                    'Lần phân bổ',
                  value: order.allocationRunId && hasScreen(user, 'allocation') && hasOperation(user, allocationTracePermission)
                    ? <Link to={allocationTracePath(order.allocationRunId)}>{order.allocationRunCode ?? 'Phân bổ'} · Xem các bước</Link>
                    : order.allocationRunCode ?? order.allocationRunId ?? '—',
                },
                {
                  label:
                    'Kết quả phân bổ',
                  value:
                    statusLabel('allocation', order.allocationResult ?? order.allocationState ?? '—'),
                },
                {
                  label:
                    'Người đặt đơn',
                  value:
                    salesNameOf(order.createdByUserId) || '—',
                },
              ]}
            />
          </Card>

          {order.parentSalesOrderId && <Tabs variant="pills" value={priceTab} onChange={setPriceTab} items={[
            { key: 'summary', label: 'Giá trị dự kiến và phân bổ trước giao hàng' },
            { key: 'batches', label: 'Giá theo SKU và lô khi phân bổ DO' },
          ]} />}
          {(!order.parentSalesOrderId || priceTab === 'summary') && <>
          <Card
            title={order.parentSalesOrderId ? 'Giá trị dự kiến và phân bổ trước giao hàng' : 'Giá dự kiến và giá chính thức'}
            flush
          >
            <SimpleTable
              rows={order.lines}
              columns={[
                {
                  header: '#',
                  width: '40px',
                  cell: (line) =>
                    line.lineNumber,
                },
                {
                  header:
                    'SKU / sản phẩm',
                  cell: (line) => (
                    <>
                      <b>
                        {line.sku}
                      </b>
                      <br />
                      <span className="muted small">
                        {line.productName}
                      </span>
                    </>
                  ),
                },
                {
                  header: 'SL',
                  align: 'right',
                  cell: (line) =>
                    formatCases(
                      line.quantity,
                    ),
                },
                {
                  header:
                    'Giá niêm yết',
                  align: 'right',
                  cell: (line) =>
                    formatMoney(
                      line.unitPrice,
                    ),
                },
                {
                  header:
                    'KM thương mại',
                  align: 'right',
                  cell: (line) => (
                    <>
                      −{formatMoney(
                        line.ordinaryPromotionDiscountAmount,
                      )}
                      <br />
                      <span className="muted small">
                        {line.ordinaryPromotion
                          ? `${line.ordinaryPromotion.name} (−${line.ordinaryPromotion.discountPercent}%)`
                          : 'Không có'}
                      </span>
                    </>
                  ),
                },
                {
                  header:
                    'Giá dự kiến',
                  align: 'right',
                  cell: (line) =>
                    formatMoney(
                      line.indicativeNetAmount,
                    ),
                },
                {
                  header:
                    order.parentSalesOrderId ? 'Giá trị phân bổ' : 'Giá chính thức',
                  align: 'right',
                  cell: (line) =>
                    line.officialNetAmount ==
                    null
                      ? 'Chưa chốt'
                      : formatMoney(
                          line.officialNetAmount,
                        ),
                },
                {
                  header:
                    'Yêu cầu HSD tối thiểu · nguồn',
                  cell: (line) => (
                    <>
                      {formatPercent(
                        line.mlor
                          .minimumLifeRatio *
                          100,
                        1,
                      )}

                      {line.mlor
                        .minimumLifeHours !=
                        null && (
                        <>
                          {' · ≥ '}
                          {formatHours(
                            line.mlor
                              .minimumLifeHours,
                          )}
                        </>
                      )}

                      <br />
                      <span className="muted small">
                        {
                          MLOR_SOURCES[
                            line.mlor
                              .sourceScope
                          ]
                        }
                        {' · v'}
                        {
                          line.mlor
                            .sourceVersion
                        }
                      </span>
                    </>
                  ),
                },
              ]}
            />
          </Card></>}

          {(!order.parentSalesOrderId || priceTab === 'batches') && <>          <Card
            title={order.parentSalesOrderId ? 'Giá theo SKU và lô khi phân bổ DO' : 'Chi tiết giá theo SKU / lô hàng'}
            flush
          >
            {order.lines.map(
              (line) => (
                <PriceBreakdown
                  key={line.id}
                  line={line}
                  flat={!!order.parentSalesOrderId}
                />
              ),
            )}
          </Card></>}

          <Card title="Tổng tiền đơn hàng">
            <OrderTotals order={order} />
          </Card>

          <Card
            title="Tiến độ theo kho"
            flush
          >
            <SimpleTable
              onRowClick={setProgress}
              rows={
                order.warehouseProgress
              }
              empty="Chưa phát sinh phần giao theo kho."
              columns={[
                {
                  header: 'Kho',
                  cell: (item) =>
                    item.warehouseCode,
                },
                {
                  header:
                    'Phiếu soạn',
                  cell: (item) =>
                    item.pickingCode ??
                    '—',
                },
                {
                  header:
                    'Trạng thái soạn',
                  cell: (item) =>
                    item.pickingStatus ??
                    '—',
                },
                {
                  header:
                    'Phần giao',
                  cell: (item) =>
                    item.shipmentCode ??
                    '—',
                },
                {
                  header:
                    'Trạng thái giao',
                  cell: (item) =>
                    statusLabel('shipment', item.shipmentStatus ?? '—'),
                },
                {
                  header:
                    'Dự kiến',
                  align: 'right',
                  cell: (item) =>
                    formatCases(
                      item.plannedQuantity,
                    ),
                },
                {
                  header:
                    'Đã soạn',
                  align: 'right',
                  cell: (item) =>
                    formatCases(
                      item.pickedQuantity,
                    ),
                },
                {
                  header:
                    'Đã nhận',
                  align: 'right',
                  cell: (item) =>
                    formatCases(
                      item.receivedQuantity,
                    ),
                },
              ]}
            />
          </Card>

          {progress && <WarehouseCartonsDialog orderId={order.id} progress={progress} onClose={() => setProgress(null)} />}

          <Card title="Lịch sử xử lý">
            <div className="timeline">
              {[...order.history]
                .reverse()
                .map(
                  (
                    event,
                    index,
                  ) => (
                    <div
                      className="timeline-item"
                      key={
                        `${event.changedAt}-${index}`
                      }
                    >
                      <span className="t">
                        {formatDateTime(
                          event.changedAt,
                        )}
                      </span>

                      <span>
                        {['AllocationReplaced', 'AllocationCancelled', 'AllocationNeedsHandling'].includes(event.toStatus)
                          ? event.reason
                          : <>{orderStatus(event.toStatus)}{event.reason ? ` · ${event.reason}` : ''}</>}
                      </span>
                    </div>
                  ),
                )}
            </div>
          </Card>

          {dialogs}

          {canViewTrace && (
            <AllocationTraceDialog
              order={order}
              open={trace}
              onClose={() =>
                setTrace(false)
              }
            />
          )}
        </>
      )}
    </OrderActions>
  );
}

export function OrderDetailPage() {
  const {
    orderId = '',
  } = useParams();
  const { search } = useLocation();
  const invoiceId = new URLSearchParams(search).get('invoice');

  const query =
    useOrder(orderId);

  return (
    <QueryState query={query}>
      {(order) => (
        <OrderBody
          order={order}
          invoiceId={invoiceId}
        />
      )}
    </QueryState>
  );
}
