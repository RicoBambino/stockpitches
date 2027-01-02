import type { Metadata } from 'next';
import Link from 'next/link';
import { ResultsList } from '@/components/ResultsList';
import { SITE_URL } from '@/lib/format';
import { getLatestResults } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Latest results',
  description: 'What the newest company reports changed: revenue, margins, share count, and which checks crossed their line.',
  alternates: { canonical: `${SITE_URL}/results` },
};

export default function ResultsPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 1000 }}>
      <header className="page-head">
        <h1>Latest results</h1>
        <p>
          What each new report changed at the companies people are writing about, and which of our checks crossed their line. The next
          ones are on the <Link href="/calendar">calendar</Link>.
        </p>
      </header>
      <ResultsList rows={getLatestResults()} />
    </div>
  );
}
