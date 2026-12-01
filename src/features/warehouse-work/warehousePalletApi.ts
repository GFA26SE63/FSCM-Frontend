import { http } from '@/shared/api/http';
import type { PalletMovePayload, PalletPickPayload, WarehousePalletDetail, WarehousePalletSummary } from './warehousePalletModel';

export const warehousePalletApi = {
  list: (warehouseId: string) => http.get<WarehousePalletSummary[]>('/warehouse-pallets', { params: { warehouseId } }).then(r => r.data),
  detail: (warehouseId: string, code: string) => http.get<WarehousePalletDetail>('/warehouse-pallets/detail', { params: { warehouseId, code } }).then(r => r.data),
  create: (warehouseId: string, operationId: string) => http.post<WarehousePalletDetail>('/warehouse-pallets', { warehouseId, operationId }).then(r => r.data),
  move: (payload: PalletMovePayload, operationId: string) => http.post<WarehousePalletDetail>('/warehouse-pallets/move', { ...payload, operationId }).then(r => r.data),
  pickingPreview: (documentId: string, code: string) => http.get<WarehousePalletDetail>(`/warehouse-documents/${documentId}/picking-pallet`, { params: { code } }).then(r => r.data),
  pick: (documentId: string, payload: PalletPickPayload, operationId: string) => http.post(`/warehouse-documents/${documentId}/pick-pallet`, { ...payload, operationId }).then(r => r.data),
  async print(id: string) {
    const win = window.open('', '_blank');
    if (!win) throw new Error('Cho phép mở cửa sổ để in nhãn pallet.');
    try {
      const { data } = await http.get<string>(`/warehouse-pallets/${id}/label`, { responseType: 'text' });
      const url = URL.createObjectURL(new Blob([data], { type: 'text/html' }));
      win.location.replace(url);
      // Give the new window enough time to load and print before releasing the blob.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) { win.close(); throw error; }
  },
};
