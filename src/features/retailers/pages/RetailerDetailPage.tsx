import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { DeliveryPolicyCard } from '../components/DeliveryPolicyCard';
import { ImagePreview } from '@/shared/ui/ImagePreview';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation } from '@/shared/auth/permissions';
import { useState } from 'react';
import { useNavigate, useParams } from '@/shared/router/compat';
import { useReturnToList } from '@/shared/router/listState';
import { toApiError } from '@/shared/api/errors';
import {
  AddressLocationPicker,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  Fields,
  PageHeader,
  QueryState,
  SimpleTable,
  Stat,
  StatusChip,
  Tabs,
} from '@/shared/ui';
import './retailerDetail.css';
import { formatDate, formatMoney, formatNumber } from '@/shared/lib';
import {
  useRetailer,
  useRetailerLoyalty,
  useRetailerReceivables,
  useSetRetailerStatus,
} from '../hooks';
import { RetailerFormDialog } from '../components/RetailerFormDialog';
import { RetailerReviewDialog } from '../components/RetailerReviewDialog';
import { CreditTermsCard } from '../components/CreditTermsCard';
import { RetailerMlorTab } from '../components/RetailerMlorTab';
import { RetailerAuditTimeline } from '../components/RetailerAuditTimeline';
import type { Retailer } from '../types';

function DebtTab({ retailer }: { retailer: Retailer }) {
  const rec = useRetailerReceivables(retailer.id, retailer.code);
  const loy = useRetailerLoyalty(retailer.id || retailer.code);
  const available = loy.data?.availablePoints ?? loy.data?.available ?? 0;
  const held = loy.data?.heldPoints ?? loy.data?.held ?? 0;
  return (
    <div className="stack" style={{ gap: '20px' }}>
      <CreditTermsCard retailer={retailer} receivables={rec.data ?? []} />
      <Card title="Điểm tích điểm">
        {loy.data ? (
          <div className="retailer-points">
            <Stat label="Số dư" value={`${formatNumber(available + held)} điểm`} note="Khả dụng + đang giữ" />
            <Stat label="Đang giữ" value={`${formatNumber(held)} điểm`} note="Giữ cho yêu cầu đổi quà chờ xử lý" />
            <Stat label="Khả dụng" value={`${formatNumber(available)} điểm`} note="Dùng được để đổi quà" color="var(--c-primary)" />
          </div>
        ) : (
          'Chưa có thông tin'
        )}
      </Card>
      <Card title="Đơn hàng công nợ" flush actions={<div className="row-wrap">
        <Button loading={rec.isFetching} onClick={() => void rec.refetch()}>Tải lại</Button>
        <ListExcelButton title="Đơn hàng công nợ" disabled={rec.isFetching || !rec.data?.length}
          headers={['Mã đơn', 'Kỳ hạn', 'Ngày nhận', 'Hạn thanh toán', 'Giá trị điều chỉnh', 'Còn phải thu', 'Trạng thái']}
          rows={() => (rec.data ?? []).map(r => [r.orderCode, r.creditTermDays, r.deliveredDate, r.dueDate,
            r.adjustedAmount ?? r.total, r.outstandingAmount ?? r.outstanding, r.status])} />
      </div>}>
        <QueryState query={rec}>
          {(rows) => <>
            <SimpleTable
              paginate
              rows={rows}
              empty="Nhà bán lẻ chưa có đơn công nợ."
              columns={[
                { header: 'Mã đơn', cell: (r) => r.orderCode },
                {
                  header: 'Kỳ hạn áp dụng',
                  align: 'center',
                  cell: (r) =>
                    r.creditTermDays != null
                      ? `${r.creditTermDays} ngày`
                      : `${retailer.creditTermDays} ngày`,
                },
                {
                  header: 'Mốc tính hạn (Ngày nhận)',
                  cell: (r) =>
                    r.deliveredDate
                      ? formatDate(r.deliveredDate)
                      : 'Chưa nhận đủ',
                },
                {
                  header: 'Hạn thanh toán',
                  cell: (r) =>
                    r.dueDate
                      ? formatDate(r.dueDate)
                      : retailer.creditTermDays
                      ? `Sau nhận đủ ${retailer.creditTermDays} ngày`
                      : '—',
                },
                {
                  header: 'Giá trị điều chỉnh',
                  align: 'right',
                  cell: (r) => formatMoney(r.adjustedAmount ?? r.total ?? 0),
                },
                {
                  header: 'Còn phải thu',
                  align: 'right',
                  cell: (r) => formatMoney(r.outstandingAmount ?? r.outstanding ?? 0),
                },
                {
                  header: 'Trạng thái',
                  cell: (r) => (
                    <StatusChip domain="receivable" value={r.status} />
                  ),
                },
              ]}
            />
          </>}
        </QueryState>
      </Card>
    </div>
  );
}

function RetailerView({ r }: { r: Retailer }) {
  const [tab, setTab] = useState<'info' | 'mlor' | 'debt' | 'hist' | 'sales'>('info');
  const [edit, setEdit] = useState(false);
  const [review, setReview] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();
  const mayViewAccount = hasOperation(user, 'api:Users.Get');
  const mayOpenLinkedAccount = Boolean(r.userAccountId) && mayViewAccount;
  const mayEdit = can(user, 'retailers.edit');
  const mayReview = r.status === 'PendingApproval' && can(user, 'retailers.review');
  const mayChangeStatus = Boolean(r.id) && can(user, 'retailers.status');
  const mayDeactivate = mayChangeStatus && r.status === 'Active';
  const mayReactivate = mayChangeStatus && r.status === 'Inactive';
  const [statusTarget, setStatusTarget] = useState<boolean | null>(null);
  const setStatus = useSetRetailerStatus();
  const mayReadMlor = can(user, 'mlor.read');

  const lat = r.latitude ?? r.lat;
  const lng = r.longitude ?? r.lng;
  const hasCoordinates =
    lat != null &&
    lng != null &&
    !isNaN(Number(lat)) &&
    !isNaN(Number(lng)) &&
    Number(lat) !== 0 &&
    Number(lng) !== 0;
  const mapsUrl = hasCoordinates ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null;

  return (
    <>
      <PageHeader
        back="/retailers"
        title={r.code ? `${r.code} · ${r.name}` : r.name || 'Nhà bán lẻ'}
        chips={<StatusChip domain="active" value={r.status} />}
        actions={
          (tab === 'info' && mayEdit) || mayOpenLinkedAccount || mayReview || mayDeactivate || mayReactivate ? (
            <div style={{ display: 'inline-flex', gap: 8 }}>
              {mayOpenLinkedAccount && (
                <Button variant="default" onClick={() => navigate(`/users/${r.userAccountId}`)}>
                  Mở chi tiết tài khoản nhà bán lẻ
                </Button>
              )}
              {tab === 'info' && mayEdit && (
                <Button variant="default" onClick={() => setEdit(true)}>
                  Sửa thông tin
                </Button>
              )}
              {mayDeactivate && (
                <Button variant="danger" onClick={() => setStatusTarget(false)}>
                  Ngừng hoạt động
                </Button>
              )}
              {mayReactivate && (
                <Button variant="primary" onClick={() => setStatusTarget(true)}>
                  Kích hoạt lại
                </Button>
              )}
              {mayReview && (
                <Button variant="primary" onClick={() => setReview(true)}>
                  Xét duyệt
                </Button>
              )}
            </div>
          ) : undefined
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          {
            key: 'info',
            label: 'Thông tin chung',
          },
          ...(mayReadMlor
            ? [{ key: 'mlor' as const, label: 'Yêu cầu hạn sử dụng' }]
            : []),
          {
            key: 'debt',
            label: 'Công nợ & tín dụng',
          },
          {
            key: 'hist',
            label: 'Lịch sử thay đổi',
          },
          { key: 'sales', label: 'Thông tin sales quản lý' },
        ]}
      />

      {tab === 'info' && (
        <div className="stack" style={{ gap: '20px' }}>
          {/* A. Thông tin liên hệ */}
          <Card title="A. Thông tin liên hệ">
            <Fields
              cols={3}
              items={[
                { label: 'Tên nhà bán lẻ', value: r.name || 'Chưa có thông tin' },
                { label: 'Mã nhà bán lẻ', value: r.code || 'Chưa cấp mã' },
                { label: 'Người liên hệ', value: r.contactName || r.contact || 'Chưa có thông tin' },
                { label: 'Số điện thoại', value: r.phone || 'Chưa có thông tin' },
                { label: 'Email', value: r.email || 'Chưa có thông tin' },
                { label: 'Địa chỉ chi tiết', value: r.address || 'Chưa có thông tin' },
              ]}
            />
          </Card>

          {/* B. Vị trí */}
          <Card title="B. Vị trí & Tọa độ">
            <Fields
              cols={3}
              items={[
                { label: 'Khu vực / Vùng hoạt động', value: r.areaName || r.areaCode || 'Chưa có thông tin' },
                { label: 'Nhóm bán hàng phụ trách', value: r.salesGroupCode || r.groupCode || 'Chưa có thông tin' },
                { label: 'Địa chỉ đăng ký', value: r.address || 'Chưa có thông tin' },
                {
                  label: 'Tọa độ GPS',
                  value: hasCoordinates ? `${lat}, ${lng}` : 'Chưa có thông tin',
                },
                {
                  label: 'Phiên bản vị trí',
                  value: r.locationVersion != null ? `v${r.locationVersion}` : 'Chưa có thông tin',
                },
                {
                  label: 'Bản đồ vị trí',
                  value: mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--c-primary)', textDecoration: 'underline', fontWeight: 600 }}
                    >
                      Mở trên Google Maps ↗
                    </a>
                  ) : (
                    'Chưa có thông tin'
                  ),
                },
              ]}
            />
            <div style={{ marginTop: 16 }}>
              <AddressLocationPicker
                mode="view"
                address={r.address}
                lat={hasCoordinates ? Number(lat) : null}
                lng={hasCoordinates ? Number(lng) : null}
                entityKind="ret"
                entityName={r.name}
                height={320}
              />
            </div>
          </Card>

          <Card title="Ảnh mặt tiền nhà bán lẻ"><ImagePreview src={r.storefrontImageUrl} alt="Mặt tiền nhà bán lẻ" /></Card>

          {/* C. Quy mô kinh doanh */}
          <Card title="C. Quy mô kinh doanh">
            <Fields
              cols={3}
              items={[
                { label: 'Loại hình nhà bán lẻ', value: r.retailerType || r.kind || 'Chưa có thông tin' },
                {
                  label: 'Diện tích cửa hàng',
                  value: r.storeSizeSquareMeters != null ? `${r.storeSizeSquareMeters} m²` : (r.areaM2 != null ? `${r.areaM2} m²` : 'Chưa có thông tin'),
                },
                {
                  label: 'Sức mua / tháng',
                  value: r.purchasingCapacity != null ? `${r.purchasingCapacity} thùng / tháng` : (r.monthlyCapacity != null ? `${r.monthlyCapacity} thùng / tháng` : 'Chưa có thông tin'),
                },
                {
                  label: 'Tần suất mua hàng',
                  value: r.purchaseFrequencyPerMonth
                    ? `${r.purchaseFrequencyPerMonth} lần/tháng`
                    : r.orderFrequency || 'Chưa có thông tin',
                },
              ]}
            />
          </Card>

          {/* D. Tiềm năng kinh doanh */}
          <Card title="D. Tiềm năng kinh doanh & Khai báo">
            <Fields
              cols={3}
              items={[
                {
                  label: 'Doanh thu dự báo / tháng',
                  value: r.forecastRevenue != null ? formatMoney(r.forecastRevenue) : 'Chưa có thông tin',
                },
                {
                  label: 'Khả năng nộp duyệt',
                  value:
                    r.canSubmitForReview != null ? (
                      r.canSubmitForReview ? (
                        <Chip tone="ok">Đủ điều kiện nộp duyệt</Chip>
                      ) : (
                        <Chip tone="warn">Chưa đủ điều kiện</Chip>
                      )
                    ) : (
                      'Chưa có thông tin'
                    ),
                },
                {
                  label: 'Đánh giá / Ghi chú của nhân viên bán hàng',
                  value: r.assessmentNote || 'Chưa có thông tin',
                },
                {
                  label: 'Người khai báo',
                  value: r.declaredByName || 'Chưa có thông tin',
                },
                {
                  label: 'Nguồn khai báo',
                  value: r.source || (r.declaredByUserId ? 'Nhân viên kinh doanh' : 'Chưa có thông tin'),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {tab === 'mlor' && mayReadMlor && (
        <RetailerMlorTab retailer={r} />
      )}

      {tab === 'debt' && <DebtTab retailer={r} />}

      {tab === 'hist' && <RetailerAuditTimeline retailer={r} />}

      {tab === 'sales' && (
        <Card title="Sales quản lý nhà bán lẻ" flush>
          <SimpleTable
            rows={r.salesHistory ?? []}
            empty="Chưa có thông tin sales quản lý."
            columns={[
              { header: 'Nhân viên sales', cell: (sales) => sales.salesName || 'Không tìm thấy thông tin' },
              { header: 'Nhóm sales', cell: (sales) => [sales.salesGroupCode, sales.salesGroupName].filter(Boolean).join(' · ') || 'Chưa phân nhóm' },
              { header: 'Sales manager', cell: (sales) => sales.salesManagerName || 'Chưa phân công' },
              { header: 'Khu vực', cell: (sales) => [sales.regionCode, sales.regionName].filter(Boolean).join(' · ') || 'Chưa có thông tin' },
              { header: 'Trạng thái', cell: (sales) => <StatusChip value={sales.isActive ? 'Hoạt động' : 'Ngừng hoạt động'} /> },
            ]}
          />
        </Card>
      )}

      <RetailerFormDialog open={edit} retailer={r} onClose={() => setEdit(false)} />
      {review && <RetailerReviewDialog retailer={{ id: r.id ?? '', code: r.code ?? '' }} onClose={() => setReview(false)} />}
      <ConfirmDialog
        open={statusTarget !== null}
        title={statusTarget ? 'Kích hoạt lại nhà bán lẻ' : 'Ngừng hoạt động nhà bán lẻ'}
        message={
          statusTarget ? (
            <>
              Kích hoạt lại <strong>{r.name}</strong> ({r.code})? Nhà bán lẻ sẽ đặt hàng lại được như bình thường.
            </>
          ) : (
            <>
              Chuyển <strong>{r.name}</strong> ({r.code}) sang <strong>Ngừng hoạt động</strong>? Nhà bán lẻ sẽ không
              tạo được đơn hàng mới cho đến khi được kích hoạt lại.
            </>
          )
        }
        confirmLabel={statusTarget ? 'Kích hoạt lại' : 'Ngừng hoạt động'}
        danger={!statusTarget}
        onClose={() => setStatusTarget(null)}
        onConfirm={() =>
          setStatus
            .mutateAsync({ retailerId: r.id ?? '', isActive: Boolean(statusTarget) })
            .then(() => setStatusTarget(null))
            .catch(() => undefined)
        }
      />
    </>
  );
}

/** Route /retailers/:id or /retailers/:code – loads real Retailer detail from Backend API. */
export function RetailerDetailPage() {
  const { id, code } = useParams();
  const returnToList = useReturnToList();
  const identifier = id || code || '';
  const retailer = useRetailer(identifier);

  if (!identifier) {
    return (
      <EmptyState
        title="Không tìm thấy nhà bán lẻ"
        description="Mã nhà bán lẻ không hợp lệ hoặc thiếu định danh."
        action={
          <Button variant="default" onClick={() => returnToList('/retailers')}>
            Quay lại danh sách
          </Button>
        }
      />
    );
  }

  if (retailer.isLoading) {
    return (
      <div className="loading">
        <span className="spinner" /> Đang tải thông tin nhà bán lẻ…
      </div>
    );
  }

  if (retailer.error) {
    const apiError = toApiError(retailer.error);
    if (apiError.status === 404) {
      return (
        <EmptyState
          title="Không tìm thấy nhà bán lẻ"
          description="Không tìm thấy nhà bán lẻ này. Thông tin có thể đã được thay đổi hoặc không còn tồn tại."
          action={
            <Button variant="default" onClick={() => returnToList('/retailers')}>
              Quay lại danh sách
            </Button>
          }
        />
      );
    }
    if (apiError.status === 403) {
      return (
        <EmptyState
          title="Không có quyền truy cập"
          description="Bạn không có quyền xem thông tin nhà bán lẻ này."
          action={
            <Button variant="default" onClick={() => returnToList('/retailers')}>
              Quay lại danh sách
            </Button>
          }
        />
      );
    }
    if (apiError.status === 401) {
      return (
        <EmptyState
          title="Phiên đăng nhập hết hạn"
          description="Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
          action={
            <Button variant="primary" onClick={() => (window.location.href = '/login')}>
              Đăng nhập lại
            </Button>
          }
        />
      );
    }
    return (
      <EmptyState
        title="Không tải được dữ liệu"
        description="Không thể tải thông tin nhà bán lẻ. Vui lòng thử lại."
        action={
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button variant="primary" onClick={() => retailer.refetch()}>
              Thử lại
            </Button>
            <Button variant="default" onClick={() => returnToList('/retailers')}>
              Quay lại danh sách
            </Button>
          </div>
        }
      />
    );
  }

  if (!retailer.data) {
    return (
      <EmptyState
        title="Không tìm thấy nhà bán lẻ"
        description="Không tìm thấy nhà bán lẻ này. Thông tin có thể đã được thay đổi hoặc không còn tồn tại."
        action={
          <Button variant="default" onClick={() => returnToList('/retailers')}>
            Quay lại danh sách
          </Button>
        }
      />
    );
  }

  return <><RetailerView r={retailer.data} />{retailer.data.id && <DeliveryPolicyCard retailerId={retailer.data.id} />}</>;
}
