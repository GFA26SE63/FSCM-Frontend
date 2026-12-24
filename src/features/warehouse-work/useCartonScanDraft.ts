import { useMemo, useRef, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';

export interface ScannedCarton {
  code: string;
  damaged: boolean;
  location?: string;
  reason?: string;
}

export function useCartonScanDraft(key: string, enabled = true) {
  const [drafts, setDrafts] = useState<Record<string, ScannedCarton[]>>({});
  const latest = useRef<Record<string, ScannedCarton[]>>({});
  const [failedKey, setFailedKey] = useState<string>();
  const { user } = useAuth();
  const storageKey = 'factory-carton-scan:' + user?.id + ':' + key;
  const restored = useMemo((): ScannedCarton[] => {
    if (!enabled) return [];
    try {
      const raw = sessionStorage.getItem(storageKey);
      const rows = raw ? JSON.parse(raw) : [];
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }, [enabled, storageKey]);
  const rows = drafts[storageKey] ?? restored;
  const update = (change: (current: ScannedCarton[]) => ScannedCarton[]) => {
    if (!enabled) return;
    const next = change(latest.current[storageKey] ?? restored);
    latest.current[storageKey] = next;
    setDrafts(current => ({ ...current, [storageKey]: next }));
    try {
      if (next.length) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
      setFailedKey(previous => previous === storageKey ? undefined : previous);
    } catch {
      setFailedKey(storageKey);
    }
  };
  const add = (code: string) => update(current => current.some(row => row.code === code)
    ? current : [...current, { code, damaged: false }]);
  const mark = (code: string, change: Partial<ScannedCarton>) => update(current =>
    current.map(row => row.code === code ? { ...row, ...change } : row));
  const remove = (code: string) => update(current => current.filter(row => row.code !== code));
  const clear = () => update(() => []);
  return { rows, add, mark, remove, clear, saveError: failedKey === storageKey };
}

