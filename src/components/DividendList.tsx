'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { CoverStatus } from '@/engine/dividend';
import { usePro } from '@/context/ProContext';
import { COVER_TEXT } from '@/components/cover-text';
import { formatDay } from '@/lib/format';
import type { DividendRow } from '@/lib/dividends';

const PAGE = 40;
const SHOW = [
  { id: 'all', label: 'All' },
  { id: 'short', label: 'Not covered' },
  { id: 'thin', label: 'Little to spare' },
  { id: 'covered', label: 'Covered' },
  { id: 'cut', label: 'Cut' },
  { id: 'mine', label: 'My stocks' },
] as const;
type Show = (typeof SHOW)[number]['id'];

const EMPTY: Partial<Record<Show, string>> = {
  cut: 'No dividend was cut in the latest reports.',
  mine: 'None of your stocks are on this list. Either they pay nothing, or their filings do not show both sides.',
};

export function DividendList({ rows }: { rows: DividendRow[] }) {
  const { isHeld } = usePro();
  const [show, setShow] = useState<Show>('all');
  const [shown, setShown] = useState(PAGE);
  const list = rows.filter((r) => (show === 'all' ? true : show === 'mine' ? isHeld(r.ticker) : show === 'cut' ? r.change === 'cut' : r.status === (show as CoverStatus)));
  return (
    <>
      <div className="segmented" role="group" aria-label="Show" style={{ marginBottom: 20 }}>
        {SHOW.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={show === s.id}
            onClick={() => {
              setShow(s.id);
              setShown(PAGE);
            }}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="visually-hidden" role="status">
        {list.length} {list.length === 1 ? 'company' : 'companies'}
      </p>
      {list.length === 0 ? (
        <p className="empty">{EMPTY[show] ?? 'None right now.'}</p>
      ) : (
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Stock</th>
                <th>Covered?</th>
                <th>What it paid out</th>
                <th className="num">Per share, on a year earlier</th>
                <th>Twelve months to</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map((r) => (
                <tr key={r.ticker}>
                  <td>
                    <Link href={`/stocks/${r.slug}#dividend`} prefetch={false} style={{ display: 'inline-flex', gap: 9, alignItems: 'center', fontWeight: 700 }}>
                      <span className="ticker-badge">{r.ticker}</span>
                      {r.name}
                    </Link>
                  </td>
                  <td className={COVER_TEXT[r.status].tone} style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                    {COVER_TEXT[r.status].word}
                  </td>
                  <td>
                    {r.paidPct === null ? (
                      <>{r.basis === 'net profit' ? 'It made a loss' : `Its ${r.basis} was below zero`}</>
                    ) : (
                      <>
                        <span className="mono">{r.paidPct > 999 ? 'Over 999%' : `${r.paidPct}%`}</span> of its {r.basis}
                      </>
                    )}
                  </td>
                  <td className="num mono">
                    {r.raisedPct === null ? <span className="muted">Not reported</span> : r.raisedPct === 0 ? 'Same' : `${r.raisedPct > 0 ? '+' : ''}${r.raisedPct}%`}
                    {r.change === 'cut' && <div className="down small">Cut</div>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDay(r.end)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > shown && (
        <button type="button" className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => setShown(shown + PAGE)}>
          Show {Math.min(PAGE, list.length - shown)} more
        </button>
      )}
    </>
  );
}
