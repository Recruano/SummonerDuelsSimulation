/**
 * Selector con búsqueda: un campo de texto que filtra una lista larga (1446
 * unidades, cientos de armas). Teclado: flechas, Enter y Escape.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';

export interface SearchOption {
  readonly value: string;
  readonly label: string;
  /** Texto pequeño a la derecha (p. ej. "sin efecto"). */
  readonly tag?: string;
  /** Lo que quiere decir `tag`, al pasar por encima. */
  readonly tagTitle?: string;
  /** Texto extra por el que también se puede buscar. */
  readonly keywords?: string;
}

export interface SearchSelectProps {
  readonly id: string;
  readonly options: readonly SearchOption[];
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly placeholder?: string;
  /** Muestra una opción "ninguna". */
  readonly noneLabel?: string;
}

/** Caben los 113 sellos Squad Ace. */
const MAX_SHOWN = 150;

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

export function SearchSelect({ id, options, value, onChange, placeholder, noneLabel }: SearchSelectProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const all = words.length === 0 ? options : options.filter((o) => {
      const text = normalize(`${o.label} ${o.keywords ?? ''}`);
      return words.every((w) => text.includes(w));
    });
    const none: SearchOption[] = noneLabel && words.length === 0 ? [{ value: '', label: noneLabel }] : [];
    return [...none, ...all.slice(0, MAX_SHOWN)];
  }, [options, query, noneLabel]);

  const pick = (o: SearchOption) => {
    onChange(o.value === '' ? null : o.value);
    setOpen(false);
    setQuery('');
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const next = Math.max(0, Math.min(filtered.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
      setActive(next);
      listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const o = filtered[active];
      if (o) pick(o);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  return (
    <div class="search-select">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autocomplete="off"
        spellcheck={false}
        placeholder={selected ? selected.label : (placeholder ?? noneLabel ?? '')}
        value={open ? query : (selected?.label ?? '')}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onInput={(e) => {
          setQuery((e.target as HTMLInputElement).value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKey}
      />
      {open && (
        <ul class="search-list" id={`${id}-list`} role="listbox" ref={listRef}>
          {filtered.length === 0 && <li class="search-empty">{t('No results', 'Sin resultados')}</li>}
          {filtered.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === (value ?? '')}
              class={`search-item${i === active ? ' active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span>{o.label}</span>
              {o.tag && <span class="search-tag" title={o.tagTitle}>{o.tag}</span>}
            </li>
          ))}
          {filtered.length >= MAX_SHOWN + (noneLabel && !query ? 1 : 0) && (
            <li class="search-empty">{t('Type to see more…', 'Escribe para ver más…')}</li>
          )}
        </ul>
      )}
    </div>
  );
}
