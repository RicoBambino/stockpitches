import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReplayDesk } from '@/components/ReplayDesk';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'What we would have told you',
  description: 'Enter the stocks you own and see every alert of the past year, with what each stock did afterwards. No account needed.',
  alternates: { canonical: `${SITE_URL}/replay` },
};

export default function ReplayPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 860 }}>
      <header className="page-head">
        <h1>What we would have told you</h1>
        <p>Enter the stocks you own. You see every alert of the past year, and what each stock did afterwards, good or bad.</p>
      </header>
      <Suspense fallback={<div className="card muted">Loading</div>}>
        <ReplayDesk />
      </Suspense>
    </div>
  );
}
