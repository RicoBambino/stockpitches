'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { TRIAL_DAYS } from '@/lib/plans';
import styles from './UnlockDossier.module.css';

export function UnlockDossier({
  slug,
  remaining,
  limit,
  contents,
}: {
  slug: string;
  remaining: number;
  limit: number;
  contents: string[];
}) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'opening' | 'error'>('idle');

  if (!contents.length) return null;
  const list = new Intl.ListFormat('en', { type: 'conjunction' }).format(contents);

  async function unlock() {
    setState('opening');
    const res = await fetch('/api/meter/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    }).catch(() => null);
    if (res?.ok) router.refresh();
    else setState('error');
  }

  return (
    <section className={styles.box}>
      <div>
        <h2>{remaining > 0 ? 'Open the full dossier' : 'You have read your free dossiers this month'}</h2>
        <p>
          It adds {list}.{' '}
          {remaining > 0
            ? `You have ${remaining} of ${limit} free dossiers left this month.`
            : `Pro opens every dossier. Try it for ${TRIAL_DAYS} days without a card.`}
        </p>
        {state === 'error' && (
          <p className="down small" role="alert">
            That did not work. Please try again.
          </p>
        )}
      </div>
      <div className={styles.actions}>
        {remaining > 0 && (
          <button type="button" className="btn btn-emerald" onClick={unlock} disabled={state === 'opening'}>
            {state === 'opening' ? 'Opening' : 'Open for free'}
          </button>
        )}
        <Link href="/pricing" className={`btn ${remaining > 0 ? 'btn-secondary' : 'btn-emerald'}`}>
          See Pro
        </Link>
      </div>
    </section>
  );
}
