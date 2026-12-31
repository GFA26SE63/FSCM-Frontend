import { useState } from 'react';
import { Printer } from 'lucide-react';
import { http } from '@/shared/api/http';
import { Button, Callout } from '@/shared/ui';
import { formatInvoicePrintDocument } from './invoicePrintDocument';

export function InvoicePrintButton({ invoice }: { invoice: { id: string; executionOrderId: string } }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function print() {
    // Open synchronously, like receipt/issue printing, so popup blockers do not discard it.
    const win = window.open('', '_blank');
    if (!win) { setError('Cho phép mở cửa sổ mới để in hóa đơn.'); return; }
    setBusy(true);
    setError('');
    try {
      const { data } = await http.get<string>(`/orders/${encodeURIComponent(invoice.executionOrderId)}/delivery-plan/invoices/${encodeURIComponent(invoice.id)}/print`, { responseType: 'text' });
      if (typeof data !== 'string' || !data.toLowerCase().includes('<html')) throw new Error('Bản in từ máy chủ không hợp lệ.');
      win.document.open();
      win.document.write(formatInvoicePrintDocument(data));
      win.document.close();
    } catch (e) {
      win.close();
      setError(e instanceof Error ? e.message : 'Không mở được bản in hóa đơn. Vui lòng thử lại.');
    } finally { setBusy(false); }
  }
  return <>
    <Button loading={busy} onClick={() => void print()}><Printer size={16} aria-hidden /> In / Lưu PDF hóa đơn</Button>
    {error && <Callout tone="warn">{error}</Callout>}
  </>;
}
