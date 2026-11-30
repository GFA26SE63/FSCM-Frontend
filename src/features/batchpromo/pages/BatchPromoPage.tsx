import { PagedRows } from '@/shared/pagination/components/PagedRows';
import { useCurrentTime } from '@/shared/hooks';
import { ShelfLifeDialog } from '../components/ShelfLifeDialog';
import { usePromoLookups } from '@/features/promos/hooks';
import { useState } from 'react';
import { useEnumParam } from '@/shared/router/listState';
import { Button, Card, PageHeader, SimpleTable, Tabs } from '@/shared/ui';
import { formatInstantDate, formatNumber } from '@/shared/lib';
import { downloadExcel } from '@/shared/lib/excel';
import { useShelfLifeCurrent, useShelfLifeHistory } from '../hooks';
import type { ShelfLifeTable, ShelfLifeTier } from '../types';

export function BatchPromoPage() {
  const current = useShelfLifeCurrent();
  const history = useShelfLifeHistory();

  const [tab, setTab] = useEnumParam('tab', ['current', 'history'] as const, 'current');
  const [edit, setEdit] = useState(false);
  const [exporting, setExporting] = useState(false);
  const table = current.data;
  const exportExcel = async () => {
    const tables = tab === 'current' ? (table ? [table] : []) : (history.data ?? []);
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
  return (
    <>
      <PageHeader title="Giảm giá theo HSD" subtitle="Bảng giảm theo khoảng % HSD còn lại, áp dụng theo SKU hoặc danh mục sau khi lô hàng đã được chọn." actions={<div className="row-wrap" style={{ gap: 8 }}><Button loading={exporting} disabled={tab === 'current' ? !table : !(history.data?.length)} onClick={() => void exportExcel()}>Xuất Excel</Button><Button variant="primary" onClick={() => setEdit(true)}>Công bố phiên bản mới</Button></div>} />
      <Tabs value={tab} onChange={setTab} items={[{ key: 'current', label: 'Phiên bản mới nhất', count: table?.tiers.length }, { key: 'history', label: 'Lịch sử phiên bản', count: history.data?.length }]} />
      {tab === 'current' ? <TableCard table={table} loading={current.isLoading} /> : <History tables={history.data ?? []} loading={history.isLoading} />}
      {edit && <ShelfLifeDialog initial={table?.tiers ?? []} currentFrom={table?.effectiveFrom} onClose={() => setEdit(false)} />}
    </>
  );
}

function TableCard({ table, loading }: { table?: ShelfLifeTable; loading: boolean }) {
  const now = useCurrentTime();
  return <Card title={table ? `Phiên bản ${table.version} · ${new Date(table.effectiveFrom).getTime() > now ? 'chờ hiệu lực' : 'hiệu lực'} ${formatInstantDate(table.effectiveFrom)}` : 'Bảng giảm hiện tại'}>
    {loading ? 'Đang tải…' : !table ? 'Chưa có bảng giảm HSD.' : <TierTable tiers={table.tiers} />}
  </Card>;
}

function History({ tables, loading }: { tables: ShelfLifeTable[]; loading: boolean }) {
  return <Card title="Lịch sử bảng giảm" flush>{loading ? 'Đang tải…' : <PagedRows rows={tables}>{page => page.map((table) => <Card key={table.id} title={`Phiên bản ${table.version} · ${formatInstantDate(table.effectiveFrom)}`}><TierTable tiers={table.tiers} /></Card>)}</PagedRows>}</Card>;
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
