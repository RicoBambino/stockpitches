'use client';

import { useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { useAddress } from '@/lib/address';
import { formatDay, formatSignedPct } from '@/lib/format';
import {
  compareWords,
  MAX_AUTHORS,
  parseAuthors,
  sharedStocks,
  type AuthorDot,
  type AuthorSheet,
  type Split,
} from '@/lib/head-to-head';
import { FollowAuthor } from '@/components/FollowAuthor';
import { HitRate, Pct } from '@/components/ui';
import styles from './AuthorDuel.module.css';

/** A few calls double or halve. Past this the axis is cut, so the rest stays readable. */
const AXIS_LIMIT = 60;
const TICKS = [-60, -30, 0, 30, 60];
const at = (v: number) => 50 + (Math.max(-AXIS_LIMIT, Math.min(AXIS_LIMIT, v)) / AXIS_LIMIT) * 50;

/** Dots that would touch are moved up, so ten similar results look like ten. */
function stack(dots: AuthorDot[]): (AuthorDot & { level: number })[] {
  const ends: number[] = [];
  return [...dots]
    .sort((a, b) => a.alphaPct - b.alphaPct)
    .map((d) => {
      const x = at(d.alphaPct);
      let level = ends.findIndex((end) => x - end >= 2.4);
      if (level < 0) level = ends.length;
      ends[level] = x;
      return { ...d, level };
    });
}

function Strip({
  sheet,
  active,
  onActive,
}: {
  sheet: AuthorSheet;
  active: string | null;
  onActive: (id: string | null) => void;
}) {
  const dots = stack(sheet.dots);
  const levels = Math.max(1, ...dots.map((d) => d.level + 1));
  const chosen = dots.find((d) => d.id === active);
  const middle = sheet.record.medianAlphaPct;
  return (
    <div className={styles.strip}>
      <p>
        <strong>{sheet.firm}</strong>
        <span aria-live="polite">
          {chosen
            ? `${chosen.ticker}, ${chosen.direction}, ${formatSignedPct(chosen.alphaPct)}`
            : `${sheet.dots.length} scored ${sheet.dots.length === 1 ? 'call' : 'calls'}`}
        </span>
      </p>
      <div className={styles.plot} style={{ height: levels * 15 + 14 }}>
        {TICKS.map((t) => (
          <i key={t} className={t === 0 ? styles.zero : styles.line} style={{ left: `${at(t)}%` }} aria-hidden="true" />
        ))}
        {middle !== null && dots.length > 2 && (
          <i className={styles.middle} style={{ left: `${at(middle)}%` }} aria-hidden="true" />
        )}
        {dots.map((d) => (
          <Link
            key={d.id}
            href={`/calls/${d.id}`}
            className={`${styles.dot} ${d.alphaPct >= 0 ? styles.ahead : styles.behind}`}
            style={{ left: `${at(d.alphaPct)}%`, bottom: d.level * 15 + 4 }}
            aria-label={`${d.ticker}, ${d.direction}, ${formatSignedPct(d.alphaPct)} against the index`}
            onPointerEnter={() => onActive(d.id)}
            onPointerLeave={() => onActive(null)}
            onFocus={() => onActive(d.id)}
            onBlur={() => onActive(null)}
          />
        ))}
      </div>
    </div>
  );
}

const splitCell = (s: Split | null) =>
  s ? (
    <>
      <Pct value={s.averagePct} />
      <small>
        {s.calls} {s.calls === 1 ? 'call' : 'calls'}
      </small>
    </>
  ) : (
    <span className="muted">None scored</span>
  );

const ROWS: { label: string; show: (s: AuthorSheet) => React.ReactNode }[] = [
  { label: 'Average against the index', show: (s) => <Pct value={s.record.avgAlphaPct} /> },
  { label: 'Middle call', show: (s) => <Pct value={s.record.medianAlphaPct} /> },
  {
    label: 'Beat the index',
    show: (s) => (
      <>
        <HitRate record={s.record} />
        {s.record.hitRateLowPct !== null && (
          <small>
            likely {s.record.hitRateLowPct}% to {s.record.hitRateHighPct}%
          </small>
        )}
      </>
    ),
  },
  { label: 'Long calls', show: (s) => splitCell(s.long) },
  { label: 'Short calls', show: (s) => splitCell(s.short) },
  {
    label: 'Best and worst',
    show: (s) =>
      s.record.best ? (
        <>
          <Link href={`/stocks/${s.record.best.slug}`}>{s.record.best.ticker}</Link>{' '}
          <Pct value={s.record.best.alphaPct} digits={0} />
          {s.record.worst && (
            <>
              {', '}
              <Link href={`/stocks/${s.record.worst.slug}`}>{s.record.worst.ticker}</Link>{' '}
              <Pct value={s.record.worst.alphaPct} digits={0} />
            </>
          )}
        </>
      ) : (
        <span className="muted">n/a</span>
      ),
  },
  {
    label: 'SEC checks pass',
    show: (s) =>
      s.checks.graded ? (
        `${s.checks.pass} of ${s.checks.graded} ${s.checks.graded === 1 ? 'call' : 'calls'}`
      ) : (
        <span className="muted">None graded yet</span>
      ),
  },
  {
    label: 'Writes most about',
    show: (s) =>
      s.sectors.length ? s.sectors.map((x) => `${x.name} (${x.calls})`).join(', ') : <span className="muted">No favorite</span>,
  },
  {
    label: 'Age of the middle call',
    show: (s) => (s.middleAge === null ? <span className="muted">n/a</span> : `${s.middleAge} trading days`),
  },
  { label: 'Newest call', show: (s) => (s.newest ? formatDay(s.newest) : <span className="muted">None</span>) },
];

export function AuthorDuel({ sheets, start }: { sheets: AuthorSheet[]; start: string[] }) {
  const { portfolio } = usePro();
  const [address, setAddress] = useAddress();
  const [active, setActive] = useState<string | null>(null);
  const asked = address.get('authors');
  // An empty list in the address is a choice. No list at all means the reader has just arrived.
  const chosen = parseAuthors(asked ?? start.join(','), sheets);
  const rest = sheets.filter((s) => !chosen.includes(s));
  const followed = rest.filter((s) => portfolio.follows.includes(s.slug)).slice(0, 6);
  const words = compareWords(chosen);
  const shared = sharedStocks(chosen);
  const write = (slugs: string[]) => setAddress(`authors=${slugs.join(',')}`);
  const slugs = chosen.map((s) => s.slug);

  return (
    <div className={styles.desk}>
      <div className={styles.controls}>
        {chosen.length < MAX_AUTHORS ? (
          <label className="field">
            Add an author
            <select className="select-control" value="" onChange={(e) => e.target.value && write([...slugs, e.target.value])}>
              <option value="">Choose one</option>
              {rest.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.firm} ({s.record.scoredCalls} scored)
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="muted small">Three is the most that stays readable. Remove one to add another.</p>
        )}
        {chosen.length < MAX_AUTHORS && followed.length > 0 && (
          <div className={styles.followed} role="group" aria-label="Add an author you follow">
            <span className="muted small">You follow:</span>
            {followed.map((s) => (
              <button key={s.slug} type="button" onClick={() => write([...slugs, s.slug])}>
                {s.firm}
              </button>
            ))}
          </div>
        )}
      </div>

      {chosen.length === 0 ? (
        <div className="empty">Choose two or three authors to see their records side by side.</div>
      ) : (
        <>
          {words && <p className={styles.words}>{words}</p>}
          {chosen.some((s) => s.dots.length > 0) && (
            <section className="card">
              <h2>Every scored call</h2>
              <p className="muted small">
                Each dot is one call, placed by its result against the index. Dots at the edges went further than {AXIS_LIMIT}{' '}
                points. The dark bar marks the middle call.
              </p>
              <div className={styles.strips}>
                {chosen
                  .filter((s) => s.dots.length > 0)
                  .map((s) => (
                    <Strip key={s.slug} sheet={s} active={active} onActive={setActive} />
                  ))}
                <div className={styles.axis} aria-hidden="true">
                  {TICKS.map((t) => (
                    <span key={t} style={{ left: `${at(t)}%` }}>
                      {t > 0 ? `+${t}%` : `${t}%`}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )}
          <div className="table-card">
            <table className={styles.table}>
              <thead>
                <tr>
                  <td />
                  {chosen.map((s) => (
                    <th key={s.slug} scope="col">
                      <Link href={`/authors/${s.slug}`}>{s.firm}</Link>
                      <button
                        type="button"
                        aria-label={`Remove ${s.firm}`}
                        onClick={() => write(slugs.filter((x) => x !== s.slug))}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {chosen.map((s) => (
                      <td key={s.slug}>{r.show(s)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td />
                  {chosen.map((s) => (
                    <td key={s.slug}>
                      <FollowAuthor slug={s.slug} firm={s.firm} />
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          {chosen.length > 1 && (
            <p className={styles.shared}>
              {shared.length === 0
                ? 'They have not made a call on the same stock.'
                : `In common: ${shared.map((t) => `${t.ticker} (${t.sides.map((x) => `${x.firm} ${x.side === 'mixed' ? 'both ways' : x.side}`).join(', ')})`).join('; ')}.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
