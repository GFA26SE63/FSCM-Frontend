import { useState } from 'react';
import { useNavigate, useParams } from '@/shared/router/compat';
import { Button, Callout, Card, Fields, Input, PageHeader, QueryState, StatusChip, Tabs } from '@/shared/ui';
import { formatDateTime } from '@/shared/lib';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation, hasScreen } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { CloseCollectionDialog } from '@/features/warehouse-work/CloseCollectionDialog';
import { warehouseReturnsApi } from '@/features/warehouse-work/returns';
import { useComplaint, useComplaintEvidence } from '../hooks';
import { ResolveDialog } from '../components/ResolveDialog';
import { CompleteHandlingDialog } from '../components/CompleteHandlingDialog';
import { PickupPhoto } from '../components/PickupPhoto';
import { ReturnProgress } from '../components/ReturnProgress';
import { complaintRefundStatus, complaintStatusCode, requestTypeLabel, settlementLabel } from '../types';
import './complaint-detail.css';

type DetailTab = 'overview' | 'returns' | 'replacement' | 'finance';

export function ComplaintDetailPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const query = useComplaint(code);
  const [tab, setTab] = useState<DetailTab>('overview');
  const [resolving, setResolving] = useState(false);
  const [handling, setHandling] = useState(false);
  const [closing, setClosing] = useState(false);
  const [zeroDecision, setZeroDecision] = useState<'Retry' | 'Close' | 'Waive'>('Retry');
  const [zeroReason, setZeroReason] = useState('');
  const [zeroEvidence, setZeroEvidence] = useState('');
  const [collectionDate, setCollectionDate] = useState('');
  const { user } = useAuth();
  const mayRefund = can(user, 'refunds.manage');
  const openReturn = useApiMutation((id: string) => warehouseReturnsApi.open('Claim', id),
    { success: row => `Phiếu hàng về ${row.code} đã có trong Nhập kho.`, onSuccess: () => setTab('returns') });
  const resolveZero = useApiMutation(warehouseReturnsApi.resolveZeroCollection, { success: 'Đã lưu phương án xử lý thu hồi 0 thùng.' });
  const evidence = useComplaintEvidence(query.data?.id);
  return (
    <QueryState query={query}>
      {(c) => (
        <>
          <PageHeader back="/complaints" title={`Yêu cầu ${c.code}`} subtitle={`${requestTypeLabel(c.requestType)} · ${c.retailerName}`} chips={<StatusChip domain="complaint" value={complaintStatusCode(c)} />} actions={<>
            {c.status === 'Open' && can(user, 'complaints.resolve') && <Button variant="primary" onClick={() => setResolving(true)}>Xử lý</Button>}
            {c.status === 'Approved' && c.resolutionType !== 'Replacement' && c.physicalHandlingCompleted && !c.financialAdjustmentApplied && can(user, 'complaints.decide') && <Button variant="primary" onClick={() => setResolving(true)}>{c.origin === 'POD' ? 'Chốt xử lý POD' : 'Chốt tài chính'}</Button>}
            {c.status === 'Approved' && !c.physicalHandlingCompleted && c.warehouseReceiptRequired && !c.warehouseReturnId && hasOperation(user, 'api:WarehouseDocuments.OpenReturn') &&
              <Button variant="primary" loading={openReturn.isPending} onClick={() => openReturn.mutate(c.id)}>Mở phiếu hàng về</Button>}
            {c.status === 'Approved' && !c.warehouseReceiptRequired && c.documents?.some(d => d.status === 'Pending') && can(user, 'complaints.resolve') && <Button variant="primary" onClick={() => setHandling(true)}>Xác nhận xử lý thực tế</Button>}
          </>} />
          <Card>
            <Fields cols={3} items={[
              { label: 'Đơn hàng', value: <a href={`/orders/${c.salesOrderId}`} onClick={(e) => { e.preventDefault(); navigate(`/orders/${c.salesOrderId}`); }}>{c.orderCode}</a> },
              { label: 'Nhà bán lẻ', value: `${c.retailerName} (${c.retailerCode})` },
              { label: 'Thời gian gửi', value: formatDateTime(c.createdAt) },
              { label: 'Kho giao hàng', value: [c.shipmentWarehouseName, c.shipmentWarehouseCode].filter(Boolean).join(' · ') || 'Chưa có thông tin kho' },
            ]} />
          </Card>
          {c.origin === 'POD' && <Callout tone="info"><b>Phát sinh tại POD · chưa tính tiền.</b> Phần thiếu/hỏng này không được chấp nhận mua, không cấn trừ hoặc hoàn tiền lần nữa.
            {c.goodsCustody && <p>Hàng hỏng: {c.goodsCustody === 'Driver' ? 'bên giao mang về' : 'tạm giữ tại nhà bán lẻ'}.</p>}
            {c.rootSalesOrderId && <p><a href={`/orders/${c.rootSalesOrderId}`} onClick={e => { e.preventDefault(); navigate(`/orders/${c.rootSalesOrderId}`); }}>Mở SO gốc để lập / duyệt lịch DO giao tiếp</a>. Phần giao tiếp giữ giá đã chốt và chỉ tính tiền khi được chấp nhận.</p>}
          </Callout>}
          {c.reviewStatus === 'UnderReview' && (c.evidenceSuppliedAt
            ? <Callout tone="info"><b>Nhà bán lẻ đã bổ sung bằng chứng lúc {formatDateTime(c.evidenceSuppliedAt)}.</b> Nội dung đã yêu cầu: {c.evidenceRequestReason ?? '—'}</Callout>
            : <Callout tone="warn"><b>Đã yêu cầu bổ sung bằng chứng:</b> {c.evidenceRequestReason ?? '—'}</Callout>)}
          {c.status === 'Approved' && !c.physicalHandlingCompleted && <Callout tone="warn">Đã duyệt phương án, đang chờ xử lý hàng thực tế. Chưa điều chỉnh công nợ hoặc tạo phiếu hoàn tiền.</Callout>}
          {c.status === 'Approved' && c.resolutionType !== 'Replacement' && c.physicalHandlingCompleted && !c.financialAdjustmentApplied && <Callout tone="warn">{c.origin === 'POD' ? 'Đã xử lý hàng chưa tính tiền. Quản trị viên có thể chạy lại bằng nút Chốt xử lý POD.' : 'Đã xác nhận xử lý hàng. Hệ thống sẽ đối soát khi đơn đủ điều kiện. Quản trị viên có thể chạy lại bằng nút Chốt tài chính.'}</Callout>}
          {c.status === 'Cancelled' && <Callout tone="neutral">Nhà bán lẻ đã hủy khiếu nại này.</Callout>}
          {c.status !== 'Open' && <Callout tone={c.status === 'Rejected' ? 'danger' : 'ok'}><b>Kết quả xử lý:</b> {c.response ?? '—'}</Callout>}
          <div className="complaint-detail-tabs">
            <Tabs<DetailTab> value={tab} onChange={setTab} items={[
              { key: 'overview', label: 'Nội dung & bằng chứng' },
              { key: 'returns', label: 'Thu hồi & nhập trả' },
              { key: 'replacement', label: 'Giao bù / đổi' },
              { key: 'finance', label: 'Tài chính' },
            ]} />
          </div>
          <section role="tabpanel" aria-label="Nội dung & bằng chứng" className="stack"
            hidden={tab !== 'overview'} style={tab !== 'overview' ? { display: 'none' } : undefined}>
          <Card title="Nội dung yêu cầu">
            <Fields cols={3} items={[
              { label: 'Sản phẩm', value: `${c.sku} · ${c.productName}` },
              { label: 'Loại vấn đề', value: c.issueType === 'Return' ? 'Trả hàng' : c.issueType === 'Damaged' ? 'Hàng hỏng' : 'Thiếu hàng' },
              { label: 'Tem hàng', value: c.labelCode ?? '—' },
              { label: 'Loại yêu cầu', value: requestTypeLabel(c.requestType) },
              ...(c.reasonName ? [{ label: 'Lý do', value: c.reasonName }] : []),
              { label: 'Hình thức xử lý mong muốn', value: c.origin === 'POD' ? 'Xử lý hàng chưa tính tiền' : c.requestedHandlingName ?? settlementLabel(c.settlementMethod) },
              { label: 'Phương án được duyệt', value: c.resolutionType === 'Replacement' ? (c.issueType === 'Shortage' ? 'Giao bù' : 'Đổi hàng') : c.approvedSettlementMethod ? settlementLabel(c.approvedSettlementMethod) : 'Chưa duyệt' },
              { label: 'Số thùng yêu cầu / được duyệt / thực tế', value: `${c.requestedQuantity ?? c.expectedQuantity - c.actualQuantity} / ${c.approvedQuantity ?? '—'} / ${c.handledQuantity ?? '—'}` },
              { label: 'Số lượng dự kiến', value: c.expectedQuantity },
              ...(c.requestType === 'Complaint' || !c.requestType ? [{ label: 'Số lượng sử dụng được', value: c.actualQuantity }] : []),
              { label: 'Giá trị điều chỉnh dự kiến', value: c.origin === 'POD' ? 'Không điều chỉnh tiền lần nữa' : `${c.adjustmentAmount.toLocaleString('vi-VN')} VND` },
              { label: 'Mô tả', value: c.note ?? '—' },
              { label: 'Bằng chứng', value: c.evidenceUrl ? <a href={c.evidenceUrl} target="_blank" rel="noreferrer">Mở bằng chứng</a> : 'Chưa có' },
            ]} />
          </Card>
          <Card title="Bằng chứng đã gửi">
            {evidence.isLoading ? 'Đang tải…' : (evidence.data ?? []).length === 0 && !c.evidenceUrl ? 'Chưa có bằng chứng.' : (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {(evidence.data ?? []).map((e) => (
                  <a key={e.id} href={e.url} target="_blank" rel="noreferrer" title={`${e.fileName} · ${formatDateTime(e.uploadedAt)}`}>
                    <img src={e.url} alt={e.fileName} style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border, #ddd)' }} />
                  </a>
                ))}
              </div>
            )}
          </Card>
          </section>
          <section role="tabpanel" aria-label="Thu hồi & nhập trả" className="stack"
            hidden={tab !== 'returns'} style={tab !== 'returns' ? { display: 'none' } : undefined}>
          {c.warehouseReturnId && <Card title="Phiếu kho nhận hàng về">
            <Fields items={[
              { label: 'Kho nhận hàng trả', value: [c.returnWarehouseName, c.returnWarehouseCode].filter(Boolean).join(' · ') || 'Chưa có thông tin kho' },
            ]} />
            <p>Hàng được thu hồi về kho của chuyến giao liên quan.</p>
            <p>{c.warehouseReturnCode} · {c.warehouseReturnStatus === 'Posted' ? 'Kho đã ghi sổ' : c.warehouseReturnStatus === 'AwaitingSupplement' ? 'Còn thiếu hàng, chờ kho nhận bổ sung' : c.warehouseReturnStatus === 'Collected' ? 'Đã lấy hàng, chờ kho nhận' : 'Chờ lấy hàng hoặc giao tại kho'}</p>
            <ReturnProgress receiptId={c.warehouseReturnId} waiting={c.warehouseReturnStatus === 'AwaitingSupplement'}
              approved={c.approvedQuantity ?? 0} received={c.warehouseReturnReceivedQuantity ?? 0} />
            {c.collectionRetryAt && c.warehouseReturnStatus === 'Open' && <p>Hẹn lấy lại {formatDateTime(c.collectionRetryAt)}</p>}
            {c.warehouseReturnStatus === 'AwaitingSupplement' && c.warehouseReturnVersion != null && user?.role === 'Admin' &&
              <div><Button onClick={() => setClosing(true)}>Chốt thu hồi</Button></div>}
            {c.zeroCollectionWaived && c.resolutionType === 'Replacement' && c.warehouseReturnReceivedQuantity === 0 && <Callout tone="info">Kho ghi nhận thu hồi thực tế 0 thùng. Quản trị viên đã duyệt miễn thu hồi để xuất hàng đổi.</Callout>}
            {c.status === 'Approved' && c.resolutionType === 'Replacement' && c.replacementStatus === 'Approved' &&
              c.warehouseReturnStatus === 'Posted' && c.warehouseReturnReceivedQuantity === 0 && !c.zeroCollectionWaived &&
              c.warehouseReturnVersion != null && hasOperation(user, 'api:WarehouseDocuments.ResolveZeroCollection') &&
              <div className="stack">
                <p>Kho đã ghi nhận thu hồi 0 thùng.</p>
                <label>Phương án xử lý <select value={zeroDecision}
                  onChange={event => setZeroDecision(event.target.value as typeof zeroDecision)}>
                  <option value="Retry">Hẹn thu hồi lại</option>
                  {user?.role === 'Admin' && <><option value="Close">Đóng hồ sơ</option><option value="Waive">Miễn thu hồi và cho phép đổi</option></>}
                </select></label>
                <label>Lý do <Input maxLength={350} value={zeroReason} onChange={event => setZeroReason(event.target.value)} /></label>
                {zeroDecision === 'Retry' && <label>Lịch hẹn <Input type="datetime-local" value={collectionDate} onChange={event => setCollectionDate(event.target.value)} /></label>}
                {zeroDecision === 'Waive' && <label>Bằng chứng <Input maxLength={500} value={zeroEvidence} onChange={event => setZeroEvidence(event.target.value)} /></label>}
                <Button loading={resolveZero.isPending} disabled={!zeroReason.trim() ||
                  (zeroDecision === 'Retry' && !collectionDate) ||
                  (zeroDecision === 'Waive' && !zeroEvidence.trim())}
                  onClick={() => resolveZero.mutate({
                    id: c.warehouseReturnId!, version: c.warehouseReturnVersion!, decision: zeroDecision, reason: zeroReason,
                    retryAt: zeroDecision === 'Retry' ? new Date(collectionDate).toISOString() : undefined,
                    evidence: zeroDecision === 'Waive' ? zeroEvidence : undefined,
                  }, { onSuccess: () => { setZeroReason(''); setZeroEvidence(''); setCollectionDate(''); } })}
                >Xác nhận phương án</Button>
              </div>}
            <PickupPhoto key={c.warehouseReturnId} receiptId={c.warehouseReturnId}
              canRead={hasOperation(user, 'api:WarehouseDocuments.CollectionPhoto')}
              collected={c.warehouseReturnStatus === 'Collected'}
              version={['Open', 'Collected'].includes(c.warehouseReturnStatus ?? '') && hasOperation(user, 'api:WarehouseDocuments.CollectReturn')
                ? c.warehouseReturnVersion ?? undefined : undefined} />
          </Card>}
          {c.documents && c.documents.length > 0 && <Card title="Phiếu trả hàng / thu hồi">
            {c.documents.map(d => <div key={d.id} style={{padding:'10px 0',borderBottom:'1px solid var(--border)'}}>
              <b>{d.kind === 'ReturnOrder' ? 'Phiếu trả hàng' : 'Phiếu thu hồi'} · {d.code}</b>
              <div>{d.status === 'Pending' ? (c.warehouseReceiptRequired ? 'Chờ kho xác nhận' : 'Chờ xác nhận xử lý') : d.status === 'Waived' ? 'Quản trị viên miễn xử lý hàng' : 'Đã xác nhận xử lý'} · Duyệt {d.approvedQuantity} thùng · Thực tế {d.actualQuantity ?? '—'}</div>
              {d.note && <div>{d.note}</div>}{d.evidenceReference && <div>Bằng chứng: {d.evidenceReference}</div>}
              {d.completedAt && <div>{formatDateTime(d.completedAt)}</div>}
            </div>)}
          </Card>}
          {!c.warehouseReturnId && !c.documents?.length && <Card title="Thu hồi và nhập trả">
            <p>Chưa có thông tin phiếu nhập trả hoặc chứng từ thu hồi để hiển thị.</p>
          </Card>}
          </section>
          <section role="tabpanel" aria-label="Giao bù / đổi" className="stack"
            hidden={tab !== 'replacement'} style={tab !== 'replacement' ? { display: 'none' } : undefined}>
          {c.resolutionType === 'Replacement' && <Card title="Giao bù hoặc đổi hàng">
            <p>{c.replacementStatus === 'Cancelled' ? 'Đã đóng hồ sơ, dừng đổi hàng' : c.replacementStatus === 'Received' ? 'Đã nhận hàng thay thế' : c.replacementStatus === 'Shipped' ? 'Đang giao hàng thay thế' : c.replacementStatus === 'Preparing' ? 'Đã soạn hàng, chờ điều phối' : c.warehouseReturnStatus === 'AwaitingSupplement' ? 'Chờ thu hồi đủ hoặc chốt thu hồi. Chưa thể soạn hàng đổi.' : !c.physicalHandlingCompleted ? 'Chờ kho xử lý hàng trả' : 'Chờ kho soạn hàng thay thế'}</p>
            {c.replacementShipmentId && hasScreen(user, 'readiness') &&
              <Button onClick={() => navigate(`/readiness?transport=replacement&replacementShipment=${encodeURIComponent(c.replacementShipmentId!)}`)}>
                Xem phiếu giao hàng thay thế
              </Button>}
          </Card>}
          {c.resolutionType !== 'Replacement' && <Card title="Giao bù hoặc đổi hàng">
            <p>Chưa có thông tin giao bù hoặc đổi hàng để hiển thị.</p>
          </Card>}
          </section>
          <section role="tabpanel" aria-label="Tài chính" className="stack"
            hidden={tab !== 'finance'} style={tab !== 'finance' ? { display: 'none' } : undefined}>
          <Card title="Thông tin tài chính">
            <Fields cols={2} items={[
              { label: 'Phương án được duyệt', value: c.origin === 'POD' ? 'Xử lý hàng chưa tính tiền' : c.resolutionType === 'Replacement' ? (c.issueType === 'Shortage' ? 'Giao bù' : 'Đổi hàng') : c.approvedSettlementMethod ? settlementLabel(c.approvedSettlementMethod) : 'Chưa duyệt' },
              { label: 'Giá trị điều chỉnh dự kiến', value: c.origin === 'POD' ? 'Không điều chỉnh tiền lần nữa' : `${c.adjustmentAmount.toLocaleString('vi-VN')} VND` },
            ]} />
            {!c.financialAdjustmentApplied && <p>Chưa có kết quả chốt tài chính để hiển thị.</p>}
          </Card>
          {c.financialAdjustmentApplied && c.origin === 'POD' && <Callout tone="ok">Đã chốt xử lý phần hàng chưa tính tiền; không giảm nghĩa vụ hoặc hoàn tiền lần nữa.</Callout>}
          {c.origin !== 'POD' && c.financialAdjustmentApplied && (c.debtOffsetAmount ?? 0) + (c.refundAmount ?? 0) !== c.adjustmentAmount && <Callout tone="ok">Lịch sử cũ đã điều chỉnh nghĩa vụ thanh toán. Xem công nợ và danh sách phiếu hoàn để đối soát chi tiết. {mayRefund && <a href="/refunds">Xem hoàn tiền</a>}</Callout>}
          {c.origin !== 'POD' && c.financialAdjustmentApplied && (c.debtOffsetAmount ?? 0) + (c.refundAmount ?? 0) === c.adjustmentAmount && (
            <Callout tone="ok">
              <b>Đã chốt tài chính:</b> giảm nghĩa vụ {c.adjustmentAmount.toLocaleString('vi-VN')}đ;
              cấn trừ nợ {(c.debtOffsetAmount ?? 0).toLocaleString('vi-VN')}đ;
              phiếu hoàn {(c.refundAmount ?? 0).toLocaleString('vi-VN')}đ{c.refundId && ` · ${complaintRefundStatus(c.refundStatus)}`}.
              {mayRefund && c.refundId && <> · <a href="/refunds" onClick={(e) => { e.preventDefault(); navigate('/refunds'); }}>Xem phiếu hoàn tiền đã tạo</a></>}
            </Callout>
          )}
          </section>
          <ResolveDialog code={resolving ? c.code : null} onClose={() => setResolving(false)} />
          {closing && c.warehouseReturnStatus === 'AwaitingSupplement' && <CloseCollectionDialog onClose={() => setClosing(false)}
            receipt={{ id: c.warehouseReturnId!, code: c.warehouseReturnCode ?? '', version: c.warehouseReturnVersion!,
              expectedQuantity: c.approvedQuantity ?? 0, receivedQuantity: c.warehouseReturnReceivedQuantity ?? 0 }}
            settlement={{ replacement: c.resolutionType === 'Replacement', unbilled: c.approvedSettlementMethod === 'None', amount: c.adjustmentAmount }} />}
          {handling && <CompleteHandlingDialog claim={c} onClose={() => setHandling(false)} />}
        </>
      )}
    </QueryState>
  );
}
