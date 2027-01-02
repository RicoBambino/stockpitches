import type { Metadata } from 'next';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { EDITOR_EMAIL } from '@/lib/author-desk';
import { SITE_URL } from '@/lib/format';
import { getAllAuthors } from '@/lib/repository';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { AuthorDesk } from './AuthorDesk';
import styles from './desk.module.css';

export const metadata: Metadata = {
  title: 'For authors',
  description:
    'Reply to a call, tell readers when you sold, and say which of your claims came true. Free, and it never changes a score.',
  alternates: { canonical: `${SITE_URL}/authors/desk` },
};

const POINTS = [
  ['Reply to any call', 'Your words appear on the receipt, the stock page and your own page, with the date.'],
  ['Tell readers when you sold', 'We show the day you sold next to the day you told us. The score keeps running.'],
  ['Say which claims came true', 'Your verdict stands next to what the filings say, whether they agree or not.'],
];

export default function DeskPage() {
  const feeds = new Set(PUBLIC_RESEARCH_FEEDS.map((f) => f.authorSlug));
  const authors = getAllAuthors()
    .filter((a) => feeds.has(a.slug))
    .map((a) => ({ slug: a.slug, firm: a.firm }))
    .sort((a, b) => a.firm.localeCompare(b.firm));
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Your calls, in your words</h1>
        <p>
          For writers whose calls we follow. It is free. Nothing you write here can raise a score, and nobody can take a losing
          call off their record.
        </p>
      </header>
      <ul className={styles.points}>
        {POINTS.map(([title, text]) => (
          <li key={title}>
            <strong>{title}</strong>
            <p>{text}</p>
          </li>
        ))}
      </ul>
      {isSupabaseConfigured() ? (
        <AuthorDesk authors={authors} />
      ) : (
        <section className={`card ${styles.panel}`}>
          <h2>Accounts are not connected on this site yet</h2>
          <p>
            Until they are, write to{' '}
            <a href={`mailto:${EDITOR_EMAIL}`} className="text-link">
              {EDITOR_EMAIL}
            </a>{' '}
            from your publication’s address and we add your words by hand.
          </p>
        </section>
      )}
    </div>
  );
}
