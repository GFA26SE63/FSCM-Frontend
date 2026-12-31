import { useNavigate } from '@/shared/router/compat';
import { listHref } from '@/shared/router/listState';
import { Tabs } from '@/shared/ui';

export function OrderListTabs({ value }: { value: 'orders' | 'invoices' }) {
  const navigate = useNavigate();
  return <Tabs value={value} items={[{ key: 'orders', label: 'Đơn hàng' }, { key: 'invoices', label: 'Phần giao' }]}
    onChange={tab => { if (tab !== value) navigate(listHref(tab === 'orders' ? '/orders' : '/orders/invoices')); }} />;
}
