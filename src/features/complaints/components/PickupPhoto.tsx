import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { warehouseReturnsApi } from '@/features/warehouse-work/returns';
import { errorMessage } from '@/shared/api/errors';
import { useApiMutation } from '@/shared/hooks/useApiMutation';
import { Button, Callout } from '@/shared/ui';
import { ImageFilePicker } from '@/shared/ui/ImageFilePicker';
import { ImagePreview } from '@/shared/ui/ImagePreview';

export function PickupPhoto({ receiptId, version, canRead, collected = false }: {
  receiptId: string; version: number | undefined; canRead: boolean; collected?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState(false);
  const photo = useQuery({
    queryKey: ['warehouse-returns', 'collection-photo', receiptId],
    queryFn: () => warehouseReturnsApi.collectionPhoto(receiptId),
    enabled: canRead,
  });
  const upload = useApiMutation(warehouseReturnsApi.collect, {
    notify: false,
    onSuccess: () => { setFile(null); setEditing(false); },
  });
  const confirmed = version != null && upload.variables?.version === version && upload.isSuccess;
  return <>
    {canRead && photo.data && <div>
      <p>Ảnh xác nhận lấy hàng</p>
      <ImagePreview src={photo.data} alt="Ảnh bàn giao khi lấy hàng từ khách" onRetry={() => { void photo.refetch(); }} />
    </div>}
    {canRead && photo.isError && <Callout tone="warn">
      Không tải được ảnh xác nhận lấy hàng. <Button size="sm" onClick={() => { void photo.refetch(); }}>Thử lại</Button>
    </Callout>}
    {collected && version != null && !editing && <div>
      <Button onClick={() => { upload.reset(); setEditing(true); }}>Thay ảnh bàn giao</Button>
    </div>}
    {version != null && (collected ? editing : !confirmed) && <div className="stack">
      <ImageFilePicker label="Chọn ảnh bàn giao khi lấy hàng" file={file} disabled={upload.isPending}
        buttonLabel={file ? 'Chọn ảnh khác' : 'Chọn ảnh từ máy'}
        onFile={next => { upload.reset(); setFile(next); }} />
      {upload.isError && <Callout tone="danger">{errorMessage(upload.error)}</Callout>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><Button variant="primary" disabled={!file} loading={upload.isPending}
        onClick={() => { if (file) upload.mutate({ id: receiptId, version, file, replacePhoto: collected }); }}>
        {collected ? 'Lưu ảnh bàn giao mới' : 'Tải ảnh và xác nhận đã lấy hàng'}
      </Button>{collected && <Button disabled={upload.isPending} onClick={() => {
        setEditing(false); setFile(null); upload.reset();
      }}>Hủy thay ảnh</Button>}</div>
    </div>}
    {upload.isSuccess && <Callout tone="ok">{upload.variables.replacePhoto
      ? 'Đã cập nhật ảnh bàn giao.' : 'Đã lấy hàng, chờ kho nhận.'}</Callout>}
  </>;
}
