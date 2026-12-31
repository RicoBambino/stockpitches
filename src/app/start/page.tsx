import type { Metadata } from 'next';
import { StartFlow } from '@/components/StartFlow';
import { SITE_URL } from '@/lib/format';
import { getAllAuthors, getCalls, getCallsForAuthor, getCoverageCards, getTrackRecord } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Get started',
  description: 'Add the stocks you own and see in two minutes who has pitched them, who is short, and which checks fail. No account needed.',
  alternates: { canonical: `${SITE_URL}/start` },
};

const POPULAR = 14;

export interface StartAuthor {
  slug: string;
  firm: string;
  scoredCalls: number;
  avgAlphaPct: number | null;
  tickers: string[];
}

export default function StartPage() {
  // Newest calls first, one per stock: the names people are writing about right now.
  const popular = [...new Set(getCalls().map((c) => c.ticker))].slice(0, POPULAR);
  const authors = getAllAuthors()
    .map((a) => ({ author: a, record: getTrackRecord(a.id), calls: getCallsForAuthor(a.id) }))
    .filter(({ calls }) => calls.length > 0)
    .sort((a, b) => b.record.scoredCalls - a.record.scoredCalls)
    .map(
      ({ author, record, calls }): StartAuthor => ({
        slug: author.slug,
        firm: author.firm,
        scoredCalls: record.scoredCalls,
        avgAlphaPct: record.avgAlphaPct,
        tickers: [...new Set(calls.map((c) => c.ticker))],
      })
    );
  return (
    <div className="container page-shell">
      <StartFlow coverage={getCoverageCards()} popular={popular} authors={authors} />
    </div>
  );
}
