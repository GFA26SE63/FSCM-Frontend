import { useMemo, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';

export interface ScannedCarton {
  code: string;
  damaged: boolean;
  location?: string;
  reason?: string;
}

export function useCartonScanDraft(key: string, enabled = true) {
  const [drafts, setDrafts] = useState<Record<string, ScannedCarton[]>>({});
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
  const update = (change: (current: ScannedCarton[]) => ScannedCarton[]) => setDrafts(current => ({
    ...current, [storageKey]: change(current[storageKey] ?? restored),
  }));
  const add = (code: string) => update(current => current.some(row => row.code === code)
    ? current : [...current, { code, damaged: false }]);
  const mark = (code: string, change: Partial<ScannedCarton>) => update(current =>
    current.map(row => row.code === code ? { ...row, ...change } : row));
  const remove = (code: string) => update(current => current.filter(row => row.code !== code));
  const save = () => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(rows));
      return true;
    } catch {
      return false;
    }
  };
  const clear = () => {
    try { sessionStorage.removeItem(storageKey); } catch { /* Keep the current form usable. */ }
    update(() => []);
  };
  return { rows, add, mark, remove, save, clear };
}

