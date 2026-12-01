import { useState } from 'react';
import { PalletCamera } from './PalletCamera';

export function PalletScanInput({ label, target = 'pallet', disabled, onScan }: { label: string; target?: 'pallet' | 'thùng'; disabled: boolean; onScan: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  async function scan(value: string) {
    if (disabled || !value.trim()) return;
    try { setError(''); await onScan(value.trim()); setCode(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không đối chiếu được mã.'); }
  }
  return <div className="warehouse-pallet-scan">
    <p><b>{label}</b></p>
    <PalletCamera disabled={disabled} target={target} onScan={scan} description="Quét chỉ đối chiếu mã. Kiểm tra kết quả và xác nhận riêng để lưu thao tác." />
    <form className="row-wrap" onSubmit={e => { e.preventDefault(); if (code.trim() && !disabled) void scan(code); }}>
      <label className="lbl">{label}<input className="inp" autoComplete="off" value={code} disabled={disabled} onChange={e => setCode(e.target.value)} placeholder="Quét bằng máy đọc hoặc nhập mã" /></label>
      <button className="btn" type="submit" disabled={disabled || !code.trim()}>Đối chiếu mã</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </div>;
}
