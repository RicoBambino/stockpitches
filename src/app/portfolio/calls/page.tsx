import type { Metadata } from 'next';
import { MyCalls } from '@/components/MyCalls';
import { MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { SITE_URL } from '@/lib/format';
import { getAllAuthors, getStockOptions, getTrackRecord } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Your track record',
  description: 'Write down your own calls and have them scored by the same rules as the authors: next market open, measured against the index.',
  alternates: { canonical: `${SITE_URL}/portfolio/calls` },
};

export default function MyCallsPage() {
  const scores = getAllAuthors()
    .map((a) => getTrackRecord(a.id))
    .filter((r) => r.scoredCalls >= MIN_CALLS_TO_RANK)
    .map((r) => r.skillScore!);
  return (
    <>
      <header className="page-head">
        <h1>How good are your own calls?</h1>
        <p>
          Write down what you bought or bet against, and why. We score it by the same rules as every author: from the next
          market open, against the index.
        </p>
      </header>
      <MyCalls stocks={getStockOptions()} scores={scores} />
    </>
  );
}
