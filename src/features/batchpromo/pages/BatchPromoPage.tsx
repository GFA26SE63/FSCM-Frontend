import { Download, RotateCcw } from 'lucide-react';
import { PagedRows } from '@/shared/pagination/components/PagedRows';
import { useCurrentTime } from '@/shared/hooks';
import { ShelfLifeDialog } from '../components/ShelfLifeDialog';
import { usePromoLookups } from '@/features/promos/hooks';
import { useState, type ReactNode } from 'react';
import { useEnumParam } from '@/shared/router/listState';
import { AdvancedFilterCard, Button, Card, PageHeader, SearchSelect, SimpleTable, Tabs } from '@/shared/ui';
import { formatInstantDate, formatNumber } from '@/shared/lib';
import { downloadExcel } from '@/shared/lib/excel';
import { useShelfLifeCurrent, useShelfLifeHistory } from '../hooks';
import type { ShelfLifeTable, ShelfLifeTier } from '../types';

export function BatchPromoPage() {
  const current = useShelfLifeCurrent();
  const history = useShelfLifeHistory();

  const [tab, setTab] = useEnumParam('tab', ['current', 'history'] as const, 'current');
  const [scope, setScope] = useEnumParam('scope', ['all', 'Sku', 'Category'] as const, 'all');
  const [edit, setEdit] = useState(false);
  const [exporting, setExporting] = useState(false);
  const table = current.data;
  const matchingTiers = (version: ShelfLifeTable) => scope === 'all' ? version : {
    ...version, tiers: version.tiers.filter(tier => tier.scope === scope),
  };
  const currentVersion = table && matchingTiers(table);
  const historyVersions = (history.data ?? []).map(matchingTiers).filter(version => scope === 'all' || version.tiers.length > 0);
  const tables = tab === 'current' ? (currentVersion?.tiers.length ? [currentVersion] : []) : historyVersions;
  const exportExcel = async () => {
    if (!tables.length) return;
    setExporting(true);
    try {
      await downloadExcel(`bang-giam-gia-theo-hsd-${tab}.xlsx`, tables.map((version) => ({
        name: `Phiên bản ${version.version}`,
        title: `Bảng giảm theo HSD · phiên bản ${version.version} · hiệu lực ${formatInstantDate(version.effectiveFrom)}`,
        blocks: [{
          columns: ['Phạm vi', 'HSD còn lại', 'Kiểu giảm', 'Mức giảm'].map((header) => ({ header })),
          rows: version.tiers.map((tier) => [tier.scope === 'Sku' ? `SKU: ${tier.productId ?? '—'}` : `Danh mục: ${tier.productCategoryId ?? '—'}`, `${tier.minRemainingPercent}% – < ${tier.maxRemainingPercent}%`, tier.discountType === 'Percent' ? 'Phần trăm' : 'Tiền / đơn vị', tier.discountValue]),
        }],
      })));
    } finally { setExporting(false); }
  };
  const activeQuery = tab === 'current' ? current : history;
  const actions = <div className="row-wrap"><Button loading={activeQuery.isFetching} onClick={() => void activeQuery.refetch()}>Tải lại</Button><Button loading={exporting} disabled={!tables.length} onClick={() => void exportExcel()}><Download size={16} aria-hidden /> Xuất Excel</Button><Button variant="primary" onClick={() => setEdit(true)}>Công bố phiên bản mới</Button></div>;
  return (
    <>
      <PageHeader title="Giảm giá theo HSD" subtitle="Bảng giảm theo khoảng % HSD còn lại, áp dụng theo SKU hoặc danh mục sau khi lô hàng đã được chọn." />
      <Tabs value={tab} onChange={setTab} items={[{ key: 'current', label: 'Phiên bản mới nhất', count: table?.tiers.length }, { key: 'history', label: 'Lịch sử phiên bản', count: history.data?.length }]} />
      <AdvancedFilterCard>
        <label className="lbl">Phạm vi
          <SearchSelect searchable={false} value={scope} onChange={value => setScope(value as typeof scope)}
            options={[{ value: 'all', label: 'Tất cả' }, { value: 'Sku', label: 'Theo SKU' }, { value: 'Category', label: 'Theo danh mục' }]} />
        </label>
        <Button onClick={() => setScope('all')}><RotateCcw size={16} aria-hidden /> Xóa lọc</Button>
      </AdvancedFilterCard>
      {tab === 'current' ? <TableCard actions={actions} table={currentVersion} loading={current.isLoading} /> : <History actions={actions} tables={historyVersions} loading={history.isLoading} />}
      {edit && <ShelfLifeDialog initial={table?.tiers ?? []} currentFrom={table?.effectiveFrom} onClose={() => setEdit(false)} />}
    </>
  );
}

function TableCard({ table, loading, actions }: { table?: ShelfLifeTable; loading: boolean; actions: ReactNode }) {
  const now = useCurrentTime();
  return <Card title={table ? `Phiên bản ${table.version} · ${new Date(table.effectiveFrom).getTime() > now ? 'chờ hiệu lực' : 'hiệu lực'} ${formatInstantDate(table.effectiveFrom)}` : 'Bảng giảm hiện tại'} actions={actions}>
    {loading ? 'Đang tải…' : !table ? 'Chưa có bảng giảm HSD.' : <TierTable tiers={table.tiers} />}
  </Card>;
}

function History({ tables, loading, actions }: { tables: ShelfLifeTable[]; loading: boolean; actions: ReactNode }) {
  return <Card title="Lịch sử bảng giảm" flush actions={actions}>{loading ? 'Đang tải…' : !tables.length ? 'Không có phiên bản phù hợp.' : <PagedRows rows={tables}>{page => page.map((table) => <Card key={table.id} title={`Phiên bản ${table.version} · ${formatInstantDate(table.effectiveFrom)}`}><TierTable tiers={table.tiers} /></Card>)}</PagedRows>}</Card>;
}

function TierTable({ tiers }: { tiers: ShelfLifeTier[] }) {
  const { products, categories } = usePromoLookups(['products', 'categories']);
  return <SimpleTable rows={tiers} columns={[
    { header: 'Phạm vi', cell: (x) => x.scope === 'Sku' ? (products.data?.find((p) => p.id === x.productId) ? `${products.data.find((p) => p.id === x.productId)!.sku} · ${products.data.find((p) => p.id === x.productId)!.name}` : 'Sản phẩm đang tải…') : (categories.data?.find((c) => c.id === x.productCategoryId)?.name ?? 'Nhóm hàng đang tải…') },
    { header: 'HSD còn lại', cell: (x) => `${x.minRemainingPercent}% – < ${x.maxRemainingPercent}%` },
    { header: 'Kiểu giảm', cell: (x) => x.discountType === 'Percent' ? 'Phần trăm' : 'Tiền / đơn vị' },
    { header: 'Mức giảm', align: 'right', cell: (x) => x.discountType === 'Percent' ? `${formatNumber(x.discountValue)}%` : formatNumber(x.discountValue) },
  ]} />;
}
