'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import type { CaseCard } from '@/app/api/cases/route';
import { CLAIM_LABELS } from '@/components/AuthorSaid';
import { Pct, Side } from '@/components/ui';
import { usePro } from '@/context/ProContext';
import styles from './CaseList.module.css';

/** The claims behind every call the reader follows, as the newest filings leave them. */
export function CaseList() {
  const { portfolio, removeCase } = usePro();
  const asked = portfolio.cases.map((c) => c.callId).join(',');
  const [answer, setAnswer] = useState<{ to: string; cards: CaseCard[] | null }>({ to: '', cards: [] });

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    fetch(`/api/cases?ids=${encodeURIComponent(asked)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<CaseCard[]>) : null))
      .then((cards) => setAnswer({ to: asked, cards }))
      .catch(() => !controller.signal.aborted && setAnswer({ to: asked, cards: null }));
    return () => controller.abort();
  }, [asked]);

  if (!asked) {
    return (
      <p className="muted">
        None yet. Open a call on the{' '}
        <Link href="/" className="text-link">
          ideas page
        </Link>{' '}
        and tap “Follow this case”. We then watch every claim behind it.
      </p>
    );
  }
  if (answer.cards === null) return <p className="muted">We could not load the claims just now. Reload the page to try again.</p>;
  const byId = new Map(answer.cards.map((c) => [c.callId, c]));

  return (
    <ul className={styles.cases}>
      {portfolio.cases.map((item) => {
        const card = byId.get(item.callId);
        if (!card) {
          return (
            <li key={item.id} className="card">
              <header>
                <span className="muted">{answer.to === asked ? 'This call is no longer on the site.' : 'Opening the case'}</span>
                <button type="button" className={styles.icon} onClick={() => removeCase(item.id)} aria-label="Stop following this case">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </header>
            </li>
          );
        }
        const failing = card.claims.filter((c) => c.status === 'broken').length;
        return (
          <li key={item.id} className="card">
            <header>
              <div>
                <Side direction={card.direction} />{' '}
                <Link href={`/calls/${card.callId}`} className={styles.name}>
                  {card.authorFirm} on {card.companyName}
                </Link>
                <p className="muted small">
                  {failing ? `${failing} of ${card.claims.length} no longer hold.` : `None of the ${card.claims.length} has failed.`}{' '}
                  {card.alphaPct !== null && (
                    <>
                      <Pct value={card.alphaPct} /> against the index
                    </>
                  )}
                </p>
              </div>
              <button type="button" className={styles.icon} onClick={() => removeCase(item.id)} aria-label={`Stop following ${card.authorFirm} on ${card.companyName}`}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </header>
            <ul className={styles.claims}>
              {card.claims.map((c) => (
                <li key={c.id}>
                  <strong className={CLAIM_LABELS[c.status].tone}>{CLAIM_LABELS[c.status].label}</strong>
                  <span>
                    {c.statement}
                    <span className="muted small">
                      {c.isAuthors ? 'Said by the author' : 'Our check'}
                      {c.evidence && `. ${c.evidence}`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
