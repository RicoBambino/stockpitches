import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, FileWarning, PenLine, Target, UserCheck } from 'lucide-react';
import { EVENT_LABELS, type EventType, type FeedEvent } from '@/engine/events';
import { formatDay } from '@/lib/format';
import styles from './EventFeed.module.css';

const ICONS: Record<EventType, typeof PenLine> = {
  new_call: PenLine,
  short_report: PenLine,
  checks_failing: FileWarning,
  insider_buying: UserCheck,
  big_move: ArrowUpRight,
  target_reached: Target,
};

export function EventFeed({ events, compact = false }: { events: FeedEvent[]; compact?: boolean }) {
  return (
    <ul className={`${styles.feed} ${compact ? styles.compact : ''}`}>
      {events.map((e) => {
        const Icon = e.type === 'big_move' && e.tone === 'negative' ? ArrowDownRight : ICONS[e.type];
        return (
          <li key={e.id}>
            <span className={`${styles.icon} ${styles[e.tone]}`}>
              <Icon size={16} aria-hidden="true" />
              <span className="visually-hidden">{EVENT_LABELS[e.type]}</span>
            </span>
            <div className={styles.body}>
              <Link href={`/stocks/${e.companySlug}`} className={styles.title}>
                {e.title}
              </Link>
              {!compact && <p>{e.detail}</p>}
            </div>
            <time dateTime={e.date}>{formatDay(e.date).replace(/, \d{4}$/, '')}</time>
          </li>
        );
      })}
    </ul>
  );
}
