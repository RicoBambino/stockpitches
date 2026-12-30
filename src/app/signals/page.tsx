import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getServerEntitlement } from '@/lib/auth';
import { getEvents, getLiveStore } from '@/lib/repository';
import { FREE_LIMITS } from '@/lib/plans';
import { formatDay, SITE_URL } from '@/lib/format';
import { freeCutoff, visibleEvents } from '@/lib/signals';
import { SignalFeed } from '@/components/SignalFeed';
import { UpgradeNote } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Signals',
  description: 'A running log of new stock pitches, short reports, insider buying, failing SEC checks and big moves.',
  alternates: { canonical: `${SITE_URL}/signals` },
};

function Feed({ isPro }: { isPro: boolean }) {
  const events = getEvents();
  const cutoff = freeCutoff(getLiveStore().lastUpdatedAt);
  const visible = visibleEvents(events, isPro, cutoff);
  const hidden = events.length - visible.length;
  return (
    <>
      {hidden > 0 && (
        <div style={{ marginBottom: 20 }}>
          <UpgradeNote>
            {hidden} newer {hidden === 1 ? 'signal' : 'signals'} since {formatDay(cutoff)}. Free readers see failed checks,
            insider buying and big moves {FREE_LIMITS.signalDelayDays} days late, or once a week in the brief.
          </UpgradeNote>
        </div>
      )}
      <SignalFeed events={visible} />
    </>
  );
}

async function EntitledFeed() {
  const { isPro } = await getServerEntitlement();
  return <Feed isPro={isPro} />;
}

export default function SignalsPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 900 }}>
      <header className="page-head">
        <h1>Signals</h1>
        <p>
          Everything that changed for the stocks we track, dated by when it happened. Add stocks to your portfolio to get
          only the ones that concern you.
        </p>
      </header>
      <Suspense fallback={<Feed isPro={false} />}>
        <EntitledFeed />
      </Suspense>
    </div>
  );
}
