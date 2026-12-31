import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { useNavigate } from '@/shared/router/compat';
import { Callout, PageHeader } from '@/shared/ui';
import { RetailerFormDialog } from '../components/RetailerFormDialog';

export function RetailerCreatePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (!can(user, 'retailers.create')) return <Callout tone="danger">Bạn không có quyền tạo nhà bán lẻ.</Callout>;
  return <>
    <PageHeader back="/retailers" title="Tạo mới nhà bán lẻ" />
    <RetailerFormDialog open inline onClose={() => navigate('/retailers')} />
  </>;
}
