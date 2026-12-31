'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Check, FileText, Plus, Search, User, X } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { looksLikeTicker, searchEntries, SITE_PAGES, type SearchEntry } from '@/lib/search';
import styles from './SearchDialog.module.css';

const RECENT_KEY = 'stockpitches_recent_v1';
const MAX_RECENT = 5;
const FIRST_PAGES = ['/screener', '/compare', '/calendar', '/authors', '/start'];
const ICONS = { stock: BarChart3, author: User, page: FileText };

function readRecent(): SearchEntry[] {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as SearchEntry[];
    return Array.isArray(saved) ? saved.filter((e) => e?.href?.startsWith('/') && e.name && e.kind in ICONS) : [];
  } catch {
    return [];
  }
}

function writeRecent(entries: SearchEntry[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(entries));
  } catch {
    // Without storage there is simply no history.
  }
}

const FEW = 4;

/** Other US-listed companies, asked for only when our own index has little to say. */
function useListed(query: string, wanted: boolean): { entries: SearchEntry[]; state: 'looking' | 'done' | 'failed' } {
  const q = query.trim();
  const [answer, setAnswer] = useState<{ q: string; entries: SearchEntry[]; failed?: boolean }>({ q: '', entries: [] });
  useEffect(() => {
    if (!wanted || !q) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/listed?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        setAnswer({ q, entries: await res.json() });
      } catch {
        // The main results are still there.
        if (!controller.signal.aborted) setAnswer({ q, entries: [], failed: true });
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, wanted]);
  if (!wanted || !q) return { entries: [], state: 'done' };
  return answer.q === q ? { entries: answer.entries, state: answer.failed ? 'failed' : 'done' } : { entries: [], state: 'looking' };
}

/** Offered when nothing matches: the reader can still ask to hear about the stock. */
function NotCovered({ query }: { query: string }) {
  const { isHeld, addPosition, limits } = usePro();
  const [full, setFull] = useState(false);
  const ticker = query.trim().replace('$', '').toUpperCase();
  if (!looksLikeTicker(query)) return <p className={styles.none}>Nothing found. Try a ticker, a company or an author.</p>;
  return (
    <div className={styles.none}>
      <p>
        We do not know a US-listed stock called <strong>{ticker}</strong>.
      </p>
      {isHeld(ticker) ? (
        <p className="up">
          <Check size={15} aria-hidden="true" /> On your list. It will show up in your inbox when an author we follow writes about it.
        </p>
      ) : full ? (
        <p>Your free list holds {limits.positions} stocks.</p>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFull(addPosition(ticker) === 'limit')}>
          <Plus size={15} aria-hidden="true" /> Tell me when someone writes about it
        </button>
      )}
    </div>
  );
}

export function SearchDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState<SearchEntry[] | 'failed' | null>(null);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<SearchEntry[]>([]);
  const loading = useRef(false);

  async function open() {
    if (dialog.current?.open) return;
    setQuery('');
    setRecent(readRecent());
    dialog.current?.showModal();
    if (loading.current || Array.isArray(index)) return;
    loading.current = true;
    try {
      const res = await fetch('/api/search');
      setIndex(res.ok ? await res.json() : 'failed');
    } catch {
      setIndex('failed');
    } finally {
      loading.current = false;
    }
  }

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
      if ((e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey)) {
        e.preventDefault();
        void openRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const searching = query.trim() !== '';
  const entries = [...(Array.isArray(index) ? index : []), ...SITE_PAGES];
  const matches = searching ? searchEntries(entries, query) : [];
  const listed = useListed(query, searching && index !== null && matches.filter((m) => m.kind === 'stock').length < FEW);
  const groups: { title: string | null; items: SearchEntry[] }[] = searching
    ? [
        { title: null, items: matches },
        { title: 'Other US stocks', items: listed.entries },
      ]
    : [
        { title: 'Recent', items: recent },
        { title: 'Go to', items: SITE_PAGES.filter((p) => FIRST_PAGES.includes(p.href)) },
      ];
  const found = groups.reduce((n, g) => n + g.items.length, 0);

  function visited(entry: SearchEntry) {
    writeRecent([entry, ...recent.filter((r) => r.href !== entry.href)].slice(0, MAX_RECENT));
    dialog.current?.close();
  }

  /** Up and down walk the results. Typing always goes back to the box. */
  function onKeyDown(e: React.KeyboardEvent) {
    const links = [...(dialog.current?.querySelectorAll<HTMLAnchorElement>('a[data-result]') ?? [])];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = at + (e.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) input.current?.focus();
      else links[Math.min(next, links.length - 1)]?.focus();
    } else if (e.key === 'Enter' && document.activeElement === input.current) {
      e.preventDefault();
      if (searching) links[0]?.click();
    } else if (at >= 0 && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      input.current?.focus();
    }
  }

  return (
    <>
      <button type="button" className={styles.trigger} onClick={open} aria-haspopup="dialog" aria-label="Search">
        <Search size={17} aria-hidden="true" />
        <span aria-hidden="true">Search</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Search"
        onKeyDown={onKeyDown}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
      >
        <div className={styles.panel}>
          <div className={styles.box}>
            <Search size={18} aria-hidden="true" />
            <input
              ref={input}
              type="text"
              inputMode="search"
              enterKeyHint="go"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Search stocks, authors and pages"
              placeholder="Ticker, company or author"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="button" aria-label="Close search" onClick={() => dialog.current?.close()}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className={styles.results}>
            {groups.map(({ title, items }) =>
              items.length ? (
                <section key={title ?? 'results'} aria-label={title ?? 'Results'}>
                  {title && (
                    <div className={styles.groupHead}>
                      <h2>{title}</h2>
                      {title === 'Recent' && (
                        <button
                          type="button"
                          onClick={() => {
                            writeRecent([]);
                            setRecent([]);
                            input.current?.focus();
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                  <ul>
                    {items.map((entry) => {
                      const Icon = ICONS[entry.kind];
                      return (
                        <li key={entry.href}>
                          <Link href={entry.href} data-result onClick={() => visited(entry)}>
                            {entry.code ? <span className="ticker-badge">{entry.code}</span> : <Icon size={17} aria-hidden="true" />}
                            <span className={styles.name}>{entry.name}</span>
                            <span className={styles.note}>{entry.note}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null
            )}
            {searching && found === 0 && (index === null || listed.state === 'looking' ? (
              <p className={styles.none}>Looking</p>
            ) : listed.state === 'failed' ? (
              <p className={styles.none}>We could not look through all US stocks just now. Please try again in a minute.</p>
            ) : (
              <NotCovered key={query} query={query} />
            ))}
            {index === 'failed' && (
              <p className={styles.none}>We could not load stocks and authors. Close this and try again in a minute.</p>
            )}
          </div>
          <p className={styles.hint} aria-hidden="true">
            <kbd>↑</kbd> <kbd>↓</kbd> to move <kbd>Enter</kbd> to open <kbd>Esc</kbd> to close
          </p>
          <p className="visually-hidden" role="status">
            {searching ? `${found} ${found === 1 ? 'result' : 'results'}` : ''}
          </p>
        </div>
      </dialog>
    </>
  );
}
