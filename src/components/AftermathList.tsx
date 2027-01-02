import Link from 'next/link';
import { ArrowDownRight, FileWarning } from 'lucide-react';
import type { AlertAftermath, Tally as Counts } from '@/lib/aftermath';
import { formatDay } from '@/lib/format';
import { alertPath } from '@/lib/inbox';
import { EVENT_ICONS } from '@/components/EventFeed';
import { Pct } from '@/components/ui';
import feed from './EventFeed.module.css';
import styles from './AftermathList.module.css';

/** Dated alerts, each with what the stock and the index did from then on. */
export function AftermathList({ items }: { items: AlertAftermath[] }) {
  return (
    <ul className={feed.feed}>
      {items.map((i) => {
        const Icon = i.type === 'big_move' && i.tone === 'negative' ? ArrowDownRight : i.type ? EVENT_ICONS[i.type] : FileWarning;
        return (
          <li key={i.key}>
            <span className={`${feed.icon} ${feed[i.tone]}`}>
              <Icon size={17} aria-hidden="true" />
            </span>
            <div className={feed.body}>
              <Link href={alertPath(i)} prefetch={false} className={feed.title}>
                {i.title}
              </Link>
              {i.detail && <p>{i.detail}</p>}
              {i.sincePct !== null && (
                <p className={styles.since}>
                  Since then: {i.ticker} <Pct value={i.sincePct} />
                  {i.indexPct !== null && (
                    <>
                      , S&P 500 <Pct value={i.indexPct} />
                    </>
                  )}
                </p>
              )}
            </div>
            <time dateTime={i.date!}>{formatDay(i.date!)}</time>
          </li>
        );
      })}
    </ul>
  );
}

/** "3 of 5 then did worse than the index", whichever way it went. */
export function TallyFigure({ label, worse, better, warned }: Counts & { label: string; warned: boolean }) {
  const total = worse + better;
  if (!total) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {warned ? worse : better} of {total}
        <small>then did {warned ? 'worse' : 'better'} than the S&P 500</small>
      </dd>
    </div>
  );
}
