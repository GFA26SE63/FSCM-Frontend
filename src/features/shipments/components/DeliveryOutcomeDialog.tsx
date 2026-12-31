import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Callout, Input, Modal, TextArea } from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { warehouseReturnsApi } from '@/features/warehouse-work/returns';
import { shipmentsApi } from '../api';
import type { Shipment } from '../types';

const codes = (value: string) => value.trim().split(/[\s,;]+/).filter(Boolean);

export function DeliveryOutcomeDialog({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const [attemptId] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [accepted, setAccepted] = useState('');
  const [onVehicle, setOnVehicle] = useState('');
  const [missing, setMissing] = useState('');
  const [remainingOnVehicle, setRemainingOnVehicle] = useState(false);
  const record = useApiMutation(shipmentsApi.recordOutcome, { success: 'Đã ghi nhận kết quả giao hàng.' });

  return <Modal open title="Ghi nhận giao không thành công" onClose={onClose}
    footer={<><Button onClick={onClose} disabled={record.isPending}>Hủy</Button><Button
      variant="primary" type="submit" form="delivery-outcome-form"
      loading={record.isPending} disabled={!reason.trim() || !evidence.trim()}>Lưu kết quả</Button></>}>
    <form id="delivery-outcome-form" className="stack" onSubmit={async event => {
      event.preventDefault();
      try {
        await record.mutateAsync({
          shipment, attemptId, reason: reason.trim(), evidence: evidence.trim(),
          acceptedQrCodes: codes(accepted), onVehicleQrCodes: remainingOnVehicle ? [] : codes(onVehicle),
          missingQrCodes: codes(missing), remainingOnVehicle,
        });
        onClose();
      } catch { /* The mutation reports the server error. */ }
    }}>
      <p>{shipment.shipmentCode} · {shipment.totalQuantity} thùng</p>
      <label>Lý do <Input value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required /></label>
      <label>Bằng chứng hoặc mã biên bản <Input value={evidence} onChange={event => setEvidence(event.target.value)} maxLength={2000} required /></label>
      <label>Tem thùng retailer giữ <TextArea rows={2} value={accepted} onChange={event => setAccepted(event.target.value)} /></label>
      <label>Tem thùng thất lạc <TextArea rows={2} value={missing} onChange={event => setMissing(event.target.value)} /></label>
      <label><input type="checkbox" checked={remainingOnVehicle} onChange={event => setRemainingOnVehicle(event.target.checked)} />
        Tất cả thùng còn lại đang trên xe
      </label>
      {!remainingOnVehicle && <label>Tem thùng còn trên xe <TextArea rows={2} value={onVehicle} onChange={event => setOnVehicle(event.target.value)} /></label>}
      <Callout tone="info">Nhập mỗi mã tem một dòng. Với trường hợp từ chối toàn bộ, xác nhận các thùng còn trên xe.</Callout>
    </form>
  </Modal>;
}

export function DeliveryRetryDialog({ shipmentId, onClose }: { shipmentId: string; onClose: () => void }) {
  const { user } = useAuth();
  const openReturn = useApiMutation(() => warehouseReturnsApi.open('Delivery', shipmentId),
    { success: row => `Phiếu hàng về ${row.code} đã có trong Nhập kho.` });
  const reportLoss = useApiMutation(warehouseReturnsApi.reportDeliveryLoss, { success: 'Đã lập biên bản thất lạc.' });
  const confirmLoss = useApiMutation(warehouseReturnsApi.confirmDeliveryLoss, { success: 'Đã chốt thất lạc và giải phóng xe.' });
  const closeUndelivered = useApiMutation(warehouseReturnsApi.closeUndelivered, { success: 'Đã chốt phần ngừng giao và đối soát.' });
  const query = useQuery({ queryKey: ['shipments', 'detail', shipmentId], queryFn: () => shipmentsApi.detail(shipmentId) });
  const retry = useApiMutation(shipmentsApi.deliveryRetry, { success: 'Đã cập nhật lần giao lại.' });
  const [date, setDate] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [lossReason, setLossReason] = useState('');
  const [lossEvidence, setLossEvidence] = useState('');
  const [vehicleEmpty, setVehicleEmpty] = useState(false);
  const shipment = query.data;
  const outcome = shipment?.deliveryOutcome;
  const document = shipment?.warehouseReturn;
  const warehouseReturn = document?.sourceKind === 'DeliveryLoss' ? null : document;
  const loss = shipment?.lossDocument ?? (document?.sourceKind === 'DeliveryLoss' ? document : null);
  const returned = !outcome?.onVehicleQuantity || warehouseReturn?.status === 'Posted';
  const accountedFor = returned && (!outcome?.missingQuantity || loss?.status === 'Posted');
  const canRetry = shipment?.status === 'Exception' && !document && outcome && outcome.onVehicleQuantity > 0 &&
    outcome.onVehicleQuantity === shipment.totalQuantity - (shipment.receivedQuantity ?? 0);
  const canReportLoss = shipment?.status === 'Exception' && !loss && (outcome?.missingQuantity ?? 0) > 0 &&
    hasOperation(user, 'api:WarehouseDocuments.ReportDeliveryLoss');
  const planned = outcome?.scheduledRetryAt ? new Date(outcome.scheduledRetryAt) : null;
  const [now, setNow] = useState(Date.now);
  const plannedAt = planned?.getTime();
  useEffect(() => {
    if (plannedAt == null || plannedAt <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(plannedAt - now, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [plannedAt, now]);
  const update = async (scheduledRetryAt?: string) => {
    if (!shipment) return;
    try {
      await retry.mutateAsync({ shipment, scheduledRetryAt });
      onClose();
    } catch { /* The mutation reports the server error. */ }
  };
  return <Modal open title="Xử lý phần giao còn lại" onClose={onClose}
    footer={<Button onClick={onClose} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>}>
    {query.isPending && <p>Đang tải kết quả giao hàng…</p>}
    {query.isError && <Callout tone="danger">{errorMessage(query.error)}</Callout>}
    {shipment && outcome &&
      <p>Đã nhận {shipment.receivedQuantity ?? 0} · Trên xe {outcome.onVehicleQuantity} · Thất lạc {outcome.missingQuantity} thùng</p>}
    {!warehouseReturn && outcome && outcome.onVehicleQuantity > 0 && hasOperation(user, 'api:WarehouseDocuments.OpenReturn') &&
      <Button loading={openReturn.isPending} onClick={() => openReturn.mutate()}>Mở phiếu hàng về kho</Button>}
    {shipment && canReportLoss && <div className="stack">
      <label>Lý do thất lạc <Input maxLength={350} value={lossReason} onChange={event => setLossReason(event.target.value)} /></label>
      <label>Bằng chứng hoặc mã biên bản <Input maxLength={500} value={lossEvidence} onChange={event => setLossEvidence(event.target.value)} /></label>
      <Button loading={reportLoss.isPending} disabled={!lossReason.trim() || !lossEvidence.trim()} onClick={() =>
        reportLoss.mutate({ id: shipment.id, version: shipment.version, reason: lossReason, evidence: lossEvidence })
      }>Lập biên bản thất lạc</Button>
    </div>}
    {loss && <p>{loss.code} · {loss.status === 'Posted' ? 'Đã chốt thất lạc, đã giải phóng xe' : 'Chờ quản trị viên xác nhận'}</p>}
    {shipment?.lossReport && <div>
      <p>Lý do · {shipment.lossReport.reason}</p>
      <p>Bằng chứng · {shipment.lossReport.evidence}</p>
      <details><summary>Tem thất lạc ({shipment.lossReport.qrCodes.length})</summary>
        <ul>{shipment.lossReport.qrCodes.map(code => <li key={code}>{code}</li>)}</ul>
      </details>
    </div>}
    {loss?.status === 'Pending' && !returned && <Callout tone="warn">Kho cần ghi sổ hàng còn trên xe trước khi xác nhận xe đã trống.</Callout>}
    {loss?.status === 'Pending' && returned && hasOperation(user, 'api:WarehouseDocuments.ConfirmDeliveryLoss') &&
      <div className="stack">
        <label><input type="checkbox" checked={vehicleEmpty} onChange={event => setVehicleEmpty(event.target.checked)} /> Đã kiểm tra xe hết hàng phải bàn giao</label>
        <Button loading={confirmLoss.isPending} disabled={!vehicleEmpty} onClick={() =>
          confirmLoss.mutate({ id: loss.id, version: loss.version, vehicleEmpty })
        }>Xác nhận và giải phóng xe</Button>
      </div>}
    {shipment?.redeliveryRemainingQuantity != null && shipment.redeliveryRemainingQuantity > 0 && !shipment.redeliveryActive &&
      <p>Còn {shipment.redeliveryRemainingQuantity} thùng. Kho có thể xuất giao lại trong mục Xuất kho.</p>}
    {shipment?.redeliveryActive && <Callout tone="info">Đang có phiếu giao lại. Chờ chốt chuyến này để xử lý tiếp phần còn thiếu.</Callout>}
    {warehouseReturn && <p>{warehouseReturn.code} · {warehouseReturn.status === 'Posted' ? `Kho đã nhận ${warehouseReturn.receivedQuantity} thùng` : 'Đang chờ kho kiểm đếm'}</p>}
    {document?.status === 'Posted' && accountedFor && shipment?.status === 'Exception' && !shipment.redeliveryActive && !document.settlementAt && hasOperation(user, 'api:WarehouseDocuments.CloseUndeliveredReturn') &&
      <div className="stack">
        <label>Lý do ngừng giao <Input value={closeReason} maxLength={350} onChange={event => setCloseReason(event.target.value)} /></label>
        <Button variant="primary" loading={closeUndelivered.isPending} disabled={!closeReason.trim()} onClick={() =>
          closeUndelivered.mutate({ id: document.id, version: document.version, reason: closeReason }, { onSuccess: onClose })
        }>{shipment.retryOfShipmentId ? 'Chốt phiếu giao lại' : 'Chốt ngừng giao và đối soát'}</Button>
      </div>}
    {shipment && !canRetry && !document && !canReportLoss && outcome?.onVehicleQuantity === 0 && <Callout tone="warn">Cần chốt biên bản thất lạc để tiếp tục xử lý.</Callout>}
    {canRetry && <div className="stack">
      {planned && <p>Đã hẹn {planned.toLocaleString('vi-VN')}</p>}
      <label>Thời gian giao lại <Input type="datetime-local" value={date} onChange={event => setDate(event.target.value)} /></label>
      <Button disabled={!date} loading={retry.isPending} onClick={() => void update(new Date(date).toISOString())}>Lưu lịch giao lại</Button>
      {planned && <Button variant="primary" loading={retry.isPending} disabled={planned.getTime() > now}
        onClick={() => void update()}>Bắt đầu giao lại</Button>}
    </div>}
  </Modal>;
}
