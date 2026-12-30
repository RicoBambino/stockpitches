import Link from 'next/link';
import { Lock } from 'lucide-react';
import { formatSignedPct } from '@/lib/format';
import { TRIAL_DAYS } from '@/lib/plans';
import type { CallDirection, ThesisHealth, TrackRecord } from '@/lib/types';
import styles from './ui.module.css';

export function Pct({ value, digits = 1 }: { value: number | null | undefined; digits?: number }) {
  if (value === null || value === undefined) return <span className="muted">n/a</span>;
  const tone = value > 0 ? 'up' : value < 0 ? 'down' : '';
  return <span className={`mono ${tone}`}>{formatSignedPct(value, digits)}</span>;
}

export function Side({ direction }: { direction: CallDirection | 'mixed' }) {
  const text = { long: 'Long', short: 'Short', mixed: 'Long and short' }[direction];
  return <span className={`${styles.side} ${direction === 'long' ? styles.long : direction === 'short' ? styles.short : ''}`}>{text}</span>;
}

export const HEALTH_TEXT: Record<ThesisHealth, string> = {
  intact: 'Checks pass',
  played_out: 'Targets met',
  under_pressure: 'Mixed checks',
  broken: 'Checks fail',
  pending_filings: 'Awaiting filings',
};

const HEALTH_TONE: Record<ThesisHealth, string> = {
  intact: styles.good,
  played_out: styles.good,
  under_pressure: styles.warn,
  broken: styles.bad,
  pending_filings: styles.idle,
};

export function Health({ value }: { value: ThesisHealth }) {
  return <span className={`${styles.health} ${HEALTH_TONE[value]}`}>{HEALTH_TEXT[value]}</span>;
}

/** 50 is neutral. The bar grows from the middle so a weak score never looks like a half-full one. */
export function SignalMeter({ score, large = false }: { score: number | null | undefined; large?: boolean }) {
  if (score === null || score === undefined) {
    return <span className="muted small">Not enough evidence</span>;
  }
  const from = Math.min(50, score);
  return (
    <span className={`${styles.meter} ${large ? styles.meterLarge : ''}`}>
      <strong className="mono">{Math.round(score)}</strong>
      <span className={styles.track} aria-hidden="true">
        <span
          className={score >= 50 ? styles.fillGood : styles.fillBad}
          style={{ left: `${from}%`, width: `${Math.max(2, Math.abs(score - 50))}%` }}
        />
      </span>
      <span className="visually-hidden">out of 100, where 50 is neutral</span>
    </span>
  );
}

/** Hit rate with its 95% range, so three lucky calls do not look like skill. */
export function HitRate({ record }: { record: TrackRecord }) {
  if (record.hitRatePct === null) return <span className="muted small">No scored calls yet</span>;
  const low = record.hitRateLowPct!;
  const high = record.hitRateHighPct!;
  return (
    <span className={styles.hit}>
      <span className="mono">{Math.round(record.hitRatePct)}%</span>
      <span className={styles.range} aria-hidden="true">
        <span className={styles.half} />
        <span className={styles.band} style={{ left: `${low}%`, width: `${high - low}%` }} />
        <span className={styles.point} style={{ left: `${record.hitRatePct}%` }} />
      </span>
      <span className="visually-hidden">
        likely between {low}% and {high}%
      </span>
    </span>
  );
}

export function UpgradeNote({ children, cta = `Try Pro free for ${TRIAL_DAYS} days` }: { children: React.ReactNode; cta?: string }) {
  return (
    <div className={styles.upgrade}>
      <Lock size={16} aria-hidden="true" />
      <p>{children}</p>
      <Link href="/pricing" className="btn btn-emerald btn-sm">
        {cta}
      </Link>
    </div>
  );
}
