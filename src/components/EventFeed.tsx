import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Building2, CalendarClock, Coins, FileDiff, FileText, FileWarning, PenLine, PieChart, Target, TriangleAlert, UserCheck } from 'lucide-react';
import { EVENT_LABELS, eventPath, type EventType, type FeedEvent } from '@/engine/events';
import { formatDay } from '@/lib/format';
import styles from './EventFeed.module.css';

export const EVENT_ICONS: Record<EventType, typeof PenLine> = {
  warning: TriangleAlert,
  results: FileText,
  company_news: Building2,
  new_call: PenLine,
  short_report: PenLine,
  checks_failing: FileWarning,
  insider_buying: UserCheck,
  big_owner: PieChart,
  dividend: Coins,
  risk_change: FileDiff,
  before_results: CalendarClock,
  big_move: ArrowUpRight,
  target_reached: Target,
};

export function EventFeed({ events, compact = false }: { events: FeedEvent[]; compact?: boolean }) {
  return (
    <ul className={`${styles.feed} ${compact ? styles.compact : ''}`}>
      {events.map((e) => {
        const Icon = e.type === 'big_move' && e.tone === 'negative' ? ArrowDownRight : EVENT_ICONS[e.type];
        return (
          <li key={e.id}>
            <span className={`${styles.icon} ${styles[e.tone]}`}>
              <Icon size={16} aria-hidden="true" />
              <span className="visually-hidden">{EVENT_LABELS[e.type]}</span>
            </span>
            <div className={styles.body}>
              <Link href={eventPath(e)} className={styles.title}>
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
