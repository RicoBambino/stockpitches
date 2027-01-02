import Link from 'next/link';
import type { YearGroup } from '@/engine/year-review';
import { Pct } from '@/components/ui';
import styles from './ResultBars.module.css';

/** Average results on one shared scale, growing left or right from the index. */
export function ResultBars({ groups, href }: { groups: YearGroup[]; href?: (key: string) => string }) {
  const limit = Math.max(1, ...groups.map((g) => Math.abs(g.averagePct ?? 0)));
  return (
    <ul className={styles.list}>
      {groups.map((g) => {
        const width = (Math.abs(g.averagePct ?? 0) / limit) * 50;
        return (
          <li key={g.key}>
            <div className={styles.name}>
              {href ? <Link href={href(g.key)}>{g.label}</Link> : g.label}
              <small>
                {g.calls} {g.calls === 1 ? 'call' : 'calls'}
                {g.scored > 1 && `, ${g.aheadPct}% ahead`}
              </small>
            </div>
            <span className={styles.track} aria-hidden="true">
              {g.averagePct !== null && (
                <i
                  className={g.averagePct >= 0 ? styles.ahead : styles.behind}
                  style={{ left: `${g.averagePct >= 0 ? 50 : 50 - width}%`, width: `${width}%` }}
                />
              )}
            </span>
            <span className={styles.value}>
              {g.averagePct === null ? <span className="muted small">Too new</span> : <Pct value={g.averagePct} />}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
