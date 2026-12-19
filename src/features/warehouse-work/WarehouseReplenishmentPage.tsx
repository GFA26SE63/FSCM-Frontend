import { useState } from 'react';
import { PageHeader, Tabs } from '@/shared/ui';
import { ReplenishmentCreateCard, ReplenishmentRequestsPanel } from './ReplenishmentPanels';

export function WarehouseReplenishmentPage() {
  const [tab, setTab] = useState<'create' | 'list'>('create');
  return <>
    <PageHeader title="Yêu cầu sản xuất bù hàng"
      subtitle="Gửi yêu cầu cho nhà máy khi kho không còn đủ hàng để giao bù hoặc đổi hàng theo khiếu nại. Yêu cầu được duyệt sẽ hiện ở mục Sản xuất bù hàng của nhà máy." />
    <Tabs items={[{ key: 'create', label: 'Tạo yêu cầu' }, { key: 'list', label: 'Danh sách yêu cầu' }]} value={tab} onChange={setTab} />
    {tab === 'create' ? <ReplenishmentCreateCard /> : <ReplenishmentRequestsPanel />}
  </>;
}
