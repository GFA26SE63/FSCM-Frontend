import { useState, useMemo } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import {
  ActionDropdown,
  Button,
  Callout,
  Card,
  Chip,
  ConfirmDialog,
  Input,
  Select,
  SimpleTable,
} from '@/shared/ui';
import { errorMessage } from '@/shared/api/errors';
import { formatNumber } from '@/shared/lib';
import { productApi } from '@/features/products/api';
import {
  useDeleteMlor,
  useRetailerMlorConfigs,
  useResolveMlor,
  useSetMlor,
} from '../hooks';
import { retailerApi } from '../api';
import type { MlorConfigItem, Retailer } from '../types';
import { MlorTargetPicker } from './MlorTargetPicker';

/**
 * A rule being typed into a row of its table, saved with that row's Lưu button: a new empty row
 * (Thêm), or an existing row turned editable in place (Sửa, `editing` set; its target stays fixed).
 */
interface MlorDraft { scope: 'category' | 'product'; targetId: string; ratioPercent: string; hours: string; editing?: MlorConfigItem }
const DRAFT_ROW = { draft: true } as const;
type MlorRow = MlorConfigItem | typeof DRAFT_ROW;
const isDraft = (row: MlorRow): row is typeof DRAFT_ROW => 'draft' in row;

interface RetailerMlorTabProps {
  retailer: Retailer;
}

export function RetailerMlorTab({ retailer }: RetailerMlorTabProps) {
  const { user } = useAuth();
  const mayRead = can(user, 'mlor.read');
  const mayManage = can(user, 'mlor.manage');

  const retailerId = retailer.id || retailer.code;

  const configsQuery = useRetailerMlorConfigs(retailerId, mayRead);
  const productsQuery = useQuery({
    queryKey: ['products', 'all-for-mlor'],
    queryFn: productApi.listAll,
    enabled: mayRead,
  });
  const categoriesQuery = useQuery({
    queryKey: ['categories', 'all-for-mlor'],
    queryFn: productApi.categories,
    enabled: mayRead,
  });

  const deleteMlor = useDeleteMlor(retailerId);
  const saveMlor = useSetMlor(retailerId);
  const [draft, setDraft] = useState<MlorDraft | null>(null);
  const [draftError, setDraftError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  // Dialog states
  const [deletingConfig, setDeletingConfig] = useState<MlorConfigItem | null>(null);

  // Tra cứu quy tắc áp dụng
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const resolutionQuery = useResolveMlor(retailerId, selectedProductId, Boolean(selectedProductId));

  const allConfigs = useMemo(() => configsQuery.data ?? [], [configsQuery.data]);
  const categoryConfigs = useMemo(
    () => allConfigs.filter((c) => Boolean(c.productCategoryId) && !c.productId),
    [allConfigs],
  );
  const productConfigs = useMemo(
    () => allConfigs.filter((c) => Boolean(c.productId)),
    [allConfigs],
  );

  const categories = categoriesQuery.data ?? [];
  const products = productsQuery.data ?? [];

  if (!mayRead) {
    return (
      <Callout tone="warn">
        Bạn không có quyền xem cấu hình yêu cầu hạn sử dụng (yêu cầu HSD tối thiểu).
      </Callout>
    );
  }

  if (configsQuery.isLoading) return <Callout tone="info">Đang tải yêu cầu hạn sử dụng…</Callout>;
  if (configsQuery.error) return <Callout tone="danger">Không tải được yêu cầu hạn sử dụng.
    <Button size="sm" onClick={() => { void configsQuery.refetch(); }}>Thử lại</Button>
  </Callout>;

  const lookupsReady = productsQuery.isSuccess && categoriesQuery.isSuccess;

  const productOptions = products.map((p) => ({
    value: p.id,
    label: `${p.sku} · ${p.name}`,
  }));

  const scopeKey = (scope: MlorDraft['scope']) => scope === 'category' ? 'productCategoryId' : 'productId';
  const occupiedIds = (scope: MlorDraft['scope']) =>
    new Set(allConfigs.filter((rule) => rule.isActive).map((rule) => rule[scopeKey(scope)]));
  const targetsFor = (scope: MlorDraft['scope']) => {
    const occupied = occupiedIds(scope);
    return scope === 'category'
      ? categories.filter((c) => !occupied.has(c.id)).map((c) => ({ id: c.id, code: c.code, name: c.name }))
      : products.filter((p) => !occupied.has(p.id)).map((p) => ({ id: p.id, code: p.sku, name: p.name }));
  };
  const startDraft = (scope: MlorDraft['scope']) => {
    setDraft({ scope, targetId: '', ratioPercent: '', hours: '' });
    setDraftError('');
  };
  const startEdit = (config: MlorConfigItem) => {
    const scope = config.productId ? 'product' : 'category';
    setDraft({
      scope, editing: config, targetId: config[scopeKey(scope)] ?? '',
      ratioPercent: String(config.minimumLifeRatio * 100),
      hours: config.minimumLifeHours == null ? '' : String(config.minimumLifeHours),
    });
    setDraftError('');
  };
  const cancelDraft = () => { setDraft(null); setDraftError(''); };
  /** The row shows inputs: the new empty row, or the existing row being edited. */
  const isEditingRow = (r: MlorRow) => isDraft(r) || (!!draft?.editing && draft.editing.id === r.id);

  // Same checks as MlorRuleDialog; the server still validates and owns the saved rule.
  const draftProblem = (d: MlorDraft): string | undefined => {
    if (!d.targetId) return d.scope === 'category' ? 'Chọn danh mục sản phẩm.' : 'Chọn SKU.';
    if (!d.editing && occupiedIds(d.scope).has(d.targetId)) return 'Đã có yêu cầu HSD cho lựa chọn này. Hãy dùng nút Sửa ở dòng tương ứng.';
    const ratio = Number(d.ratioPercent);
    if (d.ratioPercent.trim() === '' || !Number.isFinite(ratio) || ratio <= 0 || ratio >= 100) return 'Tỷ lệ phải lớn hơn 0% và nhỏ hơn 100%.';
    if (d.scope === 'product' && d.hours.trim() !== '') {
      const hours = Number(d.hours);
      if (!Number.isInteger(hours) || hours < 0) return 'Số giờ phải là số nguyên không âm.';
      const product = products.find((p) => p.id === d.targetId);
      if (product && hours > product.shelfLifeHours) return `Không vượt quá hạn dùng sản phẩm (${product.shelfLifeHours} giờ).`;
    }
    return undefined;
  };
  const saveDraft = async () => {
    if (!draft) return;
    const problem = draftProblem(draft);
    setDraftError(problem ?? '');
    if (problem) return;
    const key = scopeKey(draft.scope);
    try {
      // Editing keeps the original scope; POST replaces its active rule and retains history.
      if (!draft.editing) {
        const latest = await retailerApi.mlorConfigs(retailerId);
        if (latest.some((rule) => rule.isActive && rule[key] === draft.targetId)) {
          setDraftError('Danh mục hoặc sản phẩm này đã có yêu cầu HSD. Hãy tải lại và dùng nút Sửa ở dòng tương ứng.');
          return;
        }
      }
      await saveMlor.mutateAsync({
        retailerId, [key]: draft.targetId,
        minimumLifeRatio: Number(draft.ratioPercent) / 100,
        minimumLifeHours: draft.scope === 'product' && draft.hours.trim() !== '' ? Number(draft.hours) : null,
      });
      cancelDraft();
    } catch (error) {
      setDraftError(errorMessage(error));
    }
  };
  const draftTarget = draft ? targetsFor(draft.scope).find((t) => t.id === draft.targetId) : undefined;
  const rowsFor = (scope: MlorDraft['scope'], configs: MlorConfigItem[]): MlorRow[] =>
    draft?.scope === scope && !draft.editing ? [DRAFT_ROW, ...configs] : configs;
  const draftPickerCell = (scope: MlorDraft['scope']) => (
    <button type="button" className="inp" style={{ textAlign: 'left', cursor: 'pointer' }}
      onClick={() => setPickerOpen(true)} disabled={saveMlor.isPending}>
      {draftTarget ? <b>{draftTarget.code}</b> : <span className="muted">{scope === 'category' ? 'Chọn danh mục…' : 'Chọn SKU…'}</span>}
    </button>
  );
  const draftRatioCell = () => (
    <Input type="number" step="any" min={0} max={100} placeholder="%" aria-label="Tỷ lệ HSD tối thiểu (%)"
      style={{ textAlign: 'right' }} value={draft?.ratioPercent ?? ''} disabled={saveMlor.isPending}
      onChange={(e) => setDraft((d) => d && { ...d, ratioPercent: e.target.value })} />
  );
  const draftHoursCell = () => (
    <Input type="number" min={0} step={1} placeholder="Tùy chọn" aria-label="HSD tối thiểu (giờ)"
      style={{ textAlign: 'right' }} value={draft?.hours ?? ''} disabled={saveMlor.isPending}
      onChange={(e) => setDraft((d) => d && { ...d, hours: e.target.value })} />
  );
  const draftActionsCell = () => (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
      <Button size="sm" variant="primary" loading={saveMlor.isPending} onClick={() => { void saveDraft(); }}>Lưu</Button>
      <Button size="sm" disabled={saveMlor.isPending} onClick={cancelDraft}>Hủy</Button>
    </div>
  );
  const draftErrorFor = (scope: MlorDraft['scope']) =>
    draft?.scope === scope && draftError ? <div style={{ padding: '0 16px 12px' }}><Callout tone="danger">{draftError}</Callout></div> : null;

  return (
    <div className="stack retailer-mlor-tab" style={{ gap: '20px' }}>
      {(configsQuery.isLoading || productsQuery.isLoading || categoriesQuery.isLoading) &&
        <Callout tone="info">Đang tải yêu cầu hạn sử dụng và danh mục sản phẩm…</Callout>}
      {(configsQuery.error || productsQuery.error || categoriesQuery.error) &&
        <Callout tone="danger">Không tải đầy đủ yêu cầu hạn sử dụng hoặc danh mục sản phẩm. Vui lòng tải lại trước khi chỉnh sửa.</Callout>}

      {/* 1. Yêu cầu theo danh mục */}
      <Card
        title="1. Áp dụng theo danh mục"
        actions={
          mayManage ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!lookupsReady}
              onClick={() => startDraft('category')}
            >
              + Thêm yêu cầu theo danh mục
            </Button>
          ) : undefined
        }
        flush
      >
        <SimpleTable
          rows={rowsFor('category', categoryConfigs)}
          empty="Chưa có yêu cầu hạn sử dụng theo danh mục nào cho nhà bán lẻ này."
          columns={[
            {
              header: 'Mã danh mục',
              width: '140px',
              cell: (r) => isDraft(r) ? draftPickerCell('category') : r.categoryCode || '—',
            },
            {
              header: 'Tên danh mục',
              cell: (r) => isDraft(r) ? draftTarget?.name ?? '—' : r.categoryName || '—',
            },
            {
              header: 'Tỷ lệ HSD tối thiểu',
              align: 'right',
              width: '160px',
              cell: (r) => isDraft(r) || isEditingRow(r) ? draftRatioCell() : `${(r.minimumLifeRatio * 100).toFixed(0)}% (${formatNumber(r.minimumLifeRatio, 2)})`,
            },
            {
              header: 'HSD tối thiểu (giờ)',
              align: 'right',
              width: '160px',
              cell: (r) => isDraft(r) ? '—' : (r.minimumLifeHours != null ? `${r.minimumLifeHours} giờ` : '—'),
            },
            {
              header: 'Thao tác',
              align: 'right',
              width: '140px',
              cell: (r) => isDraft(r) || isEditingRow(r) ? draftActionsCell() :
                mayManage ? (
                  <ActionDropdown showDisabledItems items={[
                    { key: 'edit', label: 'Sửa', icon: <Pencil size={16} />, disabled: !lookupsReady, onClick: () => startEdit(r) },
                    { key: 'delete', label: 'Xóa', icon: <Trash2 size={16} />, color: 'var(--c-danger)', onClick: () => setDeletingConfig(r) },
                  ]} />
                ) : null,
            },
          ]}
        />
        {draftErrorFor('category')}
      </Card>

      {/* 2. Yêu cầu riêng theo sản phẩm */}
      <Card
        title="2. Yêu cầu riêng theo sản phẩm"
        actions={
          mayManage ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!lookupsReady}
              onClick={() => startDraft('product')}
            >
              + Thêm yêu cầu theo sản phẩm
            </Button>
          ) : undefined
        }
        flush
      >
        <SimpleTable
          rows={rowsFor('product', productConfigs)}
          empty="Chưa có yêu cầu riêng theo sản phẩm (SKU) nào cho nhà bán lẻ này."
          columns={[
            {
              header: 'SKU',
              width: '150px',
              cell: (r) => isDraft(r) ? draftPickerCell('product') : r.productSku || '—',
            },
            {
              header: 'Tên sản phẩm',
              cell: (r) => isDraft(r) ? draftTarget?.name ?? '—' : r.productName || '—',
            },
            {
              header: 'Tỷ lệ HSD tối thiểu',
              align: 'right',
              width: '160px',
              cell: (r) => isDraft(r) || isEditingRow(r) ? draftRatioCell() : `${(r.minimumLifeRatio * 100).toFixed(0)}% (${formatNumber(r.minimumLifeRatio, 2)})`,
            },
            {
              header: 'HSD tối thiểu (giờ)',
              align: 'right',
              width: '160px',
              cell: (r) => isDraft(r) || isEditingRow(r) ? draftHoursCell() : (r.minimumLifeHours != null ? `${r.minimumLifeHours} giờ` : '—'),
            },
            {
              header: 'Thao tác',
              align: 'right',
              width: '140px',
              cell: (r) => isDraft(r) || isEditingRow(r) ? draftActionsCell() :
                mayManage ? (
                  <ActionDropdown showDisabledItems items={[
                    { key: 'edit', label: 'Sửa', icon: <Pencil size={16} />, disabled: !lookupsReady, onClick: () => startEdit(r) },
                    { key: 'delete', label: 'Xóa', icon: <Trash2 size={16} />, color: 'var(--c-danger)', onClick: () => setDeletingConfig(r) },
                  ]} />
                ) : null,
            },
          ]}
        />
        {draftErrorFor('product')}
      </Card>

      {/* 3. Tra cứu quy tắc áp dụng */}
      <Card title="3. Tra cứu yêu cầu đang áp dụng">
        <div style={{ display: 'grid', gap: '16px' }}>
          <p className="muted" style={{ margin: 0 }}>
            Chọn một sản phẩm để kiểm tra quy tắc hạn sử dụng thực tế sẽ được áp dụng cho nhà bán lẻ theo thứ bậc ưu tiên.
          </p>

          <div style={{ maxWidth: '450px' }}>
            <label className="lbl">
              Chọn sản phẩm cần tra cứu
              <Select
                value={selectedProductId}
                options={[
                  { value: '', label: '-- Chọn sản phẩm để kiểm tra kết quả áp dụng --' },
                  ...productOptions,
                ]}
                onChange={(e) => setSelectedProductId(e.target.value)}
              />
            </label>
          </div>

          {selectedProductId && (
            <div
              style={{
                background: 'var(--surface-subtle, #f8f9fa)',
                padding: '16px',
                borderRadius: '8px',
                border: '1px solid var(--border-color, #e5e7eb)',
              }}
            >
              {resolutionQuery.isLoading && <div>Đang kiểm tra yêu cầu hạn sử dụng...</div>}
              {resolutionQuery.error && (
                <Callout tone="danger">
                  Chưa thể xác định yêu cầu hạn sử dụng đang áp dụng cho sản phẩm này. Vui lòng thử lại sau.
                </Callout>
              )}
              {resolutionQuery.data && (
                <div style={{ display: 'grid', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '15px', fontWeight: 600 }}>Cấp độ ưu tiên đang áp dụng:</span>
                    {resolutionQuery.data.sourceScope === 'RetailerProduct' && (
                      <Chip tone="ok">Yêu cầu riêng theo sản phẩm (Mức cao nhất)</Chip>
                    )}
                    {resolutionQuery.data.sourceScope === 'RetailerCategory' && (
                      <Chip tone="info">Áp dụng theo danh mục (Mức 2)</Chip>
                    )}
                    {resolutionQuery.data.sourceScope === 'ProductDefault' && (
                      <Chip tone="neutral">Mặc định của sản phẩm (Mức cơ sở)</Chip>
                    )}
                    {!resolutionQuery.data.sourceScope && (
                      <Chip tone="warn">Không xác định nguồn</Chip>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginTop: '4px' }}>
                    <div>
                      <div className="muted" style={{ fontSize: '13px' }}>Tỷ lệ HSD tối thiểu</div>
                      <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--primary, #14655B)' }}>
                        {(resolutionQuery.data.minimumLifeRatio * 100).toFixed(0)}%
                      </div>
                    </div>
                    <div>
                      <div className="muted" style={{ fontSize: '13px' }}>Số giờ tối thiểu</div>
                      <div style={{ fontSize: '16px', fontWeight: 600 }}>
                        {resolutionQuery.data.minimumLifeHours != null
                          ? `${resolutionQuery.data.minimumLifeHours} giờ`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="muted" style={{ fontSize: '13px' }}>Phiên bản quy tắc</div>
                      <div style={{ fontSize: '16px', fontWeight: 600 }}>
                        {resolutionQuery.data.sourceVersion != null
                          ? `v${resolutionQuery.data.sourceVersion}`
                          : 'Mặc định'}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {draft && pickerOpen && (
        <MlorTargetPicker
          scope={draft.scope}
          targets={targetsFor(draft.scope)}
          selectedId={draft.targetId}
          onPick={(targetId) => { setDraft((d) => d && { ...d, targetId }); setPickerOpen(false); }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deletingConfig !== null}
        title="Xác nhận xóa cấu hình yêu cầu HSD tối thiểu"
        confirmLabel="Xóa cấu hình"
        danger
        onClose={() => setDeletingConfig(null)}
        onConfirm={async () => {
          if (!deletingConfig) return;
          await deleteMlor.mutateAsync(deletingConfig.id);
          setDeletingConfig(null);
        }}
        message={
          deletingConfig ? (
            <div>
              Bạn có chắc chắn muốn xóa cấu hình yêu cầu HSD tối thiểu cho{' '}
              <strong>
                {deletingConfig.productSku
                  ? `sản phẩm ${deletingConfig.productSku} - ${deletingConfig.productName}`
                  : `danh mục ${deletingConfig.categoryName || deletingConfig.categoryCode}`}
              </strong>{' '}
              (Tỷ lệ: {(deletingConfig.minimumLifeRatio * 100).toFixed(0)}%)?
            </div>
          ) : ''
        }
      />
    </div>
  );
}
