import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthorDuel } from '@/components/AuthorDuel';
import { SITE_URL } from '@/lib/format';
import { authorSheet } from '@/lib/head-to-head';
import { getAllAuthors, getCallsForAuthor, getTrackRecord } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Compare authors',
  description:
    'Two or three independent stock writers side by side: every scored call, long and short records, and whether the gap between them means anything yet.',
  alternates: { canonical: `${SITE_URL}/authors/compare` },
};

export default function CompareAuthorsPage() {
  const sheets = getAllAuthors()
    .map((a) => authorSheet(a, getTrackRecord(a.id), getCallsForAuthor(a.id)))
    .filter((s) => s.record.openCalls > 0)
    .sort((a, b) => b.record.scoredCalls - a.record.scoredCalls || a.firm.localeCompare(b.firm));
  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/authors">Scoreboard</Link>
        <span aria-hidden="true">/</span>
        <span>Compare</span>
      </nav>
      <header className="page-head">
        <h1>Compare authors</h1>
        <p>Up to three side by side. The address keeps your choice, so you can share it.</p>
      </header>
      <Suspense fallback={<div className="card muted" style={{ minHeight: '100vh' }}>Loading the records</div>}>
        <AuthorDuel sheets={sheets} start={sheets.slice(0, 2).map((s) => s.slug)} />
      </Suspense>
    </div>
  );
}
