import { useState } from 'react';

/** Reusable private-image preview with explicit empty/error states. */
export function ImagePreview({ src, alt, size = 180, onRetry }: {
  src?: string | null; alt: string; size?: number; onRetry?: () => void;
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const failed = !!src && failedSource === src;
  return <div style={{ width: size, maxWidth: '100%', minHeight: size, display: 'grid', placeItems: 'center' }}>
    {src && !failed ? <img src={src} alt={alt} loading="lazy"
      referrerPolicy="no-referrer" onError={() => setFailedSource(src)}
      style={{ width: '100%', height: size, objectFit: 'contain', borderRadius: 8 }} />
      : <span className="muted small" role={failed ? 'status' : undefined}>
        {failed ? 'Không tải được ảnh' : 'Chưa có ảnh'}
        {failed && onRetry && <button type="button" className="btn btn-sm" onClick={event => {
          event.stopPropagation(); setFailedSource(null); onRetry();
        }}>Tải lại ảnh</button>}
      </span>}
  </div>;
}
