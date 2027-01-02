'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { useAddress } from '@/lib/address';
import { formatCurrency, formatMarketCap, formatSignedPct } from '@/lib/format';
import {
  assumptionsQuery,
  clamp,
  growthNeeded,
  parseAssumptions,
  project,
  RANGES,
  START_MULTIPLE,
  startingPoint,
  type Assumptions,
  type ValuationBase,
} from '@/lib/valuation';
import { findStock, StockPicker } from '@/components/StockPicker';
import styles from './ValuationDesk.module.css';

/** Browsers refuse an address that changes on every pixel of a drag. */
const ADDRESS_DELAY_MS = 300;

const UNITS: Record<keyof Assumptions, string> = {
  growth: '%',
  margin: '%',
  multiple: 'x',
  years: 'years',
  dilution: '%',
  want: '%',
};

const speed = (v: number) => (v < 0 ? `can shrink ${Math.abs(v)}% a year` : `has to grow ${v}% a year`);
const moved = (v: number) => (v < 0 ? `It shrank ${Math.abs(v)}%` : `It grew ${v}%`);

function Slider({
  name,
  label,
  hint,
  value,
  onChange,
}: {
  name: keyof Assumptions;
  label: string;
  hint: string;
  value: number;
  onChange: (name: keyof Assumptions, value: number) => void;
}) {
  const { min, max, step } = RANGES[name];
  // Typing "-" or clearing the box is halfway to a number, so the text is kept until it is one.
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div className={styles.slider}>
      <div className={styles.sliderHead}>
        <label htmlFor={`v-${name}`}>{label}</label>
        <span className={styles.value}>
          <input
            type="number"
            inputMode="decimal"
            aria-label={`${label}, typed`}
            min={min}
            max={max}
            step={step}
            value={typing ?? value}
            onChange={(e) => {
              setTyping(e.target.value);
              const v = e.target.valueAsNumber;
              if (Number.isFinite(v)) onChange(name, clamp(name, v));
            }}
            onBlur={() => setTyping(null)}
          />
          {UNITS[name]}
        </span>
      </div>
      <input
        id={`v-${name}`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={`${value} ${UNITS[name]}`}
        aria-describedby={`v-${name}-hint`}
        style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(name, Number(e.target.value))}
      />
      <p id={`v-${name}-hint`}>{hint}</p>
    </div>
  );
}

/** What the yearly return becomes when growth or the multiple turn out differently. */
function Differently({ base, a }: { base: ValuationBase; a: Assumptions }) {
  const growths = [-10, -5, 0, 5, 10].map((d) => a.growth + d);
  const multiples = [-6, -3, 0, 3, 6].map((d) => a.multiple + d).filter((m) => m >= 2);
  return (
    <section className="card">
      <h2>If it turns out differently</h2>
      <p className="muted small">
        Your yearly return for other growth rates and other closing prices. Green cells reach the {a.want}% you want.
      </p>
      <div className={styles.gridWrap}>
        <table className={styles.grid}>
          <thead>
            <tr>
              <th scope="col">Times profit</th>
              {growths.map((g, i) => (
                <th key={g} scope="col" className={i % 4 === 0 ? styles.wide : undefined}>
                  {formatSignedPct(g, g % 1 ? 1 : 0)}
                  <small> growth</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {multiples.map((m) => (
              <tr key={m}>
                <th scope="row">{m}x</th>
                {growths.map((g, i) => {
                  const pct = project(base, { ...a, growth: g, multiple: m }).yearlyPct;
                  const mine = g === a.growth && m === a.multiple;
                  return (
                    <td
                      key={g}
                      className={`${pct >= a.want ? styles.enough : ''} ${mine ? styles.mine : ''} ${i % 4 === 0 ? styles.wide : ''}`}
                    >
                      {formatSignedPct(pct, 0)}
                      {mine && <span className="visually-hidden"> (your numbers)</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function KeepWatch({ base, needed, a }: { base: ValuationBase; needed: number; a: Assumptions }) {
  const { addThesis, limits, isPro } = usePro();
  const [saved, setSaved] = useState<{ needed: number; result: ReturnType<typeof addThesis> } | null>(null);
  const result = saved?.needed === needed ? saved.result : null;
  return (
    <div className={styles.watch}>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() =>
          setSaved({
            needed,
            result: addThesis({
              ticker: base.ticker,
              metric: 'revenueGrowthYoyPct',
              operator: '>=',
              target: needed,
              note: `Needed for ${a.want}% a year over ${a.years} years from ${formatCurrency(base.price)}`,
            }),
          })
        }
      >
        Check {needed}% against every filing
      </button>
      <p className="small" role="status">
        {result === null &&
          `We grade it after each report${isPro ? ' and email you when it fails.' : '. Pro emails you when it fails.'}`}
        {(result === 'added' || result === 'exists') && (
          <>
            {result === 'added' ? 'Saved. ' : 'You already have that check. '}
            <Link href="/portfolio/alerts" className="text-link">
              See your checks
            </Link>
          </>
        )}
        {result === 'limit' && (
          <>
            Free accounts keep {limits.theses} check at a time.{' '}
            <Link href="/pricing" className="text-link">
              Pro removes the limit
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

export function ValuationDesk({ bases, first }: { bases: ValuationBase[]; first: string }) {
  const { portfolio } = usePro();
  const [address, setAddress] = useAddress();
  const [draft, setDraft] = useState<{ slug: string; a: Assumptions } | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const asked = address.get('stock')?.toLowerCase();
  const held = portfolio.positions.flatMap((p) => bases.find((b) => b.ticker === p.ticker) ?? []);
  const base =
    bases.find((b) => b.slug === asked || b.ticker.toLowerCase() === asked) ?? held[0] ?? bases.find((b) => b.slug === first)!;
  const start = startingPoint(base);
  const a = draft?.slug === base.slug ? draft.a : parseAssumptions(address, start);
  const result = project(base, a);
  const needed = growthNeeded(base, a);
  const changed = assumptionsQuery(base.slug, a, start) !== assumptionsQuery(base.slug, start, start);
  const endYear = new Date().getFullYear() + a.years;

  function change(name: keyof Assumptions, value: number) {
    const next = { ...a, [name]: value };
    setDraft({ slug: base.slug, a: next });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAddress(assumptionsQuery(base.slug, next, start)), ADDRESS_DELAY_MS);
  }

  function open(slug: string) {
    clearTimeout(timer.current);
    setDraft(null);
    setNote(null);
    setText('');
    setAddress(`stock=${slug}`);
  }

  function pick(e: React.FormEvent) {
    e.preventDefault();
    const stock = findStock(bases, text);
    if (stock) open(stock.slug);
    else setNote('We cannot project that one. Either we do not cover it, or its SEC filings lack the figures we need.');
  }

  const hints: Record<keyof Assumptions, string> = {
    growth:
      base.growthPct === null
        ? 'No comparable year in the filings.'
        : base.growthPct > start.growth + 1
          ? `${moved(base.growthPct)} over the last year. Few companies keep that up, so this starts lower.`
          : `${moved(base.growthPct)} over the last year.`,
    margin:
      base.netMarginPct === null
        ? 'The filings give no profit, so this starts at a middling 10%.'
        : base.marginFrom === 'filed'
          ? `It kept ${base.netMarginPct}% of its revenue as profit last year.`
          : base.marginFrom === 'operating'
            ? `Last year shows ${base.netMarginPct}%, lifted by a one-off, so this starts from operating profit after tax.`
            : `Last year shows ${base.netMarginPct}%, which says little about a normal year, so this starts at a middling 10%.`,
    multiple:
      base.peRatio === null
        ? `It has no usable price to earnings today, so this starts at ${START_MULTIPLE} like every stock here.`
        : `It trades at ${base.peRatio} times profit today.`,
    years: 'How long you would hold it.',
    dilution:
      base.shareChangePct === null
        ? 'More shares means a smaller slice for each owner.'
        : Math.abs(base.shareChangePct) < 0.5
          ? 'The share count barely moved last year.'
          : base.shareChangePct > 0
            ? `Last year brought ${base.shareChangePct}% more shares, so each owns a smaller slice.`
            : `Last year brought ${Math.abs(base.shareChangePct)}% fewer shares, so each owns a larger slice.`,
    want: 'Used to work backwards from today’s price.',
  };
  const slider = (name: keyof Assumptions, label: string) => (
    <Slider key={base.slug + name} name={name} label={label} hint={hints[name]} value={a[name]} onChange={change} />
  );

  return (
    <div className={styles.desk}>
      <section className={`card ${styles.inputs}`} aria-label="Your assumptions">
        <form onSubmit={pick} className={styles.pick}>
          <StockPicker label="Stock" stocks={bases} value={text} onChange={setText} />
          <button type="submit" className="btn btn-secondary" disabled={!text.trim()}>
            Open
          </button>
        </form>
        {note && (
          <p className="small" role="status">
            {note}
          </p>
        )}
        {held.length > 0 && (
          <div className={styles.held} role="group" aria-label="Open one of your stocks">
            <span className="muted small">Yours:</span>
            {held.slice(0, 8).map((b) => (
              <button key={b.ticker} type="button" aria-pressed={b.slug === base.slug} onClick={() => open(b.slug)}>
                {b.ticker}
              </button>
            ))}
          </div>
        )}
        {slider('growth', 'Revenue growth a year')}
        {slider('margin', 'Profit margin by then')}
        {slider('multiple', 'Price to earnings by then')}
        {slider('years', 'Years')}
        {slider('dilution', 'Change in share count a year')}
        {slider('want', 'Return you want a year')}
        {changed && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(base.slug)}>
            <RotateCcw size={14} aria-hidden="true" /> Back to the figures from the filings
          </button>
        )}
      </section>

      <div className={styles.results}>
        <section className="card">
          <p className={styles.who}>
            <Link href={`/stocks/${base.slug}`} className="ticker-badge">
              {base.ticker}
            </Link>{' '}
            <strong>{base.name}</strong>{' '}
            <span className="muted">
              {formatCurrency(base.price)}, {formatMarketCap(base.marketCapUsdM)}
            </span>
          </p>
          <h2 className={styles.needed}>
            To earn {a.want}% a year, revenue {speed(needed)}.
          </h2>
          <p className={styles.versus}>
            {base.growthPct !== null && (
              <>
                {moved(base.growthPct)} last year
                {needed > base.growthPct
                  ? ', so the price counts on more than that.'
                  : ', so the price asks for less than that.'}{' '}
              </>
            )}
            That is over {a.years} {a.years === 1 ? 'year' : 'years'}, ending at a {a.margin}% margin and {a.multiple} times
            profit.
          </p>
          <KeepWatch key={base.slug} base={base} needed={needed} a={a} />
        </section>

        <section className="card" aria-live="polite">
          <h2 className={styles.sum}>With your {a.growth}% growth</h2>
          <dl className="figures">
            <div>
              <dt>Your return</dt>
              <dd className={result.yearlyPct >= a.want ? 'up' : 'down'}>
                {formatSignedPct(result.yearlyPct)}
                <small>a year, before dividends</small>
              </dd>
            </div>
            <div>
              <dt>Share price in {endYear}</dt>
              <dd>
                {formatCurrency(result.price)}
                <small>now {formatCurrency(base.price)}</small>
              </dd>
            </div>
            <div>
              <dt>Revenue in {endYear}</dt>
              <dd>
                {formatMarketCap(result.revenueUsdM)}
                <small>now {formatMarketCap(base.revenueUsdM)}</small>
              </dd>
            </div>
            <div>
              <dt>Profit in {endYear}</dt>
              <dd>
                {formatMarketCap(result.profitUsdM)}
                <small>{a.margin}% of revenue</small>
              </dd>
            </div>
          </dl>
          {base.financial && (
            <p className="muted small">
              {base.name} is a lender, fund or property company. Revenue growth says less about those, so read this one with care.
            </p>
          )}
        </section>

        <Differently base={base} a={a} />
        <p className="muted small">
          A sum, not a forecast. It leaves out dividends, debt that has to be repaid and anything nobody expected. The address
          keeps your numbers, so you can save or share it.
        </p>
      </div>
    </div>
  );
}
