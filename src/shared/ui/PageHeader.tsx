import { useContext, type ReactNode } from 'react';
import { PageReportContext } from './PageReportContext';
import { useNavigate } from '@/shared/router/compat';
import { useReturnToList } from '@/shared/router/listState';
import { Button } from './Button';

interface PageHeaderProps {
  title: ReactNode;
  /**
   * Only shown on detail pages (those with `back`), where it identifies the record (address,
   * email, warehouse…). Top-level pages show just the title: no introduction line under it.
   */
  subtitle?: ReactNode;
  /** Show "← Quay lại"; string = path (khôi phục bộ lọc đã dùng ở danh sách đó), true = history back. */
  back?: string | boolean;
  chips?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, back, chips, actions }: PageHeaderProps) {
  const report = useContext(PageReportContext);
  const navigate = useNavigate();
  const returnToList = useReturnToList();
  return (
    <div className="page-hd">
      {back && (
        <Button onClick={() => (typeof back === 'string' ? returnToList(back) : navigate(-1))}>← Quay lại</Button>
      )}
      <div className="spacer" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <h1 className="page-title">{title}</h1>
          {chips}
        </div>
        {back && subtitle && <span className="page-sub">{subtitle}</span>}
      </div>
      {actions}
      {!back && report}
    </div>
  );
}
