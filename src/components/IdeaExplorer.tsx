'use client';

import { useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { Ledger } from '@/components/Ledger';
import type { IdeaRow } from '@/lib/ideas';
import styles from './IdeaExplorer.module.css';

const PAGE = 15;

const SORTS = {
  newest: { label: 'Newest', compare: (a: IdeaRow, b: IdeaRow) => b.publishedAt.localeCompare(a.publishedAt) },
  best: { label: 'Best versus index', compare: (a: IdeaRow, b: IdeaRow) => (b.alphaPct ?? -Infinity) - (a.alphaPct ?? -Infinity) },
  worst: { label: 'Worst versus index', compare: (a: IdeaRow, b: IdeaRow) => (a.alphaPct ?? Infinity) - (b.alphaPct ?? Infinity) },
  signal: { label: 'Highest signal', compare: (a: IdeaRow, b: IdeaRow) => (b.signal ?? -1) - (a.signal ?? -1) },
} as const;

type SortKey = keyof typeof SORTS;
type SideKey = 'all' | 'long' | 'short';

export function IdeaExplorer({ rows, sectors }: { rows: IdeaRow[]; sectors: { slug: string; name: string }[] }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [side, setSide] = useState<SideKey>((params.get('side') as SideKey) ?? 'all');
  const [sector, setSector] = useState(params.get('sector') ?? 'all');
  const [sort, setSort] = useState<SortKey>(params.get('sort') && params.get('sort')! in SORTS ? (params.get('sort') as SortKey) : 'newest');
  const [shown, setShown] = useState(PAGE);

  // Keeps the address shareable without a navigation for every keystroke.
  const remember = (next: Record<string, string>) => {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: query, side, sector, sort, ...next })) {
      if (v && v !== 'all' && v !== 'newest') search.set(k, v);
    }
    window.history.replaceState(null, '', search.size ? `${pathname}?${search}` : pathname);
    setShown(PAGE);
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => (side === 'all' ? r.direction !== null || q !== '' || sector !== 'all' : r.direction === side))
      .filter((r) => sector === 'all' || r.sectorSlug === sector)
      .filter((r) => !q || [r.ticker, r.name, r.authorFirm, r.sector].some((v) => v.toLowerCase().includes(q)))
      .sort(SORTS[sort].compare);
  }, [rows, query, side, sector, sort]);

  return (
    <div>
      <div className={styles.controls}>
        <label className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <span className="visually-hidden">Search by ticker, company or author</span>
          <input
            type="search"
            className="input-control"
            placeholder="Ticker, company or author"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              remember({ q: e.target.value });
            }}
          />
        </label>
        <div className="segmented" role="group" aria-label="Side">
          {(['all', 'long', 'short'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={side === s}
              onClick={() => {
                setSide(s);
                remember({ side: s });
              }}
            >
              {{ all: 'All', long: 'Long', short: 'Short' }[s]}
            </button>
          ))}
        </div>
        <select
          className="select-control"
          aria-label="Sector"
          value={sector}
          onChange={(e) => {
            setSector(e.target.value);
            remember({ sector: e.target.value });
          }}
        >
          <option value="all">All sectors</option>
          {sectors.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          className="select-control"
          aria-label="Sort by"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as SortKey);
            remember({ sort: e.target.value });
          }}
        >
          {Object.entries(SORTS).map(([key, s]) => (
            <option key={key} value={key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {results.length ? (
        <>
          <Ledger rows={results.slice(0, shown)} />
          <p className={styles.more}>
            <span className="muted small" role="status">
              Showing {Math.min(shown, results.length)} of {results.length}
            </span>
            {shown < results.length && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShown(shown + 30)}>
                Show more
              </button>
            )}
          </p>
        </>
      ) : (
        <div className="empty">
          Nothing matches yet. Try a ticker on its own, or{' '}
          <button
            type="button"
            className={styles.reset}
            onClick={() => {
              setQuery('');
              setSide('all');
              setSector('all');
              remember({ q: '', side: 'all', sector: 'all' });
            }}
          >
            clear the filters
          </button>
          .
        </div>
      )}
    </div>
  );
}
