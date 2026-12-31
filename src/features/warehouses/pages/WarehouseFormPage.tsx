import { can } from '@/shared/auth/permissions';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from '@/shared/router/compat';
import { useAuth } from '@/shared/auth/AuthContext';
import { toApiError } from '@/shared/api/errors';
import {
  Button,
  Callout,
  Card,
  DataTable,
  FormField,
  Input,
  Modal,
  PageHeader,
  QueryState,
  Select,
  useToast,
} from '@/shared/ui';
import {
  useCreateWarehouse,
  useRegions,
  useRetailerMapPoints,
  useUpdateWarehouse,
  useWarehouse,
  useWarehouseKeepers,
  useSyncWarehouseKeepers,
  useWarehouses,
} from '../hooks';
import type { Warehouse, WarehouseInput } from '../types';
import { createLatestGuard, forwardGeocode, isValidCoordinate, reverseGeocode } from '../lib/geocoding';
import { postMapPoint, useMapPickMessages } from '@/shared/lib/useMapPick';
import { buildWarehouseMapDoc } from '../components/warehouseMap';

const defaultForm: WarehouseInput = {
  code: '',
  name: '',
  regionId: '',
  address: '',
  lat: 10.8891,
  lng: 106.5912,
  type: 'Regional',
  keeperId: null,
  keeperName: null,
  keeperIds: [],
  capacityPallets: 280,
  minStock: 40,
  status: 'Active',
};

export function WarehouseFormPage() {
  const { code, regionId: routeRegionId } = useParams<{ code?: string; regionId?: string }>();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const queryRegionId = searchParams.get('regionId') || routeRegionId || '';

  const edit = Boolean(code);
  const { user } = useAuth();
  const isAdmin = can(user, 'warehouses.manage');
  const query = useWarehouse(edit ? code! : '', false);

  if (!isAdmin) {
    return <Callout tone="danger">403 — Bạn không có quyền quản lý kho.</Callout>;
  }

  if (edit) {
    return (
      <QueryState query={query}>
        {(wh) => <WarehouseEditor key={wh.code} initialWarehouse={wh} defaultRegionId={queryRegionId} />}
      </QueryState>
    );
  }

  return <WarehouseEditor defaultRegionId={queryRegionId} />;
}

function WarehouseEditor({
  initialWarehouse,
  defaultRegionId = '',
}: {
  initialWarehouse?: Warehouse;
  defaultRegionId?: string;
}) {
  const edit = Boolean(initialWarehouse);
  const navigate = useNavigate();
  const toast = useToast();

  const { data: regions = [] } = useRegions();
  const { data: allWarehouses = [] } = useWarehouses();
  const { data: keepers = [] } = useWarehouseKeepers(true);
  const { data: retailers = [] } = useRetailerMapPoints(true);

  const initialRegionId = initialWarehouse?.regionId || defaultRegionId || '';
  const [savedWarehouse, setSavedWarehouse] = useState(initialWarehouse);

  const [form, setForm] = useState<WarehouseInput>(() => {
    if (initialWarehouse) {
      return {
        code: initialWarehouse.code,
        name: initialWarehouse.name,
        regionId: initialRegionId,
        address: initialWarehouse.address,
        lat: initialWarehouse.lat,
        lng: initialWarehouse.lng,
        type: initialWarehouse.type || 'Regional',
        keeperId: initialWarehouse.keeperId ?? null,
        keeperName: initialWarehouse.keeperName ?? null,
        keeperIds: initialWarehouse.keeperIds?.length ? initialWarehouse.keeperIds : initialWarehouse.keeperId ? [initialWarehouse.keeperId] : [],
        capacityPallets: initialWarehouse.capacityPallets || 280,
        minStock: initialWarehouse.minStock ?? 30,
        status: initialWarehouse.status || 'Active',
      };
    }
    return {
      ...defaultForm,
      regionId: initialRegionId,
    };
  });

  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);
  const [geocodeError, setGeocodeError] = useState<string | null>(null);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const mapIframeRef = useRef<HTMLIFrameElement | null>(null);
  const modalMapIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [reverseGuard] = useState(createLatestGuard);

  const create = useCreateWarehouse();
  const update = useUpdateWarehouse();
  const assign = useSyncWarehouseKeepers();

  // Coordinate picked on Map -> update lat/lng coordinates and auto reverse-geocode address
  const handleCoordPicked = useCallback(async (pickedLat: number, pickedLng: number) => {
    const lat = Math.round(pickedLat * 10000) / 10000;
    const lng = Math.round(pickedLng * 10000) / 10000;

    // 1. Immediately update lat/lng so coordinates are never lost
    setForm((prev) => ({ ...prev, lat, lng }));
    postMapPoint([mapIframeRef, modalMapIframeRef], lat, lng);
    setErrors((prev) => {
      if (!prev.lat && !prev.lng) return prev;
      const next = { ...prev };
      delete next.lat;
      delete next.lng;
      return next;
    });

    // 2. Reverse-geocode to address (chỉ áp dụng kết quả của lần chọn mới nhất)
    const requestId = reverseGuard.next();
    setReverseGeocoding(true);
    setGeocodeError(null);
    try {
      const resolvedAddress = await reverseGeocode(lat, lng);
      if (!reverseGuard.isLatest(requestId)) return;
      if (resolvedAddress && resolvedAddress.trim()) {
        setForm((prev) => ({ ...prev, address: resolvedAddress.trim() }));
        setErrors((prev) => {
          if (!prev.address) return prev;
          const next = { ...prev };
          delete next.address;
          return next;
        });
        toast.show(`Đã chọn tọa độ [${lat}, ${lng}] và cập nhật địa chỉ.`);
      } else {
        toast.show(`Đã chọn tọa độ [${lat}, ${lng}]. Vui lòng nhập địa chỉ cụ thể.`);
      }
    } catch {
      if (!reverseGuard.isLatest(requestId)) return;
      toast.show(`Đã chọn tọa độ [${lat}, ${lng}]. Không thể lấy địa chỉ tự động, bạn có thể nhập thủ công.`);
    } finally {
      if (reverseGuard.isLatest(requestId)) setReverseGeocoding(false);
    }
  }, [toast, reverseGuard]);

  // Chỉ nhận tọa độ từ hai bản đồ của form này (bản đồ nhúng và bản đồ phóng to)
  useMapPickMessages([mapIframeRef, modalMapIframeRef], handleCoordPicked);

  // Address geocode -> executed ONLY when user explicitly clicks "Định vị" button
  const handleGeocodeFromAddress = async () => {
    const addr = form.address.trim();
    if (!addr) {
      setGeocodeError('Vui lòng nhập địa chỉ trước khi định vị.');
      return;
    }
    setGeocoding(true);
    setGeocodeError(null);
    try {
      const coords = await forwardGeocode(addr);
      if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
        reverseGuard.next(); // bỏ kết quả định vị ngược còn chờ của lần chọn trước
        setReverseGeocoding(false);
        setForm((prev) => ({ ...prev, lat: coords.lat, lng: coords.lng }));
        // Move pin & circle on map iframe without reloading the iframe
        postMapPoint([mapIframeRef, modalMapIframeRef], coords.lat, coords.lng);
        toast.show(`Đã định vị tọa độ: [${coords.lat}, ${coords.lng}]`);
      } else {
        setGeocodeError('Không tìm thấy tọa độ cho địa chỉ này trên Vietmap. Bạn có thể chọn trực tiếp trên bản đồ.');
        toast.error('Không tìm thấy tọa độ phù hợp cho địa chỉ đã nhập.');
      }
    } catch (err) {
      setGeocodeError('Lỗi kết nối khi định vị địa chỉ.');
      toast.error(err);
    } finally {
      setGeocoding(false);
    }
  };

  const set = <K extends keyof WarehouseInput>(field: K, value: WarehouseInput[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // Stable initial coordinate anchor so map iframe does NOT reload when user edits fields
  const initialCoords = useMemo<[number, number] | null>(() => {
    const lat = initialWarehouse?.lat || form.lat;
    const lng = initialWarehouse?.lng || form.lng;
    return isValidCoordinate(lat, lng) ? [Number(lat), Number(lng)] : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mapSrcDoc = useMemo(() => {
    const otherWh = allWarehouses
      .filter((w) => !edit || w.code.toUpperCase() !== (initialWarehouse?.code ?? '').toUpperCase())
      .map((w) => ({
        lat: w.lat,
        lng: w.lng,
        kind: 'wh' as const,
        label: `${w.code} · ${w.name}`,
        sub: w.address,
      }));

    const retPoints = retailers.map((r) => ({
      lat: r.lat,
      lng: r.lng,
      kind: 'ret' as const,
      label: r.name,
      sub: `${r.code} · ${r.address}`,
    }));

    return buildWarehouseMapDoc({
      center: initialCoords ?? undefined,
      pickPoint: initialCoords,
      points: [
        ...(initialCoords
          ? [
              {
                lat: initialCoords[0],
                lng: initialCoords[1],
                kind: 'wh' as const,
                label: edit ? `${initialWarehouse?.code} · ${initialWarehouse?.name}` : 'Kho mới',
                sub: initialWarehouse?.address || '',
              },
            ]
          : []),
        ...otherWh,
        ...retPoints,
      ],
      radiusKm: 20,
      zoom: 12,
      interactivePick: true,
    });
  }, [allWarehouses, retailers, edit, initialWarehouse, initialCoords]);

  const validate = (): boolean => {
    const nextErr: Record<string, string[]> = {};
    const code = form.code.trim().toUpperCase();
    if (!edit) {
      if (!code) {
        nextErr.code = ['Bắt buộc nhập mã kho.'];
      } else if (!/^WH-[A-Z0-9]{2,6}$/.test(code)) {
        nextErr.code = ['Định dạng WH- + 2–6 ký tự chữ/số in hoa (ví dụ: WH-HM, WH-BD).'];
      } else if (!savedWarehouse && allWarehouses.some((w) => w.code.toUpperCase() === code)) {
        nextErr.code = ['Mã kho đã tồn tại.'];
      }
    }
    if (!form.name.trim()) nextErr.name = ['Bắt buộc nhập tên kho.'];
    if (!form.regionId) nextErr.regionId = ['Vui lòng chọn vùng hoạt động.'];
    if (!form.address.trim()) nextErr.address = ['Bắt buộc nhập địa chỉ.'];
    if (!Number.isFinite(Number(form.minStock)) || Number(form.minStock) <= 0) {
      nextErr.minStock = ['Phải là số > 0.'];
    }
    if (!Number.isFinite(Number(form.lat))) nextErr.lat = ['Phải là số hợp lệ.'];
    if (!Number.isFinite(Number(form.lng))) nextErr.lng = ['Phải là số hợp lệ.'];

    setErrors(nextErr);
    return Object.keys(nextErr).length === 0;
  };

  const busy = create.isPending || update.isPending || assign.isPending || geocoding || reverseGeocoding;

  const returnTarget = useMemo(() => {
    if (edit && initialWarehouse) {
      return `/whs/${initialWarehouse.code}`;
    }
    if (defaultRegionId) {
      return `/whs/regions/${defaultRegionId}`;
    }
    return '/whs?tab=warehouses';
  }, [edit, initialWarehouse, defaultRegionId]);

  const handleCancel = () => {
    navigate(returnTarget);
  };

  const submit = async () => {
    if (busy || !validate()) return;
    setGeneralError(null);
    let warehouseSaved = false;
    try {
      const payload: WarehouseInput = {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        regionId: form.regionId,
        address: form.address.trim(),
        type: 'Regional',
      };

      const saved = savedWarehouse
        ? await update.mutateAsync({ code: savedWarehouse.code, body: payload })
        : await create.mutateAsync(payload);
      setSavedWarehouse(saved);
      warehouseSaved = true;
      await assign.mutateAsync({ warehouseId: saved.id!, userIds: payload.keeperIds ?? [], previousUserIds: saved.keeperIds ?? [] });
      if (edit && initialWarehouse) {
        toast.show(
          `Đã lưu ${payload.code} và tính lại khoảng cách tới nhà bán lẻ.`,
        );
        navigate(`/whs/${payload.code}`);
      } else {
        toast.show(
          `Đã tạo ${payload.code} và tính lại khoảng cách tới nhà bán lẻ.`,
        );
        if (payload.regionId) {
          navigate(`/whs/regions/${payload.regionId}`);
        } else {
          navigate(returnTarget);
        }
      }
    } catch (e) {
      const err = toApiError(e);
      if (warehouseSaved) {
        setGeneralError(`Thông tin kho đã lưu, nhưng phân công thủ kho chưa hoàn tất. Vui lòng bấm Lưu để thử lại. ${err.detail ?? err.title}`);
        return;
      }
      if (Object.keys(err.fieldErrors).length > 0) {
        setErrors(err.fieldErrors);
      } else {
        setGeneralError(err.detail ?? err.title);
      }
    }
  };

  const keeperOptions = useMemo(() => {
    const list = [...keepers];
    if (form.keeperName && !list.some((k) => k.name === form.keeperName)) {
      list.push({
        id: form.keeperId || 'temp',
        name: form.keeperName,
        scope: form.code,
      });
    }
    return list;
  }, [keepers, form.keeperId, form.keeperName, form.code]);

  return (
    <>
      <PageHeader
        back={returnTarget}
        title={edit ? `Sửa kho ${form.code}` : 'Thêm kho mới'}
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <Button onClick={handleCancel}>
              Hủy
            </Button>
            <Button variant="primary" disabled={busy} onClick={submit}>
              {busy ? 'Đang lưu…' : edit ? 'Lưu thay đổi' : 'Tạo kho'}
            </Button>
          </div>
        }
      />

      {generalError && (
        <Callout tone="danger">{generalError}</Callout>
      )}

      {/* Card 1: Thông tin kho */}
      <Card title="Thông tin kho">
        <div className="form-grid cols-3">
          <FormField label="Mã kho *" error={errors.code?.[0]}>
            {savedWarehouse ? (
              <div className="inp readonly" style={{ fontWeight: 600 }}>
                {form.code}
              </div>
            ) : (
              <Input
                invalid={!!errors.code?.[0]}
                value={form.code}
                onChange={(e) => set('code', e.target.value.toUpperCase())}
                placeholder="WH-HM"
              />
            )}
          </FormField>

          <FormField label="Tên kho *" error={errors.name?.[0]}>
            <Input
              invalid={!!errors.name?.[0]}
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Ví dụ Kho Hóc Môn"
            />
          </FormField>

          <FormField label="Vùng hoạt động trực thuộc *" error={errors.regionId?.[0]}>
            <Select
              value={form.regionId}
              onChange={(e) => set('regionId', e.target.value)}
              options={[
                { value: '', label: 'Chọn vùng hoạt động' },
                ...regions.map((r) => ({
                  value: r.id,
                  label: `${r.name} (${r.code})`,
                })),
              ]}
            />
          </FormField>

          <FormField
            label={
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                Địa chỉ *
                {geocoding && (
                  <span className="muted" style={{ fontSize: 11, fontWeight: 400 }}>
                    (Đang định vị tọa độ…)
                  </span>
                )}
                {reverseGeocoding && (
                  <span className="muted" style={{ fontSize: 11, fontWeight: 400, color: '#0D9488' }}>
                    (Đang lấy địa chỉ từ bản đồ…)
                  </span>
                )}
              </span>
            }
            span={2}
            error={errors.address?.[0] || geocodeError || undefined}
          >
            <div style={{ display: 'flex', gap: 6 }}>
              <Input
                style={{ flex: 1 }}
                invalid={!!errors.address?.[0]}
                value={form.address}
                disabled={reverseGeocoding}
                onChange={(e) => {
                  set('address', e.target.value);
                  if (geocodeError) setGeocodeError(null);
                }}
                placeholder={reverseGeocoding ? 'Đang xác định địa chỉ từ bản đồ…' : 'Nhập địa chỉ và bấm Định vị hoặc chọn trên bản đồ'}
              />
              <Button
                size="sm"
                title="Định vị tọa độ từ địa chỉ đã nhập"
                disabled={geocoding || reverseGeocoding || !form.address.trim()}
                onClick={handleGeocodeFromAddress}
              >
                {geocoding ? 'Đang định vị…' : 'Định vị'}
              </Button>
            </div>
          </FormField>



          <FormField
            label="Tồn tối thiểu (thùng / SKU) *"
            error={errors.minStock?.[0]}
          >
            <Input
              type="number"
              invalid={!!errors.minStock?.[0]}
              value={form.minStock}
              onChange={(e) => set('minStock', Number(e.target.value))}
            />
          </FormField>

          <FormField label="Vĩ độ (lat) *" error={errors.lat?.[0]}>
            <Input
              type="number"
              step="0.0001"
              invalid={!!errors.lat?.[0]}
              value={form.lat}
              onChange={(e) => {
                const val = Number(e.target.value);
                set('lat', val);
                postMapPoint([mapIframeRef, modalMapIframeRef], val, form.lng);
              }}
            />
          </FormField>

          <FormField label="Kinh độ (lng) *" error={errors.lng?.[0]}>
            <Input
              type="number"
              step="0.0001"
              invalid={!!errors.lng?.[0]}
              value={form.lng}
              onChange={(e) => {
                const val = Number(e.target.value);
                set('lng', val);
                postMapPoint([mapIframeRef, modalMapIframeRef], form.lat, val);
              }}
            />
          </FormField>

          <FormField label="Chọn trên bản đồ">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
              <Button
                size="sm"
                onClick={() => setPickerModalOpen(true)}
              >
                Mở bản đồ phóng to
              </Button>
              <span className="muted" style={{ fontSize: 12 }}>
                [{form.lat}, {form.lng}]
              </span>
            </div>
          </FormField>

          <FormField label="Trạng thái">
            <Select
              value={form.status}
              options={[
                { value: 'Active', label: 'Hoạt động' },
                { value: 'Paused', label: 'Tạm ngừng' },
              ]}
              onChange={(e) => set('status', e.target.value as Warehouse['status'])}
            />
          </FormField>

          <FormField
            label={
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                <span>Bản đồ vị trí kho so với kho và nhà bán lẻ hiện có (vòng tròn = bán kính phục vụ 20 km)</span>
                <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>
                  Bấm nút &quot;Định vị&quot; hoặc kéo ghim trên bản đồ để chọn tọa độ
                </span>
              </div>
            }
            span={3}
          >
            <iframe
              ref={mapIframeRef}
              title="Bản đồ vị trí kho"
              srcDoc={mapSrcDoc}
              style={{
                width: '100%',
                height: 340,
                border: '1px solid var(--c-border-soft)',
                borderRadius: 8,
              }}
            />
          </FormField>
        </div>
      </Card>

      {/* Card 2: Phân công */}
      <div style={{ marginTop: 14 }}>
        <DataTable title="Phân công thủ kho" rows={keeperOptions} rowKey={row => row.id} urlState={false}
          pageSize={10} searchPlaceholder="Tìm tên hoặc tài khoản thủ kho…"
          filters={[{ label: 'Phân công', value: row => row.scope && row.scope !== '—' ? 'assigned' : 'unassigned',
            options: [{ value: 'assigned', label: 'Đã phân công' }, { value: 'unassigned', label: 'Chưa phân công' }] }]}
          onRowClick={row => { if (!busy) setForm(prev => ({ ...prev, keeperIds: prev.keeperIds?.includes(row.id) ? prev.keeperIds.filter(id => id !== row.id) : [...(prev.keeperIds ?? []), row.id] })); }}
          actions={<><span className="muted">Đã chọn {form.keeperIds?.length ?? 0} thủ kho</span><Button disabled={busy || !form.keeperIds?.length} onClick={() => setForm(prev => ({ ...prev, keeperIds: [] }))}>Bỏ chọn tất cả</Button></>}
          columns={[
            { key: 'selected', header: 'Chọn', width: '64px', render: row => <input type="checkbox" disabled={busy} aria-label={`Gán thủ kho ${row.name}`} checked={form.keeperIds?.includes(row.id) ?? false}
              onChange={event => setForm(prev => ({ ...prev, keeperIds: event.target.checked ? [...(prev.keeperIds ?? []), row.id] : (prev.keeperIds ?? []).filter(id => id !== row.id) }))} /> },
            { key: 'name', header: 'Thủ kho', text: row => row.name, sortable: true },
            { key: 'loginName', header: 'Tài khoản', text: row => row.loginName ?? '—' },
            { key: 'scope', header: 'Kho được phân công', text: row => row.scope ?? '—' },
          ]} />
      </div>

      {/* Modal phóng to bản đồ */}
      <Modal
        open={pickerModalOpen}
        title="Chọn vị trí kho trên bản đồ Vietmap"
        subtitle="Bấm hoặc kéo ghim đến vị trí mong muốn để cập nhật tọa độ kho"
        width={1000}
        onClose={() => setPickerModalOpen(false)}
        footer={<Button onClick={() => setPickerModalOpen(false)}>Xác nhận vị trí</Button>}
      >
        <iframe
          ref={modalMapIframeRef}
          title="Bản đồ phóng to"
          srcDoc={mapSrcDoc}
          onLoad={() => postMapPoint([modalMapIframeRef], Number(form.lat), Number(form.lng))}
          style={{
            width: '100%',
            height: 580,
            border: '1px solid var(--c-border-soft)',
            borderRadius: 8,
          }}
        />
      </Modal>
    </>
  );
}
