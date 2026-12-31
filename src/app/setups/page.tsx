import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerEntitlement } from '@/lib/auth';
import { getLiveStore, getSetups } from '@/lib/repository';
import { FREE_LIMITS } from '@/lib/plans';
import { formatDay, SITE_URL } from '@/lib/format';
import type { Setup } from '@/engine/setups';
import { SetupList } from '@/components/SetupCard';
import { UpgradeNote } from '@/components/ui';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Setups',
  description:
    'Six daily screens across every tracked stock pitch: cheaper than the author paid, insiders buying after the pitch, failing SEC checks and more.',
  alternates: { canonical: `${SITE_URL}/setups` },
};

function SetupSection({ setup, limit }: { setup: Setup; limit: number }) {
  const hidden = Math.max(0, setup.rows.length - limit);
  return (
    <section className={`card ${styles.setup}`} id={setup.id}>
      <header>
        <h2 className="display">{setup.question}</h2>
        <p>{setup.description}</p>
      </header>
      {setup.rows.length ? (
        <SetupList rows={setup.rows.slice(0, limit)} />
      ) : (
        <p className="muted">Nothing qualifies today. We would rather show an empty list than stretch the rule.</p>
      )}
      {hidden > 0 && (
        <UpgradeNote>
          {hidden} more {hidden === 1 ? 'stock fits' : 'stocks fit'} this screen today.
        </UpgradeNote>
      )}
    </section>
  );
}

function Sections({ limit }: { limit: number }) {
  return getSetups().map((s) => <SetupSection key={s.id} setup={s} limit={limit} />);
}

async function EntitledSections() {
  const { isPro } = await getServerEntitlement();
  return <Sections limit={isPro ? Infinity : FREE_LIMITS.setupRows} />;
}

export default function SetupsPage() {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Setups</h1>
        <p>
          Six questions worth asking about every pitch, answered from prices and SEC filings. Updated{' '}
          {formatDay(getLiveStore().lastUpdatedAt)}. These are screens, not recommendations.{' '}
          <Link href="/setups/record" className="text-link">
            See how they have done
          </Link>
        </p>
      </header>
      <nav className={styles.jump} aria-label="Jump to a setup">
        {getSetups().map((s) => (
          <a key={s.id} href={`#${s.id}`}>
            {s.title} <span className="mono">{s.rows.length}</span>
          </a>
        ))}
      </nav>
      <Suspense fallback={<Sections limit={FREE_LIMITS.setupRows} />}>
        <EntitledSections />
      </Suspense>
    </div>
  );
}
