'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarPlus } from 'lucide-react';
import { CALENDAR_LABELS, type CalendarItem, type CalendarType } from '@/engine/calendar';
import { usePro } from '@/context/ProContext';
import { saveFile, useAddress } from '@/lib/address';
import { calendarEvent, toIcs } from '@/lib/ics';
import styles from './CalendarList.module.css';

const WEEKS_SHOWN = 4;
const DAY_MS = 86_400_000;

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The Monday of the week a date falls in. A weekend belongs to the week that follows, when markets open again. */
function weekOf(date: string): string {
  const d = day(date);
  const weekday = d.getUTCDay();
  return iso(new Date(d.getTime() + (weekday === 6 ? 2 : 1 - weekday) * DAY_MS));
}

function weekName(monday: string, thisWeek: string): string {
  const weeks = Math.round((day(monday).getTime() - day(thisWeek).getTime()) / (7 * DAY_MS));
  if (weeks === 0) return 'This week';
  if (weeks === 1) return 'Next week';
  return `Week of ${day(monday).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}`;
}

export function CalendarList({ items, asOf }: { items: CalendarItem[]; asOf: string }) {
  const { portfolio, isPro, ready } = usePro();
  const [address, setAddress] = useAddress();
  const [weeks, setWeeks] = useState(WEEKS_SHOWN);

  const mine = address.get('show') === 'mine';
  const typeParam = address.get('type') ?? 'all';
  const type = Object.hasOwn(CALENDAR_LABELS, typeParam) ? (typeParam as CalendarType) : 'all';
  const held = new Set(portfolio.positions.map((p) => p.ticker));

  const write = (next: { mine?: boolean; type?: string }) => {
    const value = { mine, type, ...next };
    setAddress([value.mine && 'show=mine', value.type !== 'all' && `type=${value.type}`].filter(Boolean).join('&'));
    setWeeks(WEEKS_SHOWN);
  };

  const list = items.filter((i) => (!mine || held.has(i.ticker)) && (type === 'all' || i.type === type));
  const thisWeek = weekOf(asOf.slice(0, 10));
  const byWeek = new Map<string, CalendarItem[]>();
  for (const i of list) byWeek.set(weekOf(i.date), [...(byWeek.get(weekOf(i.date)) ?? []), i]);
  const all = [...byWeek];

  return (
    <div className={styles.calendar}>
      <div className={styles.controls}>
        <div className="segmented" role="group" aria-label="Whose stocks">
          <button type="button" aria-pressed={!mine} onClick={() => write({ mine: false })}>
            All stocks
          </button>
          <button type="button" aria-pressed={mine} onClick={() => write({ mine: true })}>
            Your stocks
          </button>
        </div>
        <select className="select-control" aria-label="Kind of date" value={type} onChange={(e) => write({ type: e.target.value })}>
          <option value="all">Every kind of date</option>
          {(Object.keys(CALENDAR_LABELS) as CalendarType[]).map((t) => (
            <option key={t} value={t}>
              {CALENDAR_LABELS[t]}
            </option>
          ))}
        </select>
        {isPro ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!list.length}
            onClick={() => saveFile('stockpitches-calendar.ics', 'text/calendar', toIcs(list.map(calendarEvent), new Date()))}
          >
            <CalendarPlus size={15} aria-hidden="true" /> Add to my calendar
          </button>
        ) : (
          <Link href="/pricing" className="btn btn-secondary btn-sm">
            <CalendarPlus size={15} aria-hidden="true" /> Add to my calendar with Pro
          </Link>
        )}
        <span className="muted small" role="status">
          {list.length} {list.length === 1 ? 'date' : 'dates'} in the next six months
        </span>
      </div>

      {mine && ready && held.size === 0 ? (
        <div className="empty">
          <p style={{ marginTop: 0 }}>Add the stocks you own and only their dates show up here.</p>
          <Link href="/start" className="btn btn-primary">
            Add my stocks
          </Link>
        </div>
      ) : list.length === 0 ? (
        <p className="empty">{mine && !ready ? 'Opening your list' : 'Nothing in the next six months.'}</p>
      ) : (
        all.slice(0, weeks).map(([monday, group]) => (
          <section key={monday} className={styles.week}>
            <h2>{weekName(monday, thisWeek)}</h2>
            <ul>
              {group.map((i) => (
                <li key={i.id}>
                  <time dateTime={i.date}>
                    <span aria-hidden="true">≈ </span>
                    <span className="visually-hidden">around </span>
                    {day(i.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}
                  </time>
                  <Link href={`/stocks/${i.companySlug}`} className="ticker-badge">
                    {i.ticker}
                  </Link>
                  <div>
                    <strong>{i.title}</strong>
                    <p>{i.detail}</p>
                  </div>
                  <span className={`${styles.type} ${styles[i.type]}`}>
                    {{ report: 'Report', due: 'Deadline', milestone: 'Milestone' }[i.type]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {weeks < all.length && (
        <button type="button" className="btn btn-secondary" onClick={() => setWeeks(weeks + WEEKS_SHOWN)}>
          Show later weeks
        </button>
      )}
      <p className="muted small">
        Every date is our estimate. Report dates follow the company’s earlier SEC filings, and it may announce its results
        some days before it files. Check with the company before you rely on one.{' '}
        <Link href="/portfolio/alerts#apps" className="text-link">
          Subscribe from your own calendar
        </Link>
      </p>
    </div>
  );
}
