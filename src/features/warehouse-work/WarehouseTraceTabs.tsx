import { useState, type ReactNode } from 'react';
import { Tabs } from '@/shared/ui';

type TraceTab = 'cartons' | 'origin' | 'recalls';

export function WarehouseTraceTabs({ cartons, origin, recalls }: {
  cartons: ReactNode;
  origin: ReactNode;
  recalls?: ReactNode;
}) {
  const [tab, setTab] = useState<TraceTab>('cartons');
  const [visited, setVisited] = useState<TraceTab[]>(['cartons']);
  const items: { key: TraceTab; label: string }[] = [
    { key: 'cartons', label: 'Danh sách thùng' },
    { key: 'origin', label: 'Tra cứu nguồn gốc' },
    ...(recalls ? [{ key: 'recalls' as const, label: 'Thu hồi sản xuất' }] : []),
  ];
  const activeTab = tab === 'recalls' && !recalls ? 'cartons' : tab;
  const content = { cartons, origin, recalls };

  return <div className="stack">
    <Tabs items={items} value={activeTab} onChange={next => {
      setTab(next);
      setVisited(current => current.includes(next) ? current : [...current, next]);
    }} />
    {items.filter(item => visited.includes(item.key)).map(item => <div key={item.key}
      role="tabpanel" aria-label={item.label} hidden={activeTab !== item.key}
      style={activeTab !== item.key ? { display: 'none' } : undefined}>
      {content[item.key]}
    </div>)}
  </div>;
}
