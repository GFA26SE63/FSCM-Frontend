import { Tabs } from '@/shared/ui';

type OutboundSource = 'Order' | 'Transfer' | 'Replacement';
type OutboundTab = 'todo' | 'redelivery' | 'history';

interface WarehouseOutboundTabsProps {
  reason: OutboundSource;
  tab: string;
  canListReplacement: boolean;
  canListRedelivery: boolean;
  onReasonChange: (reason: OutboundSource) => void;
  onTabChange: (tab: OutboundTab) => void;
}

export function WarehouseOutboundTabs({ reason, tab, canListReplacement, canListRedelivery, onReasonChange, onTabChange }: WarehouseOutboundTabsProps) {
  const operation = reason === 'Replacement' ? 'hàng thay thế' : reason === 'Transfer' ? 'luân chuyển' : 'bán hàng';
  const sources: { key: OutboundSource; label: string }[] = [
    { key: 'Order', label: 'Xuất bán hàng' },
    { key: 'Transfer', label: 'Xuất luân chuyển' },
  ];
  if (canListReplacement) sources.push({ key: 'Replacement', label: 'Xuất hàng thay thế' });
  const sections: { key: OutboundTab; label: string }[] = [{ key: 'todo', label: `Yêu cầu xuất ${operation}` }];
  if (reason === 'Order' && canListRedelivery) sections.push({ key: 'redelivery', label: 'Hàng chờ xuất giao lại' });
  sections.push({ key: 'history', label: `Lịch sử xuất ${operation}` });

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
    <Tabs
      items={sources}
      value={reason}
      onChange={onReasonChange}
    />
    <Tabs
      variant="pills"
      items={sections}
      value={sections.find(section => section.key === tab)?.key ?? 'todo'}
      onChange={onTabChange}
    />
  </div>;
}
