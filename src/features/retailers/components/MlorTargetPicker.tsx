import { useState } from 'react';
import { Button, Input, Modal, SimpleTable } from '@/shared/ui';

export interface MlorTarget { id: string; code: string; name: string }

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLocaleLowerCase();

/** Popup list to pick one SKU or category for a new MLOR row (same flow as the Traceability SKU picker). */
export function MlorTargetPicker({ scope, targets, selectedId, onPick, onClose }: {
  scope: 'category' | 'product';
  targets: MlorTarget[];
  selectedId: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const product = scope === 'product';
  const term = normalize(query.trim());
  const rows = targets.filter(t => !term || normalize(`${t.code} ${t.name}`).includes(term));
  return <Modal open width={720} onClose={onClose}
    title={product ? 'Chọn SKU' : 'Chọn danh mục sản phẩm'}
    subtitle={product ? 'Chỉ hiện SKU chưa có yêu cầu HSD riêng.' : 'Chỉ hiện danh mục chưa có yêu cầu HSD.'}
    footer={<Button onClick={onClose} aria-label="Đóng" title="Đóng" className="modal-close"><span aria-hidden="true">×</span></Button>}>
    <div className="stack-sm">
      <Input autoFocus value={query} onChange={e => setQuery(e.target.value)}
        placeholder={product ? 'Tìm theo mã SKU hoặc tên sản phẩm…' : 'Tìm theo mã hoặc tên danh mục…'} />
      <SimpleTable rows={rows} resetPageKey={query}
        empty={product ? 'Không tìm thấy SKU phù hợp.' : 'Không tìm thấy danh mục phù hợp.'}
        onRowClick={t => onPick(t.id)}
        columns={[
          { header: product ? 'Mã SKU' : 'Mã danh mục', width: '160px', cell: t => <b>{t.code}</b> },
          { header: product ? 'Tên sản phẩm' : 'Tên danh mục', cell: t => t.name },
          { header: 'Thao tác', align: 'right', width: '110px', cell: t =>
            <Button size="sm" variant={t.id === selectedId ? 'primary' : undefined} onClick={e => { e.stopPropagation(); onPick(t.id); }}>
              {t.id === selectedId ? 'Đang chọn' : 'Chọn'}
            </Button> },
        ]} />
    </div>
  </Modal>;
}
