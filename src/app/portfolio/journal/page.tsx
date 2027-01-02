import type { Metadata } from 'next';
import { Journal } from '@/components/Journal';
import { SITE_URL } from '@/lib/format';
import { getJournalStocks } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Research journal',
  description: 'Write down why you own a stock. We save the price that day and bring the note back when it is time to check it.',
  alternates: { canonical: `${SITE_URL}/portfolio/journal` },
};

export default function JournalPage() {
  return (
    <>
      <header className="page-head">
        <h1>What did you think, and were you right?</h1>
        <p>Write down why you own a stock. We save the price that day, and bring the note back when it is time to check it.</p>
      </header>
      <Journal stocks={getJournalStocks()} />
    </>
  );
}
