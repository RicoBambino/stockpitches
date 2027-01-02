'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { DEFAULT_RULES, DIP_OPTIONS, HOLD_OPTIONS, STOP_OPTIONS, type StrategyRules } from '@/engine/simulator';
import { toQuery } from '@/lib/simulator-rules';
import { TRIAL_DAYS } from '@/lib/plans';
import styles from './SimulatorControls.module.css';

const HOLD_TEXT: Record<number, string> = { 21: '1 month', 63: '3 months', 126: '6 months', 0: 'Never sell' };

export function SimulatorControls({
  rules,
  authors,
  sectors,
  locked,
}: {
  rules: StrategyRules;
  authors: { slug: string; name: string }[];
  sectors: { slug: string; name: string }[];
  locked: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (patch: Partial<StrategyRules>) =>
    start(() => router.replace(`/simulator${toQuery({ ...rules, ...patch })}`, { scroll: false }));

  return (
    <form className={styles.form} aria-busy={pending} onSubmit={(e) => e.preventDefault()}>
      <fieldset disabled={locked}>
        <legend>Your rules</legend>
        <label className="field">
          Which calls
          <select className="select-control" value={rules.direction} onChange={(e) => set({ direction: e.target.value as StrategyRules['direction'] })}>
            <option value="long">Long</option>
            <option value="short">Short</option>
            <option value="both">Long and short</option>
          </select>
        </label>
        <label className="field">
          From
          <select className="select-control" value={rules.authorSlug ?? ''} onChange={(e) => set({ authorSlug: e.target.value || null })}>
            <option value="">Every author</option>
            {authors.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          In
          <select className="select-control" value={rules.sectorSlug ?? ''} onChange={(e) => set({ sectorSlug: e.target.value || null })}>
            <option value="">Every sector</option>
            {sectors.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Buy
          <select className="select-control" value={rules.dipPct} onChange={(e) => set({ dipPct: Number(e.target.value) })}>
            {DIP_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d ? `Once it is ${d}% better than the author’s price` : 'At the next market open'}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Sell after
          <select className="select-control" value={rules.holdSessions} onChange={(e) => set({ holdSessions: Number(e.target.value) })}>
            {HOLD_OPTIONS.map((h) => (
              <option key={h} value={h}>
                {HOLD_TEXT[h]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Cut losses
          <select className="select-control" value={rules.stopPct} onChange={(e) => set({ stopPct: Number(e.target.value) })}>
            {STOP_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s ? `If it closes down ${s}%` : 'No stop'}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={rules.basis === 'stated'} onChange={(e) => set({ basis: e.target.checked ? 'stated' : 'any' })} />
          Only calls where the author named a side
        </label>
      </fieldset>
      {locked ? (
        <p className={styles.locked}>
          The four tests above are free. Mixing your own rules is part of Pro.{' '}
          <Link href="/pricing" className="text-link">
            Try it free for {TRIAL_DAYS} days
          </Link>
        </p>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => set(DEFAULT_RULES)}>
          Reset
        </button>
      )}
    </form>
  );
}
