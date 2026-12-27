import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button } from './Button';
import { ImagePreview } from './ImagePreview';

export function imageFileError(file: Pick<File, 'size' | 'type'>): string | undefined {
  if (file.size <= 0) return 'Ảnh rỗng. Vui lòng chọn ảnh khác.';
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase()))
    return 'Chỉ nhận ảnh JPG, PNG hoặc WebP.';
  if (file.size > 10 * 1024 * 1024) return 'Ảnh vượt quá 10 MB.';
}

export function ImageFilePicker({ file, onFile, disabled, label = 'Chọn ảnh sản phẩm', buttonLabel }: {
  file: File | null; onFile: (file: File | null) => void; disabled?: boolean; label?: string; buttonLabel?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <div>
    {file && <ImagePreview src={preview} alt="Ảnh đã chọn xem trước" />}
    <label htmlFor={id} style={buttonLabel ? { display: 'block', marginBottom: 8 } : undefined}>{label}</label>{' '}
    {buttonLabel && <Button disabled={disabled} onClick={() => input.current?.click()}>
      <ImagePlus size={18} aria-hidden="true" />{buttonLabel}
    </Button>}
    <input ref={input} id={id} type="file" hidden={!!buttonLabel} disabled={disabled} accept="image/jpeg,image/jpg,image/png,image/webp"
      onChange={event => {
        const selected = event.target.files?.[0]; event.target.value = '';
        if (!selected) return;
        const message = imageFileError(selected); setError(message ?? '');
        if (!message) onFile(selected);
      }} />
    <p className="muted small">JPG, PNG hoặc WebP · tối đa 10 MB.</p>
    {file && <p style={{ overflowWrap: 'anywhere' }}>{file.name} <button type="button" className="btn btn-sm" disabled={disabled}
      onClick={() => { onFile(null); setError(''); }}>Bỏ ảnh đã chọn</button></p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
