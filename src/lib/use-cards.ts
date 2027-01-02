'use client';

import { useEffect, useMemo, useState } from 'react';
import type { StocksAnswer } from '@/app/api/stocks/route';
import type { CoverageCard } from '@/lib/portfolio';

const TRIES = 3;

/**
 * The cards sent with the page, plus those of the reader's own stocks that nobody has pitched. These
 * are fetched, because no page can carry every listed company. `unread` are real stocks we could not
 * read this time, which is not the same as a ticker we do not know.
 */
export function useCards(
  coverage: CoverageCard[],
  tickers: string[]
): { cards: Map<string, CoverageCard>; looking: boolean; unread: Set<string> } {
  const known = useMemo(() => new Map(coverage.map((c) => [c.ticker, c])), [coverage]);
  const asked = [...new Set(tickers.filter((t) => !known.has(t)))].sort().join(',');
  const [answer, setAnswer] = useState<{ to: string; cards: CoverageCard[]; unread: string[]; done: boolean }>({ to: '', cards: [], unread: [], done: true });

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    (async () => {
      for (let i = 0; i < TRIES; i++) {
        try {
          const res = await fetch(`/api/stocks?tickers=${asked}`, { signal: controller.signal });
          if (!res.ok) break;
          const { cards, waiting }: StocksAnswer = await res.json();
          const done = !waiting.length || i === TRIES - 1;
          setAnswer({ to: asked, cards, unread: waiting, done });
          if (done) return;
        } catch {
          break;
        }
      }
      if (controller.signal.aborted) return;
      setAnswer((a) => {
        const have = new Set(a.cards.map((c) => c.ticker));
        return { to: asked, cards: a.cards, unread: asked.split(',').filter((t) => !have.has(t)), done: true };
      });
    })();
    return () => controller.abort();
  }, [asked]);

  // While a longer list is on its way, the stocks we already have stay on the page.
  const cards = useMemo(() => new Map([...known, ...answer.cards.map((c) => [c.ticker, c] as const)]), [known, answer]);
  const unread = useMemo(() => new Set(answer.unread), [answer]);
  return { cards, looking: asked !== '' && !(answer.to === asked && answer.done), unread };
}
