import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Callout, Chip, ConfirmDialog, Input, SearchSelect, type Tone } from '@/shared/ui';
import { formatNumber } from '@/shared/lib';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasOperation } from '@/shared/auth/permissions';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { errorMessage } from '@/shared/api/errors';
import { shipmentsApi } from '../api';
import type { DeliveryDriver, DeliveryVehicle, Shipment, ShipmentPartStatus } from '../types';
import type { ShipmentSort } from '../exportList';
import { DeliveryOutcomeDialog, DeliveryRetryDialog } from './DeliveryOutcomeDialog';
import { ReceiptCorrectionDialog } from './ReceiptCorrectionDialog';

const PART_STATUS: Record<ShipmentPartStatus, { tone: Tone; label: string }> = {
  WaitingToPick: { tone: 'info', label: 'Chưa soạn xong' },
  Ready: { tone: 'success', label: 'Sẵn sàng' },
  Issued: { tone: 'warn', label: 'Chờ điều phối' },
  Delivering: { tone: 'warn', label: 'Đang giao hàng' },
  Received: { tone: 'success', label: 'Đã nhận' },
  Exception: { tone: 'danger', label: 'Ngoại lệ' },
  ClosedUndelivered: { tone: 'neutral', label: 'Đã chốt ngừng giao' },
};

export function ShipmentOperations({ orderId, sort, warehouseId, shipmentId }: { orderId: string; sort: ShipmentSort; warehouseId?: string; shipmentId?: string }) {
  const { user } = useAuth();
  const mayDispatch = hasOperation(user, 'api:Shipments.Assign');
  const mayStart = hasOperation(user, 'api:Shipments.Dispatch');
  const mayIssue = hasOperation(user, 'api:Shipments.ConfirmIssue');
  const mayReportOutcome = hasOperation(user, 'api:Shipments.FlagException');
  const shipments = useQuery({
    queryKey: ['shipments', orderId],
    queryFn: () => shipmentsApi.list(orderId),
  });
  const drivers = useQuery({
    queryKey: ['shipments', 'drivers'],
    queryFn: shipmentsApi.drivers,
    enabled: mayDispatch,
  });
  const vehicles = useQuery({
    queryKey: ['shipments', 'vehicles'],
    queryFn: shipmentsApi.vehicles,
    enabled: mayDispatch,
  });
  const busyAssignments = useQuery({ queryKey: ['shipments', 'busy-assignments'], queryFn: shipmentsApi.busyAssignments, enabled: mayDispatch, refetchInterval: 15000 });

  if (shipments.isPending) return <p className="muted small">Đang tải thao tác vận hành…</p>;
  if (shipments.isError) return <Callout tone="danger">Không tải được phiếu giao hàng của đơn.\n{errorMessage(shipments.error)}</Callout>;
  const visibleShipments = (shipments.data ?? []).filter(item =>
    (shipmentId ? item.id === shipmentId : !item.replacementCaseId) && (!warehouseId || item.warehouseId === warehouseId));
  if (!visibleShipments.length) return <p className="muted small">Chưa có phiếu giao hàng được tạo cho đơn này.</p>;

  return (
    <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
      {mayDispatch && (drivers.isPending || vehicles.isPending || busyAssignments.isPending) && <p className="muted small">Đang kiểm tra tài xế, xe và chuyến đang hoạt động…</p>}
      {mayDispatch && (drivers.isError || vehicles.isError || busyAssignments.isError) && <Callout tone="danger">
        Không tải đầy đủ tài xế, xe hoặc trạng thái chuyến đang hoạt động.\n{errorMessage(drivers.error ?? vehicles.error ?? busyAssignments.error)} <Button size="sm" onClick={() => { void drivers.refetch(); void vehicles.refetch(); void busyAssignments.refetch(); }}>Thử lại</Button>
      </Callout>}
      {[...visibleShipments].sort((a, b) => (sort === 'asc' ? 1 : -1) * a.shipmentCode.localeCompare(b.shipmentCode, 'vi', { numeric: true })).map((shipment) => (
        <ShipmentActionRow
          key={shipment.id}
          shipment={shipment}
          mayDispatch={mayDispatch}
          mayStartDelivery={mayStart}
          mayIssue={mayIssue}
          mayReportOutcome={mayReportOutcome}
          drivers={drivers.data ?? []}
          vehicles={vehicles.data ?? []}
          busyDriverIds={busyAssignments.data?.busyDriverIds ?? new Set<string>()}
          busyVehicleIds={busyAssignments.data?.busyVehicleIds ?? new Set<string>()}
          // Do not offer the first active vehicle before the active-delivery /
          // transfer query has finished. That short race used to send a busy
          // resource to the command endpoint and produce a 409 conflict.
          assignmentLoaded={drivers.isSuccess && vehicles.isSuccess && busyAssignments.isSuccess}
        />
      ))}
    </div>
  );
}

export function ShipmentActionRow({
  shipment,
  mayDispatch,
  mayStartDelivery = mayDispatch,
  mayIssue = false,
  mayReportOutcome = false,
  drivers,
  vehicles,
  assignmentLoaded = true,
  busyDriverIds = new Set<string>(),
  busyVehicleIds = new Set<string>(),
}: {
  shipment: Shipment;
  mayDispatch: boolean;
  mayStartDelivery?: boolean;
  mayIssue?: boolean;
  mayReportOutcome?: boolean;
  drivers: DeliveryDriver[];
  vehicles: DeliveryVehicle[];
  assignmentLoaded?: boolean;
  busyDriverIds?: Set<string>;
  busyVehicleIds?: Set<string>;
}) {
  const warehouseDrivers = drivers.filter((item) => item.isActive && item.warehouseId === shipment.warehouseId && (!busyDriverIds.has(item.id) || item.id === shipment.driverId));
  const warehouseVehicles = vehicles.filter((item) => item.isActive && item.warehouseId === shipment.warehouseId && item.capacity >= shipment.totalQuantity && (!busyVehicleIds.has(item.id) || item.id === shipment.vehicleId));
  const [driverId, setDriverId] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [pendingAssignment, setPendingAssignment] = useState<{
    shipment: Shipment; driver: DeliveryDriver | null; vehicle: DeliveryVehicle | null;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [startAfterAssign, setStartAfterAssign] = useState(false);
  const [reasonError, setReasonError] = useState(false);
  const [showOutcome, setShowOutcome] = useState(false);
  const [showRetry, setShowRetry] = useState(false);
  const [showCorrection, setShowCorrection] = useState(false);
  const { user } = useAuth();
  const selectedDriver = driverId === null
    ? warehouseDrivers.find(item => item.id === shipment.driverId) ?? warehouseDrivers[0]
    : warehouseDrivers.find(item => item.id === driverId);
  const selectedVehicle = vehicleId === null
    ? warehouseVehicles.find(item => item.id === shipment.vehicleId) ?? warehouseVehicles[0]
    : warehouseVehicles.find(item => item.id === vehicleId);
  const issue = useApiMutation(shipmentsApi.issue, { success: 'Đã xác nhận phiếu giao hàng rời kho; tồn thực tế đã được trừ.' });
  const assign = useApiMutation(async ({ startDelivery, ...input }: Parameters<typeof shipmentsApi.assign>[0] & { startDelivery?: boolean }) => {
    const assigned = await shipmentsApi.assign(input);
    return startDelivery && mayStartDelivery && assigned.status === 'Issued' ? shipmentsApi.dispatch(assigned) : assigned;
  }, { success: result => result.status === 'Delivering' ? 'Đã bắt đầu giao.' : 'Đã cập nhật phân công xe và tài xế.' });
  const dispatch = useApiMutation(shipmentsApi.dispatch, { success: 'Phiếu giao hàng đã bắt đầu giao; tem đã chuyển InTransit.' });

  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="row-wrap" style={{ gap: 10, alignItems: 'center' }}>
        <strong>{shipment.shipmentCode} · {shipment.warehouseCode}{shipment.retryOfShipmentId && ' · Giao lại từ kho'}</strong>
        <Chip tone={PART_STATUS[shipment.status]?.tone ?? 'neutral'}>
          {PART_STATUS[shipment.status]?.label ?? shipment.status}
        </Chip>
        {shipment.driverName && <span>{shipment.driverName} · {shipment.plateNumber}</span>}
      </div>
      {hasOperation(user, 'api:Shipments.CorrectReceipt') && shipment.receivedAt &&
        (shipment.status === 'Received' || shipment.status === 'Exception') && !shipment.retryOfShipmentId &&
        !shipment.replacementCaseId &&
        <Button size="sm" onClick={() => setShowCorrection(true)}>Điều chỉnh biên nhận</Button>}
      {showCorrection && <ReceiptCorrectionDialog shipmentId={shipment.id} onClose={() => setShowCorrection(false)} />}

      {mayIssue && shipment.status === 'Ready' && (
        <Button
          size="sm"
          variant="primary"
          loading={issue.isPending}
          onClick={() => issue.mutate(shipment)}
          style={{ marginTop: 8 }}
        >
          Xác nhận xuất kho
        </Button>
      )}


      {(shipment.status === 'Ready' || shipment.status === 'Issued') && mayDispatch && (
        <div className="stack shipment-assignment-controls">
          <label className="lbl">Tài xế
            <SearchSelect value={selectedDriver?.id ?? ''} retainSelection inlineOptions
              disabled={!assignmentLoaded || assign.isPending || dispatch.isPending}
              ariaLabel={`Tài xế cho ${shipment.shipmentCode}`}
              onChange={setDriverId}
              placeholder="Tìm theo tên hoặc mã tài xế…"
              options={[{ value: '', label: 'Chọn tài xế' }, ...warehouseDrivers.map(item => ({
                value: item.id, label: `${item.code} · ${item.fullName}`,
              }))]} />
          </label>
          <label className="lbl">Xe
            <SearchSelect value={selectedVehicle?.id ?? ''} retainSelection inlineOptions
              disabled={!assignmentLoaded || assign.isPending || dispatch.isPending}
              ariaLabel={`Xe cho ${shipment.shipmentCode}`}
              onChange={setVehicleId}
              placeholder="Tìm theo biển số hoặc loại xe…"
              options={[{ value: '', label: 'Chọn xe' }, ...warehouseVehicles.map(item => ({
                value: item.id, label: [item.plateNumber, `${formatNumber(item.capacity)} thùng`, item.vehicleType].filter(Boolean).join(' · '),
              }))]} />
          </label>
          {assignmentLoaded && warehouseVehicles.length === 0 && <span className="muted small">Kho chưa có xe đang hoạt động đủ tải cho {formatNumber(shipment.totalQuantity)} thùng.</span>}
          <div className="row-wrap">
            <Button
              size="sm"
              variant="primary"
              loading={assign.isPending}
              disabled={!assignmentLoaded || !selectedDriver || !selectedVehicle || dispatch.isPending}
              onClick={() => {
                if (selectedDriver && selectedVehicle) {
                  setReason('');
                  setReasonError(false);
                  setStartAfterAssign(false);
                  setPendingAssignment({ shipment, driver: selectedDriver, vehicle: selectedVehicle });
                }
              }}
            >
              {shipment.driverId && shipment.vehicleId ? 'Cập nhật xe & tài xế' : 'Gán xe & tài xế'}
            </Button>
            {shipment.driverId && shipment.vehicleId && <Button size="sm" disabled={assign.isPending || dispatch.isPending} onClick={() => {
              setReason('');
              setReasonError(false);
              setPendingAssignment({ shipment, driver: null, vehicle: null });
            }}>Bỏ phân công</Button>}
          </div>
        </div>
      )}

      {pendingAssignment && <ConfirmDialog
        open
        title={pendingAssignment.driver ? 'Xác nhận gán xe và tài xế' : 'Bỏ phân công xe và tài xế'}
        confirmLabel="Xác nhận"
        onClose={() => setPendingAssignment(null)}
        onConfirm={async () => {
          if (pendingAssignment.shipment.driverId && !reason.trim() &&
              (pendingAssignment.driver?.id !== pendingAssignment.shipment.driverId || pendingAssignment.vehicle?.id !== pendingAssignment.shipment.vehicleId)) {
            setReasonError(true);
            return;
          }
          try {
            await assign.mutateAsync({
              shipment: pendingAssignment.shipment,
              driverId: pendingAssignment.driver?.id ?? null,
              vehicleId: pendingAssignment.vehicle?.id ?? null,
              startDelivery: startAfterAssign && !!pendingAssignment.driver,
              ...(reason.trim() ? { reason: reason.trim() } : {}),
            });
            setPendingAssignment(null);
          } catch { /* The mutation displays the server error; keep the selection for review. */ }
        }}
        message={<div className="stack">
          <dl className="table-detail-fields">
            <div><dt>Phiếu giao hàng</dt><dd>{pendingAssignment.shipment.shipmentCode}</dd></div>
            <div><dt>Kho xuất</dt><dd>{pendingAssignment.shipment.warehouseCode}</dd></div>
            {pendingAssignment.driver && <div><dt>Tài xế</dt><dd>{pendingAssignment.driver.code} · {pendingAssignment.driver.fullName}</dd></div>}
            {pendingAssignment.vehicle && <div><dt>Xe</dt><dd>{pendingAssignment.vehicle.plateNumber} · {formatNumber(pendingAssignment.vehicle.capacity)} thùng</dd></div>}
            <div><dt>Số lượng giao</dt><dd>{formatNumber(pendingAssignment.shipment.totalQuantity)} thùng</dd></div>
          </dl>
          {mayStartDelivery && pendingAssignment.driver && pendingAssignment.shipment.status === 'Issued' &&
            <label><input type="checkbox" checked={startAfterAssign}
              onChange={event => setStartAfterAssign(event.target.checked)} /> Bắt đầu giao ngay sau khi phân công</label>}
          {pendingAssignment.shipment.driverId && <label>Lý do đổi hoặc bỏ phân công
            <Input value={reason} maxLength={500} onChange={event => { setReason(event.target.value); setReasonError(false); }} />
          </label>}
          {reasonError && <Callout tone="danger">Nhập lý do trước khi xác nhận.</Callout>}
        </div>}
      />}

      {shipment.status === 'Issued' && mayStartDelivery && shipment.driverId && shipment.vehicleId && (
        <Button
          size="sm"
          variant="primary"
          loading={dispatch.isPending}
          disabled={assign.isPending}
          onClick={() => dispatch.mutate(shipment)}
          style={{ marginTop: 8 }}
        >
          Bắt đầu giao
        </Button>
      )}
      {shipment.status === 'Delivering' && mayReportOutcome && (
        <Button size="sm" onClick={() => setShowOutcome(true)} style={{ marginTop: 8 }}>Ghi nhận giao không thành công</Button>
      )}
      {shipment.status === 'Exception' && mayReportOutcome && shipment.exceptionReason &&
        <p className="muted small">{shipment.exceptionReason}</p>}
      {shipment.status === 'Exception' && shipment.dispatchedAt && !shipment.receivedAt && mayStartDelivery &&
        <Button size="sm" onClick={() => setShowRetry(true)}>Xem xử lý giao lại</Button>}
      {showOutcome && <DeliveryOutcomeDialog shipment={shipment} onClose={() => setShowOutcome(false)} />}
      {showRetry && <DeliveryRetryDialog shipmentId={shipment.id} onClose={() => setShowRetry(false)} />}
    </div>
  );
}
