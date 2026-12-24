import { useRef, useState } from 'react';
import { useNavigate, useParams } from '@/shared/router/compat';
import { Button, Callout, Card, DataTable, DateInput, FormField, Input, PageHeader, QueryState, Select, type Column } from '@/shared/ui';
import { addDays, toVietnamDateTimeInput, vietnamDate } from '@/shared/lib';
import { errorMessage } from '@/shared/api/errors';
import { useCreatePromo, usePromo, usePromoLookups } from '../hooks';
import type { ProductOption, PromoDetail, PromoInput, RetailerOption } from '../types';
import { PromoSelectionModal } from '../components/PromoSelectionModal';
import './promoForm.css';

interface RuleRow { productId: string; minimumQuantity: string; discountPercent: string }
const blank = (): RuleRow => ({ productId: '', minimumQuantity: '', discountPercent: '' });

export function PromoDraftPage() {
  const { id = '' } = useParams();
  const query = usePromo(id);
  return <QueryState query={query}>{draft => draft.isDraft
    ? <PromoDraftEditor key={draft.id} initialDraft={draft} />
    : <Callout tone="warn">Chương trình này không còn ở trạng thái bản nháp.</Callout>}
  </QueryState>;
}

function PromoDraftEditor({ initialDraft }: { initialDraft: PromoDetail }) {
  const [draft] = useState(initialDraft);
  return <PromoFormPage draft={draft} />;
}

export function PromoFormPage({ draft }: { draft?: PromoDetail } = {}) {
  const navigate = useNavigate();
  const { products, retailers } = usePromoLookups(['products', 'retailers']);
  const create = useCreatePromo(draft);
  const submission = useRef<{ signature: string; requestId: string } | null>(null);
  const today = vietnamDate();
  const [name, setName] = useState(draft?.name ?? '');
  const [from, setFrom] = useState(draft ? toVietnamDateTimeInput(draft.startAt).slice(0, 10) : today);
  const [to, setTo] = useState(draft ? toVietnamDateTimeInput(draft.endAt).slice(0, 10) : addDays(today, 30));
  const [mode, setMode] = useState<'PerSku' | 'ProductGroup'>(draft ? draft.campaignMode ?? (draft.productIds.length === 1 && !draft.categoryIds.length ? 'PerSku' : 'ProductGroup') : 'PerSku');
  const [rows, setRows] = useState<RuleRow[]>(() => (draft?.productRules?.length ? draft.productRules : draft && mode === 'PerSku'
    ? draft.productIds.map(productId => ({ productId, minimumQuantity: draft.minimumQuantity, discountPercent: draft.discountPercent }))
    : []).map(rule => ({ productId: rule.productId, minimumQuantity: String(rule.minimumQuantity), discountPercent: String(rule.discountPercent) })));
  const [minQty, setMinQty] = useState(draft ? String(draft.minimumQuantity) : '');
  const [pct, setPct] = useState(draft ? String(draft.discountPercent) : '');
  const [productIds, setProductIds] = useState<string[]>(draft?.productIds ?? []);
  const [retailerIds, setRetailerIds] = useState<string[]>(draft?.retailerIds ?? []);
  const [picker, setPicker] = useState<'products' | 'retailers' | null>(null);
  const [tried, setTried] = useState(false);
  const prods = (products.data ?? []).filter((p) => p.status === 'Published');
  const selectedProductIds = mode === 'PerSku' ? rows.map(row => row.productId) : productIds;
  const selectedProducts = selectedProductIds.flatMap(id => prods.find(p => p.id === id) ?? []);
  const productColumns: Column<ProductOption>[] = [
    { key: 'sku', header: 'Mã SKU', width: '160px' },
    { key: 'name', header: 'Tên sản phẩm', width: '300px' },
  ];
  const categoryName = (p: ProductOption) => p.categoryName || p.categoryCode || '—';
  const applyProducts = (ids: string[]) => {
    if (mode === 'PerSku') setRows(ids.map(productId => rows.find(r => r.productId === productId) ?? { ...blank(), productId }));
    else setProductIds(ids);
    setPicker(null);
  };
  const retailerColumns: Column<RetailerOption>[] = [
    { key: 'code', header: 'Mã cửa hàng', width: '150px' },
    { key: 'name', header: 'Tên cửa hàng', width: '230px' },
    { key: 'contact', header: 'Liên hệ', width: '200px', text: (r) => `${r.contactName || '—'} · ${r.phone || '—'}` },
    { key: 'address', header: 'Địa chỉ', width: '260px', text: (r) => r.address || '—' },
    { key: 'salesGroupCode', header: 'Nhóm bán hàng', width: '130px', text: (r) => r.salesGroupCode || '—' },
    { key: 'creditTermDays', header: 'Hạn công nợ', width: '130px', text: (r) => r.creditTermDays == null ? '—' : r.creditTermDays > 0 ? `${r.creditTermDays} ngày` : 'Trả trước' },
  ];
  const validQty = (v: string) => Number(v) > 0 && Number(v) <= 999999999999999 && Number.isInteger(Number(v));
  const validPct = (v: string) => Number(v) >= 1 && Number(v) <= 100 && Number(Number(v).toFixed(2)) === Number(v);
  const invalidRows = !rows.length || rows.some((r) => !r.productId || !validQty(r.minimumQuantity) || !validPct(r.discountPercent)) || new Set(rows.map((r) => r.productId)).size !== rows.length;
  const invalid = name.trim().length < 3 || name.trim().length > 200 || !from || (!draft && from < today) || !to || to < from ||
    (mode === 'PerSku' ? invalidRows : (!productIds.length && !draft?.categoryIds.length) || !validQty(minQty) || !validPct(pct));
  const update = (productId: string, patch: Partial<RuleRow>) => setRows(r => r.map(x => x.productId === productId ? { ...x, ...patch } : x));
  const submit = async (activateOnSave: boolean) => {
    setTried(true);
    if (invalid || create.isPending) return;
    try {
      const input: Omit<PromoInput, 'requestId'> = { name: name.trim(), campaignMode: mode,
        minimumQuantity: mode === 'PerSku' ? Math.min(...rows.map((r) => Number(r.minimumQuantity))) : Number(minQty),
        discountPercent: mode === 'PerSku' ? Math.max(...rows.map((r) => Number(r.discountPercent))) : Number(pct),
        productRules: mode === 'PerSku' ? rows.map((r) => ({ productId: r.productId, minimumQuantity: Number(r.minimumQuantity), discountPercent: Number(r.discountPercent) })) : [],
        startAt: `${from}T00:00:00+07:00`, endAt: `${to}T23:59:59.999+07:00`,
        productIds: mode === 'PerSku' ? rows.map((r) => r.productId) : productIds, categoryIds: mode === 'ProductGroup' ? draft?.categoryIds ?? [] : [], retailerIds, activateOnSave };
      const signature = JSON.stringify(input);
      if (submission.current?.signature !== signature)
        submission.current = { signature, requestId: crypto.randomUUID() };
      const saved = await create.mutateAsync({ ...input, requestId: submission.current.requestId });
      navigate(`/promos/${saved.id}`);
    } catch { /* Keep the form and show the server error. */ }
  };
  return <>
    <PageHeader back={draft ? `/promos/${draft.id}` : "/promos"} title={draft ? `Chỉnh sửa bản nháp · ${draft.code}` : "Tạo khuyến mãi"} subtitle="Mỗi dòng sản phẩm nhận một chương trình đủ điều kiện có mức giảm cao nhất. Giảm HSD được tính sau khi chọn lô hàng." />
    <Card title="Thông tin chung"><div className="form-grid cols-2">
      <FormField label="Tên chương trình" required><Input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
      <FormField label="Loại chương trình"><Select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} options={[{ value: 'PerSku', label: 'Loại 1 · Theo từng SKU' }, { value: 'ProductGroup', label: 'Loại 2 · Theo nhóm sản phẩm' }]} /></FormField>
      <FormField label="Hiệu lực từ" required><DateInput required min={draft ? undefined : today} value={from} onChange={setFrom} aria-label="Hiệu lực từ" /></FormField>
      <FormField label="Hiệu lực đến" required><DateInput required min={from || today} value={to} onChange={setTo} aria-label="Hiệu lực đến" /></FormField>
    </div></Card>
    <Card className="promo-form-selection" title={mode === 'PerSku' ? 'Loại 1 · Điều kiện riêng cho từng SKU' : 'Loại 2 · Điều kiện theo nhóm sản phẩm'}>
      <DataTable urlState={false} title={`Sản phẩm đã thêm · ${selectedProductIds.length}`}
        actions={<Button variant="primary" aria-label="Thêm sản phẩm" onClick={() => setPicker('products')}>Thêm</Button>}
        columns={mode === 'PerSku' ? [...productColumns,
          { key: 'minimumQuantity', header: 'Số lượng tối thiểu', width: '180px', render: p => <Input
            aria-label={`Số lượng tối thiểu ${p.sku}`} type="number" min={1} step={1}
            value={rows.find(r => r.productId === p.id)?.minimumQuantity ?? ''}
            onChange={e => update(p.id, { minimumQuantity: e.target.value })} /> },
          { key: 'discountPercent', header: 'Phần trăm giảm', width: '150px', render: p => <Input
            aria-label={`Phần trăm giảm ${p.sku}`} type="number" min={1} max={100} step="0.01"
            value={rows.find(r => r.productId === p.id)?.discountPercent ?? ''}
            onChange={e => update(p.id, { discountPercent: e.target.value })} /> },
        ] : productColumns} rows={selectedProducts} rowKey={p => p.id} searchPlaceholder="Mã hoặc tên sản phẩm…"
        loading={products.isLoading} error={products.error} emptyText="Chưa thêm sản phẩm. Nhấn Thêm để tìm kiếm và chọn SKU."
        rowActionsWidth="100px" rowActions={p => <Button size="sm" onClick={() => mode === 'PerSku'
          ? setRows(items => items.filter(r => r.productId !== p.id))
          : setProductIds(ids => ids.filter(id => id !== p.id))}>Bỏ chọn</Button>} />
      {mode === 'PerSku' ? <p className="muted small">Ví dụ SKU001 từ 50 thùng giảm 5%, SKU002 từ 30 thùng giảm 7%. Số lượng của SKU khác không được cộng để đạt ngưỡng.</p> : <>
      <div className="form-grid cols-2" style={{ marginTop: 16 }}>
        <FormField label="Tổng số lượng tối thiểu của nhóm" required><Input type="number" min={1} step={1} value={minQty} onChange={(e) => setMinQty(e.target.value)} /></FormField>
        <FormField label="Phần trăm giảm chung" required><Input type="number" min={1} max={100} value={pct} onChange={(e) => setPct(e.target.value)} /></FormField>
      </div>
      <p className="muted small">Chỉ cộng số lượng các SKU được chọn trong cùng một đơn. Đạt ngưỡng thì giảm cho từng dòng thuộc nhóm.</p>
      </>}
    </Card>
    {products.isLoading && <Callout>Đang tải sản phẩm…</Callout>}
    {products.error && <Callout tone="danger">{errorMessage(products.error)}</Callout>}
    <Card className="promo-form-selection" title="Khách hàng được hưởng ưu đãi">
      <p className="muted small">Không chọn cửa hàng nào là áp dụng cho tất cả cửa hàng đủ điều kiện. Đơn đã chốt không tự thay đổi khi kích hoạt khuyến mãi.</p>
      <div className="promo-retailer-picker">
      <DataTable urlState={false} title={`Cửa hàng đã thêm · ${retailerIds.length}`}
        actions={<Button variant="primary" aria-label="Thêm khách hàng" onClick={() => setPicker('retailers')}>Thêm</Button>}
        columns={retailerColumns} rows={(retailers.data ?? []).filter((r) => retailerIds.includes(r.id))}
        loading={retailers.isLoading} error={retailers.error}
        rowKey={(r) => r.id} searchPlaceholder="Mã hoặc tên cửa hàng…"
        emptyText="Chưa thêm cửa hàng: áp dụng cho tất cả cửa hàng đủ điều kiện."
        rowActionsWidth="100px" rowActions={(r) => <Button size="sm" onClick={() => setRetailerIds((ids) => ids.filter((id) => id !== r.id))}>Bỏ chọn</Button>} />
      </div>
    </Card>
    {picker === 'products' && <PromoSelectionModal title="Chọn sản phẩm áp dụng" rows={prods}
      columns={[...productColumns.map(column => ({ ...column, sortable: true })),
        { key: 'categoryName', header: 'Danh mục sản phẩm', width: '220px', text: categoryName, sortable: true }]}
      filterColumn={{ key: 'categoryName', value: p => p.categoryCode || categoryName(p) }}
      selectedIds={selectedProductIds} rowLabel={p => `${p.sku} · ${p.name}`}
      searchPlaceholder="Tìm mã SKU, tên sản phẩm hoặc danh mục…" loading={products.isLoading} error={products.error}
      onApply={applyProducts} onCancel={() => setPicker(null)} />}
    {picker === 'retailers' && <PromoSelectionModal bulkSelection title="Chọn khách hàng được hưởng ưu đãi"
      rows={retailers.data?.filter(r => r.status === 'Active')}
      columns={retailerColumns.map(column => ({ ...column, sortable: ['code', 'name', 'salesGroupCode'].includes(column.key) }))}
      filterColumn={{ key: 'salesGroupCode', value: r => r.salesGroupCode || '—' }}
      selectedIds={retailerIds} rowLabel={r => `${r.code} · ${r.name}`}
      searchPlaceholder="Tìm mã, tên, số điện thoại hoặc địa chỉ cửa hàng…" loading={retailers.isLoading} error={retailers.error}
      onApply={ids => { setRetailerIds(ids); setPicker(null); }} onCancel={() => setPicker(null)} />}
    <Callout>Nhập phần trăm được giảm: giảm 10% thì nhập 10. “Mua 10 giảm tiền tương đương 1” tương đương giảm 10%, không phải 90%.</Callout>
    {tried && invalid && <Callout tone="danger">Nhập tên từ 3–200 ký tự, ngày hiệu lực hợp lệ và đầy đủ sản phẩm, số thùng nguyên dương, phần trăm giảm từ 1–100. Không chọn trùng SKU.</Callout>}
    {create.error && <Callout tone="danger">{errorMessage(create.error)}</Callout>}
    <div className="row" style={{ justifyContent: 'flex-end' }}><Button onClick={() => navigate(draft ? `/promos/${draft.id}` : '/promos')}>Hủy</Button><Button disabled={create.isPending} onClick={() => submit(false)}>Lưu nháp</Button><Button variant="primary" loading={create.isPending} onClick={() => submit(true)}>Lưu và kích hoạt</Button></div>
  </>;
}
