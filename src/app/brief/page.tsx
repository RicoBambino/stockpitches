import type { Metadata } from 'next';
import Link from 'next/link';
import { getCalls, getEvents, getLiveStore, getSetups } from '@/lib/repository';
import { formatDay, SITE_URL } from '@/lib/format';
import type { EventType, FeedEvent } from '@/engine/events';
import { EventFeed } from '@/components/EventFeed';
import { NewsletterBox } from '@/components/NewsletterBox';
import { SetupList } from '@/components/SetupCard';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'The weekly brief',
  description: 'The past week in public stock pitches: new calls, failed checks, insider buying and the setups that stand out.',
  alternates: { canonical: `${SITE_URL}/brief` },
};

const SECTIONS: { title: string; types: EventType[] }[] = [
  { title: 'New calls', types: ['new_call', 'short_report'] },
  { title: 'Before the results', types: ['before_results'] },
  { title: 'Warnings from filings', types: ['warning'] },
  { title: 'Trouble', types: ['checks_failing'] },
  { title: 'Results', types: ['results'] },
  { title: 'Dividends', types: ['dividend'] },
  { title: 'What changed in annual reports', types: ['risk_change'] },
  { title: 'Insiders', types: ['insider_buying'] },
  { title: 'Big owners', types: ['big_owner'] },
  { title: 'Moves', types: ['big_move', 'target_reached'] },
  { title: 'Company news', types: ['company_news'] },
];

export default function BriefPage() {
  const asOf = getLiveStore().lastUpdatedAt;
  const from = new Date(Date.parse(asOf) - 7 * 86_400_000).toISOString().slice(0, 10);
  const week = getEvents().filter((e) => e.date >= from);
  const count = (...types: EventType[]) => week.filter((e) => types.includes(e.type)).length;
  const picks = getSetups()
    .filter((s) => s.rows.length && s.id !== 'thesis-in-trouble')
    .slice(0, 3)
    .map((s) => s.rows[0]);
  const parts = [
    [count('new_call'), 'new long call'],
    [count('short_report'), 'short report'],
    [count('checks_failing'), 'failed check'],
    [count('insider_buying'), 'insider purchase'],
    [count('big_move', 'target_reached'), 'big move'],
  ]
    .filter(([n]) => n)
    .map(([n, text]) => `${n} ${text}${n === 1 ? '' : 's'}`);
  const summary = new Intl.ListFormat('en-US').format(parts);
  const scored = getCalls().filter((c) => c.status === 'scored');
  const ahead = scored.filter((c) => c.alphaPct! > 0).length;

  return (
    <div className="container page-shell" style={{ maxWidth: 860 }}>
      <header className={styles.masthead}>
        <h1 className="display">The weekly brief</h1>
        <p>
          {formatDay(from)} to {formatDay(asOf)}
        </p>
      </header>
      <p className={styles.lead}>
        {summary ? `This week brought ${summary}.` : 'A quiet week, with nothing new to report.'} Across everything on the books, {ahead} of{' '}
        {scored.length} scored calls are ahead of the index.
      </p>
      {SECTIONS.map(({ title, types }) => {
        const items: FeedEvent[] = week.filter((e) => types.includes(e.type));
        return items.length ? (
          <section key={title} className={styles.part}>
            <h2 className="display">{title}</h2>
            <EventFeed events={items} />
          </section>
        ) : null;
      })}
      {picks.length > 0 && (
        <section className={styles.part}>
          <h2 className="display">Standing out on the screens</h2>
          <SetupList rows={picks} />
          <Link href="/setups" className="text-link">
            See every setup
          </Link>
        </section>
      )}
      <div className="section">
        <NewsletterBox />
      </div>
    </div>
  );
}
