import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadExcel, type ExcelCell } from '../lib/excel';
import { errorMessage } from '../api/errors';
import { Button } from './Button';

export function ListExcelButton({ title, headers, rows, disabled }: {
  title: string;
  headers: string[];
  rows: () => ExcelCell[][] | Promise<ExcelCell[][]>;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function exportList() {
    setBusy(true);
    setError('');
    try {
      const data = await rows();
      await downloadExcel(title + '.xlsx', [{ name: 'Dữ liệu', title, blocks: [{ columns: headers.map(header => ({ header })), rows: data }] }]);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Button loading={busy} disabled={disabled} onClick={() => void exportList()}>
      {!busy && <Download size={16} aria-hidden />} Xuất Excel
    </Button>
    {error && <span className="field-err" role="alert">{error}</span>}
  </>;
}
