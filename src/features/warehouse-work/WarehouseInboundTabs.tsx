import { Tabs } from '@/shared/ui';

type InboundSource = 'Factory' | 'Transfer' | 'Return';

interface WarehouseInboundTabsProps {
  reason: InboundSource;
  canListReturns: boolean;
  tab: string;
  onReasonChange: (reason: InboundSource) => void;
  onTabChange: (tab: 'todo' | 'history') => void;
}

export function WarehouseInboundTabs({ reason, canListReturns, tab, onReasonChange, onTabChange }: WarehouseInboundTabsProps) {
  const operation = reason === 'Return' ? 'nhập trả' : reason === 'Transfer' ? 'nhập luân chuyển' : 'nhập kho';
  const sources: { key: InboundSource; label: string }[] = [
    { key: 'Factory', label: 'Nhập kho' },
    { key: 'Transfer', label: 'Nhập luân chuyển' },
  ];
  if (canListReturns) sources.push({ key: 'Return', label: 'Nhập trả' });

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
    <Tabs
      items={sources}
      value={reason}
      onChange={onReasonChange}
    />
    <Tabs
      variant="pills"
      items={[
        { key: 'todo', label: `Yêu cầu ${operation}` },
        { key: 'history', label: `Lịch sử ${operation}` },
      ]}
      value={tab === 'history' ? 'history' : 'todo'}
      onChange={onTabChange}
    />
  </div>;
}
