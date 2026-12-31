import { ListExcelButton } from '@/shared/ui/ListExcelButton';
import { useParams } from '@/shared/router/compat';
import { Card, Fields, PageHeader, QueryState, SimpleTable, StatusChip } from '@/shared/ui';
import { formatCases, formatDate, formatDateTime, formatMoney } from '@/shared/lib';
import { useDisposal } from '../hooks';
import { disposalTargetNames, type DisposalLine } from '../types';

function DisposalTarget({ line }: { line: DisposalLine }) {
  const targetCode = line.targetCode || line.batchCode;
  const targetName = disposalTargetNames[line.targetKind ?? 'Batch'] ?? 'Đối tượng';
  const cartonCodes = line.cartonCodes?.filter(code => code !== targetCode) ?? [];

  return (
    <>
      <div className="muted small">{targetName}</div>
      <strong>{targetCode}</strong>
      {line.batchCode !== targetCode && <div className="muted small">Lô hàng · {line.batchCode}</div>}
      {cartonCodes.length > 0 && (
        <details>
          <summary>Tem QR đã hủy ({cartonCodes.length})</summary>
          <ul>{cartonCodes.map(code => <li key={code}>{code}</li>)}</ul>
        </details>
      )}
    </>
  );
}

export function DisposalDetailPage() {
  const { code = '' } = useParams();
  const query = useDisposal(code);
  return (
    <QueryState query={query}>
      {(d) => (
        <>
          <PageHeader back="/disposal" title={`Phiếu hủy ${d.code}`} subtitle={d.warehouseName} chips={<StatusChip domain="disposal" value="Disposed" />} />
          <Card title="Thông tin">
            <Fields cols={3} items={[
              { label: 'Kho', value: d.warehouseName },
              { label: 'Thời gian', value: formatDateTime(d.createdAt) },
              { label: 'Người lập', value: d.createdBy },
              { label: 'Lý do', value: d.reason },
              { label: 'Hình thức', value: d.method },
              { label: 'Tổng SL / giá trị', value: `${formatCases(d.totalQty)} · ${formatMoney(d.totalValue)}` },
            ]} />
          </Card>
          <Card title="Hàng đã hủy" flush actions={<ListExcelButton title="Hàng đã hủy" disabled={!d.lines.length}
            headers={['Đối tượng', 'Mã lô', 'SKU', 'Sản phẩm', 'HSD', 'Số lượng']}
            rows={() => d.lines.map(line => [line.targetCode || line.batchCode, line.batchCode, line.sku, line.productName, line.expiry, line.qty])} />}>
            <SimpleTable
              rows={d.lines}
              columns={[
                { header: 'Đối tượng đã hủy', cell: (line) => <DisposalTarget line={line} /> },
                { header: 'SKU', cell: (l) => `${l.sku} · ${l.productName}` },
                { header: 'HSD', cell: (l) => formatDate(l.expiry) },
                { header: 'Số lượng', align: 'right', cell: (l) => formatCases(l.qty) },
              ]}
            />
          </Card>
        </>
      )}
    </QueryState>
  );
}
