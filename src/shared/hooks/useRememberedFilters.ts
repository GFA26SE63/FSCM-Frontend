import { useEffect, useState } from 'react';

/** Keep each account's most recent report filters when navigating away in this tab. */
export function useRememberedFilters<T extends object>(account: string | undefined, report: string, defaults: () => T) {
  const key = account ? `fscm.report-filters:${account}:${report}` : '';
  const [filters, setFilters] = useState<T>(() => {
    const initial = defaults();
    if (!key) return initial;
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? { ...initial, ...saved } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    if (!key) return;
    try { sessionStorage.setItem(key, JSON.stringify(filters)); } catch { /* Filters still work without storage. */ }
  }, [filters, key]);
  return [filters, setFilters, () => setFilters(defaults())] as const;
}
