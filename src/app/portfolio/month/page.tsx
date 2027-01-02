import { Suspense } from 'react';
import type { Metadata } from 'next';
import { MonthDesk } from '@/components/MonthDesk';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Your month',
  description: 'What changed on your stocks this month, and what the stocks did after each change.',
  alternates: { canonical: `${SITE_URL}/portfolio/month` },
};

export default function MonthPage() {
  return (
    <>
      <header className="page-head">
        <h1>Your month</h1>
        <p>What changed on the stocks and authors you follow, and what the stocks did after each change.</p>
      </header>
      <Suspense>
        <MonthDesk />
      </Suspense>
    </>
  );
}
