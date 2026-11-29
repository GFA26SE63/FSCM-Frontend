import { useState } from 'react';
import { Can } from '@/shared/auth/Can';
import { Button, Card } from '@/shared/ui';
import { ImagePreview } from '@/shared/ui/ImagePreview';
import { ImageFilePicker } from '@/shared/ui/ImageFilePicker';
import { useUploadProductImage } from '../hooks';
import type { Product } from '../types';

export function ProductImageEditor({ product, onRefresh }: { product: Product; onRefresh: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const upload = useUploadProductImage();
  return <Card title="Ảnh sản phẩm">
    <ImagePreview src={product.imageUrl} alt={product.name} onRetry={onRefresh} />
    <Can permission="products.image">
      <ImageFilePicker file={file} onFile={setFile} disabled={upload.isPending} />
      <Button variant="primary" disabled={!file || upload.isPending} onClick={() => {
        if (file) upload.mutate({ id: product.id, file }, { onSuccess: () => setFile(null) });
      }}>{upload.isPending ? 'Đang tải ảnh…' : 'Lưu ảnh sản phẩm'}</Button>
      {upload.error && <p role="alert">{upload.error.message}</p>}
    </Can>
  </Card>;
}
