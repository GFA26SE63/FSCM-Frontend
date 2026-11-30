import { useState } from 'react';
import { useNavigate, useParams } from '@/shared/router/compat';
import { Button, Callout, Card, Fields, Input, PageHeader, QueryState, StatusChip, TextArea } from '@/shared/ui';
import { formatDateTime } from '@/shared/lib';
import { useAuth } from '@/shared/auth/AuthContext';
import { can, hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { warehouseReturnsApi } from '@/features/warehouse-work/returns';
import { ShipmentOperations } from '@/features/shipments/components/ShipmentOperations';
import { useComplaint, useComplaintEvidence } from '../hooks';
import { ResolveDialog } from '../components/ResolveDialog';
import { CompleteHandlingDialog } from '../components/CompleteHandlingDialog';
import { complaintRefundStatus, requestTypeLabel, settlementLabel } from '../types';

export function ComplaintDetailPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const query = useComplaint(code);
  const [resolving, setResolving] = useState(false);
  const [handling, setHandling] = useState(false);
  const [pickupEvidence, setPickupEvidence] = useState('');
  const [replacementCodes, setReplacementCodes] = useState('');
  const [zeroDecision, setZeroDecision] = useState<'Retry' | 'Close' | 'Waive'>('Retry');
  const [zeroReason, setZeroReason] = useState('');
  const [zeroEvidence, setZeroEvidence] = useState('');
  const [collectionDate, setCollectionDate] = useState('');
  const { user } = useAuth();
  const mayRefund = can(user, 'refunds.manage');
  const openReturn = useApiMutation((id: string) => warehouseReturnsApi.open('Claim', id),
    { success: row => `Phiếu hàng về ${row.code} đã có trong Nhập kho.` });
  const collectReturn = useApiMutation(warehouseReturnsApi.collect, { success: 'Đã xác nhận lấy hàng.' });
  const issueReplacement = useApiMutation(warehouseReturnsApi.issueReplacement, { success: 'Đã xuất hàng thay thế và tạo phiếu giao.' });
  const resolveZero = useApiMutation(warehouseReturnsApi.resolveZeroCollection, { success: 'Đã lưu phương án xử lý thu hồi 0 thùng.' });
  const evidence = useComplaintEvidence(query.data?.id);
  return (
    <QueryState query={query}>
      {(c) => (
        <>
          <PageHeader back="/complaints" title={`Yêu cầu ${c.code}`} subtitle={`${requestTypeLabel(c.requestType)} · ${c.retailerName}`} chips={<StatusChip domain="complaint" value={c.reviewStatus === 'UnderReview' ? 'UnderReview' : c.status} />} actions={<>
            {c.status === 'Open' && can(user, 'complaints.resolve') && <Button variant="primary" onClick={() => setResolving(true)}>Xử lý</Button>}
            {c.status === 'Approved' && c.resolutionType !== 'Replacement' && c.physicalHandlingCompleted && !c.financialAdjustmentApplied && can(user, 'complaints.decide') && <Button variant="primary" onClick={() => setResolving(true)}>Chốt tài chính</Button>}
            {c.status === 'Approved' && !c.physicalHandlingCompleted && c.warehouseReceiptRequired && !c.warehouseReturnId && hasOperation(user, 'api:WarehouseDocuments.OpenReturn') &&
              <Button variant="primary" loading={openReturn.isPending} onClick={() => openReturn.mutate(c.id)}>Mở phiếu hàng về</Button>}
            {c.status === 'Approved' && !c.warehouseReceiptRequired && c.documents?.some(d => d.status === 'Pending') && can(user, 'complaints.resolve') && <Button variant="primary" onClick={() => setHandling(true)}>Xác nhận xử lý thực tế</Button>}
          </>} />
          <Card>
            <Fields cols={3} items={[
              { label: 'Đơn hàng', value: <a href={`/orders/${c.salesOrderId}`} onClick={(e) => { e.preventDefault(); navigate(`/orders/${c.salesOrderId}`); }}>{c.orderCode}</a> },
              { label: 'Nhà bán lẻ', value: `${c.retailerName} (${c.retailerCode})` },
              { label: 'Thời gian gửi', value: formatDateTime(c.createdAt) },
            ]} />
          </Card>
          <Card title="Nội dung yêu cầu">
            <Fields cols={3} items={[
              { label: 'Sản phẩm', value: `${c.sku} · ${c.productName}` },
              { label: 'Loại vấn đề', value: c.issueType === 'Return' ? 'Trả hàng' : c.issueType === 'Damaged' ? 'Hàng hỏng' : 'Thiếu hàng' },
              { label: 'Tem hàng', value: c.labelCode ?? '—' },
              { label: 'Loại yêu cầu', value: requestTypeLabel(c.requestType) },
              { label: 'Phương án đề nghị', value: settlementLabel(c.settlementMethod) },
              { label: 'Phương án được duyệt', value: c.resolutionType === 'Replacement' ? (c.issueType === 'Shortage' ? 'Giao bù' : 'Đổi hàng') : c.approvedSettlementMethod ? settlementLabel(c.approvedSettlementMethod) : 'Chưa duyệt' },
              { label: 'Số thùng yêu cầu / được duyệt / thực tế', value: `${c.requestedQuantity ?? c.expectedQuantity - c.actualQuantity} / ${c.approvedQuantity ?? '—'} / ${c.handledQuantity ?? '—'}` },
              { label: 'Số lượng dự kiến', value: c.expectedQuantity },
              ...(c.requestType === 'Complaint' || !c.requestType ? [{ label: 'Số lượng sử dụng được', value: c.actualQuantity }] : []),
              { label: 'Giá trị điều chỉnh dự kiến', value: `${c.adjustmentAmount.toLocaleString('vi-VN')} VND` },
              { label: 'Mô tả', value: c.note ?? '—' },
              { label: 'Bằng chứng', value: c.evidenceUrl ? <a href={c.evidenceUrl} target="_blank" rel="noreferrer">Mở bằng chứng</a> : 'Chưa có' },
            ]} />
          </Card>
          {c.reviewStatus === 'UnderReview' && <Callout tone="warn"><b>Đã yêu cầu bổ sung bằng chứng:</b> {c.evidenceRequestReason ?? '—'}</Callout>}
          {c.status === 'Approved' && !c.physicalHandlingCompleted && <Callout tone="warn">Đã duyệt phương án, đang chờ xử lý hàng thực tế. Chưa điều chỉnh công nợ hoặc tạo phiếu hoàn tiền.</Callout>}
          {c.status === 'Approved' && c.resolutionType !== 'Replacement' && c.physicalHandlingCompleted && !c.financialAdjustmentApplied && <Callout tone="warn">Đã xác nhận xử lý hàng. Hệ thống sẽ đối soát khi đơn đủ điều kiện. Quản trị viên có thể chạy lại bằng nút Chốt tài chính.</Callout>}
          {c.resolutionType === 'Replacement' && <Card title="Giao bù hoặc đổi hàng">
            <p>{c.replacementStatus === 'Cancelled' ? 'Đã đóng hồ sơ, dừng đổi hàng' : c.replacementStatus === 'Received' ? 'Đã nhận hàng thay thế' : c.replacementStatus === 'Shipped' ? 'Đang giao hàng thay thế' : c.replacementStatus === 'Preparing' ? 'Đã xuất kho, chờ điều phối' : 'Chờ xuất hàng thay thế'}</p>
            {c.replacementStatus === 'Approved' && c.physicalHandlingCompleted && ((c.handledQuantity ?? 0) > 0 || c.zeroCollectionWaived) && c.version != null && hasOperation(user, 'api:WarehouseDocuments.IssueReplacement') &&
              <div className="stack"><label>Tem thùng thay thế <TextArea rows={3} value={replacementCodes} onChange={e => setReplacementCodes(e.target.value)} /></label>
                <Button variant="primary" disabled={!replacementCodes.trim()} loading={issueReplacement.isPending} onClick={() =>
                  issueReplacement.mutate({ claimId: c.id, version: c.version!, qrCodes: replacementCodes.trim().split(/[\s,;]+/) }, { onSuccess: () => setReplacementCodes('') })
                }>Xác nhận xuất kho và tạo phiếu giao</Button></div>}
            {c.replacementShipmentId && <ShipmentOperations orderId={c.salesOrderId} shipmentId={c.replacementShipmentId} sort="desc" />}
          </Card>}
          {c.warehouseReturnId && <Card title="Phiếu kho nhận hàng về">
            <p>{c.warehouseReturnCode} · {c.warehouseReturnStatus === 'Posted' ? 'Kho đã ghi sổ' : c.warehouseReturnStatus === 'Collected' ? 'Đã lấy hàng, chờ kho nhận' : 'Chờ lấy hàng hoặc giao tại kho'}</p>
            {c.collectionRetryAt && c.warehouseReturnStatus === 'Open' && <p>Hẹn lấy lại {formatDateTime(c.collectionRetryAt)}</p>}
            {c.zeroCollectionWaived && <Callout tone="info">Kho ghi nhận thu hồi thực tế 0 thùng. Quản trị viên đã duyệt miễn thu hồi để xuất hàng đổi.</Callout>}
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
                  (zeroDecision === 'Retry' && (!collectionDate || new Date(collectionDate).getTime() <= Date.now())) ||
                  (zeroDecision === 'Waive' && !zeroEvidence.trim())}
                  onClick={() => resolveZero.mutate({
                    id: c.warehouseReturnId!, version: c.warehouseReturnVersion!, decision: zeroDecision, reason: zeroReason,
                    retryAt: zeroDecision === 'Retry' ? new Date(collectionDate).toISOString() : undefined,
                    evidence: zeroDecision === 'Waive' ? zeroEvidence : undefined,
                  }, { onSuccess: () => { setZeroReason(''); setZeroEvidence(''); setCollectionDate(''); } })}
                >Xác nhận phương án</Button>
              </div>}
            {c.warehouseReturnStatus === 'Open'  && c.warehouseReturnVersion != null && hasOperation(user, 'api:WarehouseDocuments.CollectReturn') &&
              <div className="row-wrap"><label>Bằng chứng đã lấy hàng <Input value={pickupEvidence} maxLength={500} onChange={event => setPickupEvidence(event.target.value)} /></label>
                <Button disabled={!pickupEvidence.trim()} loading={collectReturn.isPending} onClick={() =>
                  collectReturn.mutate({ id: c.warehouseReturnId!, version: c.warehouseReturnVersion!, evidence: pickupEvidence })
                }>Xác nhận đã lấy hàng</Button></div>}
          </Card>}
          {c.documents && c.documents.length > 0 && <Card title="Phiếu trả hàng / thu hồi">
            {c.documents.map(d => <div key={d.id} style={{padding:'10px 0',borderBottom:'1px solid var(--border)'}}>
              <b>{d.kind === 'ReturnOrder' ? 'Phiếu trả hàng' : 'Phiếu thu hồi'} · {d.code}</b>
              <div>{d.status === 'Pending' ? (c.warehouseReceiptRequired ? 'Chờ kho xác nhận' : 'Chờ xác nhận xử lý') : d.status === 'Waived' ? 'Quản trị viên miễn xử lý hàng' : 'Đã xác nhận xử lý'} · Duyệt {d.approvedQuantity} thùng · Thực tế {d.actualQuantity ?? '—'}</div>
              {d.note && <div>{d.note}</div>}{d.evidenceReference && <div>Bằng chứng: {d.evidenceReference}</div>}
              {d.completedAt && <div>{formatDateTime(d.completedAt)}</div>}
            </div>)}
          </Card>}
          {c.financialAdjustmentApplied && (c.debtOffsetAmount ?? 0) + (c.refundAmount ?? 0) !== c.adjustmentAmount && <Callout tone="ok">Lịch sử cũ đã điều chỉnh nghĩa vụ thanh toán. Xem công nợ và danh sách phiếu hoàn để đối soát chi tiết. {mayRefund && <a href="/refunds">Xem hoàn tiền</a>}</Callout>}
          {c.financialAdjustmentApplied && (c.debtOffsetAmount ?? 0) + (c.refundAmount ?? 0) === c.adjustmentAmount && (
            <Callout tone="ok">
              <b>Đã chốt tài chính:</b> giảm nghĩa vụ {c.adjustmentAmount.toLocaleString('vi-VN')}đ;
              cấn trừ nợ {(c.debtOffsetAmount ?? 0).toLocaleString('vi-VN')}đ;
              phiếu hoàn {(c.refundAmount ?? 0).toLocaleString('vi-VN')}đ{c.refundId && ` · ${complaintRefundStatus(c.refundStatus)}`}.
              {mayRefund && c.refundId && <> · <a href="/refunds" onClick={(e) => { e.preventDefault(); navigate('/refunds'); }}>Xem phiếu hoàn tiền đã tạo</a></>}
            </Callout>
          )}
          {c.status === 'Cancelled' && <Callout tone="neutral">Nhà bán lẻ đã hủy khiếu nại này.</Callout>}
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
          </Card>          {c.status !== 'Open' && <Callout tone={c.status === 'Rejected' ? 'danger' : 'ok'}><b>Kết quả xử lý:</b> {c.response ?? '—'}</Callout>}
          <ResolveDialog code={resolving ? c.code : null} onClose={() => setResolving(false)} />
          {handling && <CompleteHandlingDialog claim={c} onClose={() => setHandling(false)} />}
        </>
      )}
    </QueryState>
  );
}
