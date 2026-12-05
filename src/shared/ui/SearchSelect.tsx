import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { SelectOption } from './FormField';

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLocaleLowerCase();

/** Search labels while keeping only a known option's identifier in form state. */
export function SearchSelect({ value, options, onChange, placeholder = 'Tìm mã hoặc tên sản phẩm…', disabled, invalid, onQueryChange, ariaLabel, singlePick, retainSelection, searchable = true, inlineOptions }: {
  value: string; options: (SelectOption | string)[]; onChange: (value: string) => void;
  placeholder?: string; disabled?: boolean; invalid?: boolean;
  /** When set, the caller searches server-side, so options are shown as given. */
  onQueryChange?: (query: string) => void; ariaLabel?: string;
  /** Server search that closes after one choice and shows the chosen label (a filter, not a multi-add picker). */
  singlePick?: boolean;
  retainSelection?: boolean;
  searchable?: boolean;
  /** Let the enclosing panel scroll when the options are open. */
  inlineOptions?: boolean;
}) {
  const id = useId();
  const [query, setQueryState] = useState('');
  const setQuery = (q: string) => { setQueryState(q); onQueryChange?.(q); };
  // Server-side search keeps its text so the caller's results and paging stay in sync.
  const keep = searchable && !!onQueryChange && !singlePick;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const opts = options.map((o) => typeof o === 'string' ? { value: o, label: o } : o);
  const selected = opts.find((o) => o.value === value);
  const matches = opts.filter((o) => !o.disabled && (!searchable || onQueryChange || normalize(o.label).includes(normalize(query))));
  useEffect(() => {
    if (inlineOptions && open) {
      document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, id, inlineOptions, open]);
  // Server-search mode stays open so several items can be added in a row.
  const choose = (option: SelectOption) => { onChange(option.value); if (!keep) { setOpen(false); setQuery(''); } };
  const close = () => { setOpen(false); if (!keep) setQuery(''); };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLButtonElement>) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); close(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setActive(a => open ? Math.max(0, Math.min(matches.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))) : Math.max(0, matches.findIndex(o => o.value === value)));
    }
    if ((e.key === 'Enter' || (!searchable && e.key === ' ')) && open) {
      e.preventDefault();
      if (matches[active]) choose(matches[active]);
    }
  };
  const control = {
    className: `inp option-select-control${invalid ? ' invalid' : ''}`,
    role: 'combobox',
    'aria-label': ariaLabel,
    'aria-expanded': open,
    'aria-controls': id,
    'aria-activedescendant': open && matches[active] ? `${id}-${active}` : undefined,
    disabled,
    onBlur: close,
    onKeyDown,
  };
  return <div className="option-select">
    {searchable ? <input {...control} autoComplete="off" aria-autocomplete="list"
      placeholder={placeholder} value={open || keep ? query : selected?.label ?? ''}
      onFocus={() => { if (!keep) setQuery(''); setActive(0); setOpen(true); }}
      onClick={() => setOpen(true)}
      onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); if (value && !retainSelection) onChange(''); }} />
      : <button {...control} type="button" onClick={() => {
        setActive(Math.max(0, matches.findIndex(o => o.value === value)));
        setOpen(!open);
      }}>{selected?.label ?? placeholder}</button>}
    {open && <div id={id} role="listbox" style={{
      ...(!inlineOptions && { position: 'absolute', zIndex: 50, top: '100%', left: 0, right: 0, maxHeight: 260, overflowY: 'auto' }),
      background: 'white', border: '1px solid var(--c-border)', borderRadius: 8, boxShadow: '0 4px 16px #0002',
    }}>
      {matches.length ? matches.map((o, i) => <div key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === value}
        onMouseDown={(e) => { e.preventDefault(); choose(o); }}
        onMouseEnter={inlineOptions ? undefined : () => setActive(i)}
        onMouseMove={inlineOptions ? () => setActive(i) : undefined}
        style={{ padding: '10px 12px', cursor: 'pointer', background: i === active ? '#e5f2ee' : undefined, overflowWrap: 'anywhere' }}>{o.label}</div>)
        : <div style={{ padding: 12 }}>Không tìm thấy kết quả.</div>}
    </div>}
  </div>;
}
