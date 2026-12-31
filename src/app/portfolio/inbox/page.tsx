import type { Metadata } from 'next';
import { InboxList } from '@/components/InboxList';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Your inbox',
  description: 'Everything that changed on the stocks you own, the authors you follow, and the checks and prices you watch.',
  alternates: { canonical: `${SITE_URL}/portfolio/inbox` },
};

export default function InboxPage() {
  return (
    <>
      <header className="page-head">
        <h1>Inbox</h1>
        <p>What changed on your stocks, the authors you follow, and the checks, prices and screens you watch.</p>
      </header>
      <InboxList />
    </>
  );
}
