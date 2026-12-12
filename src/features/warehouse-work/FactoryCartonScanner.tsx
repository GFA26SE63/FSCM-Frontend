import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { graphql } from '@/shared/api/graphql';
import { errorMessage } from '@/shared/api/errors';
import { Callout } from '@/shared/ui';
import { useToast } from '@/shared/ui/Toast';
import { PalletCamera } from './PalletCamera';

export function FactoryCartonScanner({ documentId, lineCode, originalLineCode, lot, sku, disabled, onCode }: {
  documentId: string;
  lineCode: string;
  originalLineCode?: string;
  lot?: string;
  sku?: string;
  disabled: boolean;
  onCode: (code: string) => void;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState('');

  async function scan(value: string) {
    setError('');
    const code = value.trim();
    if (!/^CID-[^\s,;]+$/i.test(code)) {
      setError('Hãy quét tem QR thùng carton (CID).');
      return;
    }
    try {
      const codes = await client.fetchQuery({
        queryKey: ['factory-receipt-carton-codes', documentId, lineCode, originalLineCode],
        queryFn: () => graphql<{ warehouseReceiptCartonCodes: string[] }>(`
          query FactoryReceiptCartonCodes($id: UUID!, $lineCode: String!, $originalLineCode: String) {
            warehouseReceiptCartonCodes(id: $id, lineCode: $lineCode, originalLineCode: $originalLineCode)
          }
        `, { id: documentId, lineCode, originalLineCode }).then(data => data.warehouseReceiptCartonCodes),
        staleTime: 60_000,
      });
      const matched = codes.find(expected => expected.toUpperCase() === code.toUpperCase());
      if (!matched) {
        setError('Thùng không thuộc dòng lô đang nhận hoặc đã được nhập trước đó.');
        return;
      }
      onCode(matched);
      toast.showLatest(['Đã quét ' + matched, sku, lot].filter(Boolean).join(' · '), 5000);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return <>
    <PalletCamera target="thùng" continuous disabled={disabled || !lineCode} onScan={scan}
      description="Quét liên tục các tem CID của dòng lô đang kiểm đếm. Bấm Dừng camera để tạm nghỉ." />
    {error && <Callout tone="warn">{error}</Callout>}
  </>;
}
