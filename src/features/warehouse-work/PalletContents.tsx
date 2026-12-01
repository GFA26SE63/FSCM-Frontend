import { SimpleTable } from '@/shared/ui';
import { formatDate } from '@/shared/lib/dates';
import type { WarehousePalletDetail } from './warehousePalletModel';

export function PalletContents({ pallet, retained = [] }: { pallet: WarehousePalletDetail; retained?: string[] }) {
  return <div className="warehouse-pallet-contents">
    <p><b>{pallet.code}</b> · {pallet.cartons.length} thùng · Phiên bản {pallet.version}</p>
    <SimpleTable paginate rows={pallet.cartons} columns={[
      { header: 'Mã thùng', cell: carton => carton.code },
      { header: 'Lô / SKU', cell: carton => `${carton.batchCode} · ${carton.sku}` },
      { header: 'HSD', cell: carton => formatDate(carton.expirationDate) },
      { header: 'Trạng thái', cell: carton => retained.includes(carton.code) ? 'Đã quét giữ lại' : carton.status === 'Available' ? 'Sẵn sàng' : carton.status },
    ]} empty="Pallet đang trống." />
  </div>;
}
