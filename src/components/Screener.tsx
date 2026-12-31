'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, BellPlus, Check, Download, Plus, X } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { saveFile, useAddress } from '@/lib/address';
import { csvCell } from '@/lib/csv';
import type { CoverageCard } from '@/lib/portfolio';
import {
  FIELD_KEYS,
  fieldOf,
  formatField,
  parseScreen,
  READY_SCREENS,
  runScreen,
  screenQuery,
  SCREEN_FIELDS,
  sinceNewestLong,
  type FieldKey,
  type ScreenFilter,
} from '@/lib/screener';
import { Health, Pct, SignalMeter } from '@/components/ui';
import styles from './Screener.module.css';

const PAGE = 40;
const NUMBER_KEYS = FIELD_KEYS.filter((k) => fieldOf(k).kind === 'number');
/** Always in the table. A filter on any other figure adds its column. */
const BASE_COLUMNS: FieldKey[] = ['signal', 'since', 'growth', 'pe', 'size'];

const numberValue = (card: CoverageCard, key: FieldKey) => {
  const field = fieldOf(key);
  return field.kind === 'number' ? field.value(card) : null;
};

function NumberFilter({
  filter,
  onChange,
}: {
  filter: Extract<ScreenFilter, { operator: string }>;
  onChange: (f: ScreenFilter) => void;
}) {
  const field = fieldOf(filter.field);
  const unit = field.kind === 'number' ? field.unit : '';
  // While someone is typing, the box may hold something that is not a number yet.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <select
        aria-label={`${field.label}: at least or at most`}
        value={filter.operator}
        onChange={(e) => onChange({ ...filter, operator: e.target.value as 'gte' | 'lte' })}
      >
        <option value="gte">at least</option>
        <option value="lte">at most</option>
      </select>
      {unit === '$B' && <span>$</span>}
      <input
        aria-label={`${field.label} limit`}
        type="number"
        step="any"
        inputMode="decimal"
        value={draft ?? filter.value}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n) && Math.abs(n) < 1e7) onChange({ ...filter, value: Math.round(n * 1000) / 1000 });
        }}
      />
      {unit && <span>{unit === '$B' ? 'billion' : unit}</span>}
    </>
  );
}

function SaveScreen({ query, matches }: { query: string; matches: string[] }) {
  const { portfolio, addScreen, updateScreen, limits, isPro, ready } = usePro();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState<React.ReactNode>(null);
  const saved = portfolio.screens.find((s) => s.query === query);
  const unseen = saved ? matches.filter((t) => !saved.known.includes(t)) : [];
  const known = matches.join(',');

  // Looking at a saved screen is what makes its new matches old news.
  useEffect(() => {
    if (!saved || saved.known.join(',') === known) return;
    const timer = setTimeout(() => updateScreen(saved.id, { known: known ? known.split(',') : [] }), 4000);
    return () => clearTimeout(timer);
  });

  if (!ready) return null;
  if (saved) {
    return (
      <p className={styles.saved} role="status">
        <Check size={16} aria-hidden="true" /> Saved as “{saved.name}”.
        {unseen.length > 0 && <strong> New since you last looked: {unseen.join(', ')}.</strong>}{' '}
        <Link href="/portfolio/alerts#screens" className="text-link">
          Your screens
        </Link>
      </p>
    );
  }
  if (!naming) {
    return (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setNaming(true)}>
        <BellPlus size={15} aria-hidden="true" /> Save this screen
      </button>
    );
  }
  return (
    <form
      className={styles.save}
      onSubmit={(e) => {
        e.preventDefault();
        if (addScreen({ name: name.trim(), query, known: matches }) === 'limit') {
          setMessage(
            <>
              Your plan keeps {limits.screens} saved {limits.screens === 1 ? 'screen' : 'screens'}.{' '}
              {isPro ? (
                <Link href="/portfolio/alerts#screens" className="text-link">Remove one</Link>
              ) : (
                <Link href="/pricing" className="text-link">Pro keeps more</Link>
              )}
            </>
          );
        }
      }}
    >
      <input
        className="input-control"
        aria-label="Name this screen"
        placeholder="Name this screen"
        maxLength={60}
        required
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()}>
        Save
      </button>
      <span className="small" role="status">
        {message ?? <span className="muted">We tell you when a new stock matches{isPro ? ', by email too' : ''}.</span>}
      </span>
    </form>
  );
}

export function Screener({ cards }: { cards: CoverageCard[] }) {
  const { isPro } = usePro();
  const [address, setAddress] = useAddress();
  const [shown, setShown] = useState(PAGE);
  const filters = parseScreen(address.toString());
  const query = screenQuery(filters);

  const [rawKey, direction] = (address.get('sort') ?? '').split(':');
  const sortKey = NUMBER_KEYS.includes(rawKey as FieldKey) ? (rawKey as FieldKey) : 'signal';
  const ascending = direction === 'asc';

  const sectors = useMemo(
    () => [...new Map(cards.map((c) => [c.sectorSlug, c.sector]))].sort((a, b) => a[1].localeCompare(b[1])),
    [cards]
  );

  const write = (next: ScreenFilter[], sort = address.get('sort')) => {
    const search = screenQuery(next);
    setAddress([search, sort && `sort=${sort}`].filter(Boolean).join('&'));
    setShown(PAGE);
  };
  const replace = (field: string, next: ScreenFilter) => write(filters.map((f) => (f.field === field ? next : f)));

  const matches = runScreen(cards, filters);
  const rows = [...matches].sort((a, b) => {
    const x = numberValue(a, sortKey);
    const y = numberValue(b, sortKey);
    // Missing figures go last whichever way the column is sorted.
    if (x === null || y === null) return x === y ? a.ticker.localeCompare(b.ticker) : x === null ? 1 : -1;
    return (ascending ? x - y : y - x) || a.ticker.localeCompare(b.ticker);
  });
  const columns = [
    ...BASE_COLUMNS,
    ...filters.map((f) => f.field).filter((k): k is FieldKey => k !== 'sector' && fieldOf(k).kind === 'number' && !BASE_COLUMNS.includes(k)),
  ];
  const unused = FIELD_KEYS.filter((k) => !filters.some((f) => f.field === k));
  const hasSector = filters.some((f) => f.field === 'sector');

  function add(key: string) {
    if (key === 'sector') return write([...filters, { field: 'sector', choice: sectors[0][0] }]);
    const field = fieldOf(key as FieldKey);
    write([
      ...filters,
      field.kind === 'number'
        ? { field: key as FieldKey, ...field.start }
        : { field: key as FieldKey, choice: Object.keys(field.options)[0] },
    ]);
  }

  function download() {
    const head = ['Ticker', 'Company', 'Sector', ...NUMBER_KEYS.map((k) => SCREEN_FIELDS[k].label)];
    const lines = rows.map((c) => [c.ticker, c.name, c.sector, ...NUMBER_KEYS.map((k) => numberValue(c, k) ?? '')]);
    saveFile('stockpitches-screen.csv', 'text/csv', [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\n'));
  }

  return (
    <div className={styles.screener}>
      <div className={styles.ready} role="group" aria-label="Ready-made screens">
        {READY_SCREENS.map((s) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={query === screenQuery(parseScreen(s.query))}
            onClick={() => write(parseScreen(s.query))}
          >
            {s.name}
          </button>
        ))}
      </div>

      <div className={styles.filters}>
        {filters.map((f) => {
          const label = f.field === 'sector' ? 'Sector' : fieldOf(f.field).label;
          const options =
            f.field === 'sector'
              ? sectors
              : 'choice' in f
                ? Object.entries((fieldOf(f.field) as { options: Record<string, { label: string }> }).options).map(
                    ([value, o]) => [value, o.label] as const
                  )
                : null;
          return (
            <div key={`${f.field}${'operator' in f ? '' : '-choice'}`} className={styles.filter} role="group" aria-label={label}>
              <span className={styles.label}>{label}</span>
              {options && 'choice' in f ? (
                <select aria-label={label} value={f.choice} onChange={(e) => replace(f.field, { ...f, choice: e.target.value })}>
                  {options.map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              ) : (
                'operator' in f && <NumberFilter filter={f} onChange={(n) => replace(f.field, n)} />
              )}
              <button type="button" aria-label={`Remove filter: ${label}`} onClick={() => write(filters.filter((x) => x.field !== f.field))}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {(unused.length > 0 || !hasSector) && (
          <label className={styles.add}>
            <Plus size={15} aria-hidden="true" />
            <span aria-hidden="true">Add a filter</span>
            <select aria-label="Add a filter" value="" onChange={(e) => e.target.value && add(e.target.value)}>
              <option value="">Choose a filter</option>
              {!hasSector && <option value="sector">Sector</option>}
              {unused.map((k) => (
                <option key={k} value={k}>
                  {fieldOf(k).label}
                </option>
              ))}
            </select>
          </label>
        )}
        {filters.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => write([])}>
            Clear all
          </button>
        )}
      </div>

      <div className={styles.bar}>
        <p role="status">
          <strong>{matches.length}</strong> of {cards.length} stocks
        </p>
        {filters.length > 0 && <SaveScreen key={query} query={query} matches={matches.map((m) => m.ticker).sort()} />}
        {isPro ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={download} disabled={!rows.length}>
            <Download size={15} aria-hidden="true" /> Download CSV
          </button>
        ) : (
          <Link href="/pricing" className="btn btn-secondary btn-sm">
            <Download size={15} aria-hidden="true" /> CSV with Pro
          </Link>
        )}
      </div>

      {rows.length ? (
        <div className={`table-card ${styles.wrap}`} tabIndex={0} role="region" aria-label="Matching stocks">
          <table className={`data-table ${styles.table}`}>
            <thead>
              <tr>
                <th>Stock</th>
                <th>Newest call</th>
                {columns.map((k) => (
                  <th key={k} className="num" aria-sort={sortKey === k ? (ascending ? 'ascending' : 'descending') : undefined}>
                    <button type="button" onClick={() => write(filters, `${k}:${sortKey === k && !ascending ? 'asc' : 'desc'}`)}>
                      {k === 'since' ? 'Since pitch' : fieldOf(k).label}
                      {sortKey === k && (ascending ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((c) => (
                <tr key={c.ticker}>
                  <th scope="row">
                    <Link href={`/stocks/${c.slug}`}>
                      <span className="ticker-badge">{c.ticker}</span>
                      <span className={styles.name}>{c.name}</span>
                    </Link>
                  </th>
                  <td>
                    {c.calls[0] ? (
                      <>
                        <span className={styles.call}>
                          {c.calls[0].direction === 'short' ? 'Short' : 'Long'} by {c.calls[0].authorFirm}
                        </span>
                        <Health value={c.calls[0].health} />
                      </>
                    ) : (
                      <span className="muted">Mentioned only</span>
                    )}
                  </td>
                  {columns.map((k) => {
                    const value = numberValue(c, k);
                    return (
                      <td key={k} className="num">
                        {k === 'signal' ? (
                          <SignalMeter score={c.signal} />
                        ) : k === 'since' ? (
                          <Pct value={sinceNewestLong(c)} />
                        ) : value === null ? (
                          <span className="muted">n/a</span>
                        ) : (
                          <span className="mono">{formatField(k, k === 'size' ? Math.round(value * 10) / 10 : value)}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">No stock passes all of these. Loosen a number or remove a filter.</p>
      )}
      {shown < rows.length && (
        <button type="button" className={`btn btn-secondary ${styles.more}`} onClick={() => setShown(shown + PAGE)}>
          Show more
        </button>
      )}
    </div>
  );
}
