'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';
import { usePro } from '@/context/ProContext';

/**
 * One tap instead of writing every check by hand. `settled` are claims that have failed or come true
 * already, so following an old call does not start with a pile of old news.
 */
export function FollowCase({ callId, count, settled }: { callId: string; count: number; settled: string[] }) {
  const { portfolio, ready, isPro, addCase, removeCase } = usePro();
  const [full, setFull] = useState(false);
  const mine = portfolio.cases.find((c) => c.callId === callId);
  return (
    <div>
      <button
        type="button"
        className={`btn ${mine ? 'btn-secondary' : 'btn-primary'}`}
        disabled={!ready}
        aria-pressed={Boolean(mine)}
        onClick={() => (mine ? removeCase(mine.id) : setFull(addCase({ callId, known: settled }) === 'limit'))}
      >
        {mine ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        {mine ? 'Stop following this case' : 'Follow this case'}
      </button>
      <p className="muted small" role="status" style={{ margin: '8px 0 0' }}>
        {full ? (
          <>
            The free plan follows one case at a time.{' '}
            <Link href="/portfolio/alerts#cases" className="text-link">
              Change it
            </Link>{' '}
            or{' '}
            <Link href="/pricing" className="text-link">
              see what Pro holds
            </Link>
            .
          </>
        ) : mine ? (
          <>
            You will hear when one of the {count} {count === 1 ? 'claim' : 'claims'} fails or comes true{isPro ? ', by email if alerts are on' : ''}. See them on{' '}
            <Link href="/portfolio/alerts#cases" className="text-link">
              your alerts
            </Link>
            .
          </>
        ) : (
          `We watch the ${count} ${count === 1 ? 'claim' : 'claims'} behind it against every new filing and tell you when one fails or comes true.`
        )}
      </p>
    </div>
  );
}
