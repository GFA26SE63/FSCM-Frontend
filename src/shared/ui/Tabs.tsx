import type { KeyboardEvent, ReactNode } from 'react';

export interface TabItem<K extends string = string> {
  key: K;
  label: string;
  compactLabel?: string;
  icon?: ReactNode;
  count?: number;
}

interface TabsProps<K extends string> {
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  /** "pills" = filled buttons as in the prototype trace modal. */
  variant?: 'line' | 'pills';
}

export function Tabs<K extends string>({ items, value, onChange, variant = 'line' }: TabsProps<K>) {
  const pills = variant === 'pills';
  const selected = Math.max(0, items.findIndex(t => t.key === value));
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = items.length - 1;
    const next = { ArrowLeft: index === 0 ? last : index - 1, ArrowRight: index === last ? 0 : index + 1,
      Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
    onChange(items[next].key);
  }
  return (
    <div className={pills ? 'pills' : 'tabs'} role="tablist">
      {items.map((t, i) => (
        <button key={t.key} type="button" role="tab" aria-selected={t.key === value} tabIndex={i === selected ? 0 : -1}
          className={`${pills ? 'pill' : 'tab'}${t.key === value ? ' active' : ''}`}
          aria-label={t.compactLabel ? t.label : undefined}
          onKeyDown={event => move(event, i)} onClick={() => onChange(t.key)}>
          {t.icon}
          {t.compactLabel ? <><span className="tab-full-label">{t.label}</span><span className="tab-compact-label">{t.compactLabel}</span></> : t.label}
          {t.count != null && (pills ? ` (${t.count})` : <span className="count">{t.count}</span>)}
        </button>
      ))}
    </div>
  );
}
