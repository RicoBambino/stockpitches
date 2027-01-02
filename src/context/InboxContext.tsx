'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePro } from '@/context/ProContext';
import type { InboxAnswer } from '@/app/api/inbox/route';
import type { AlertItem } from '@/lib/inbox';
import type { Portfolio } from '@/lib/portfolio';

interface InboxValue {
  /** `empty`: the reader has not asked us to watch anything yet. */
  status: 'empty' | 'loading' | 'ready' | 'error';
  items: AlertItem[];
  hidden: number;
  /** Price alert id to the day it was reached. */
  reached: Record<string, string>;
  /** Note id to the price change since it was written, in percent. */
  sinceNote: Record<string, number>;
  unread: number;
  isRead: (item: AlertItem) => boolean;
  markRead: (keys: string[]) => void;
}

/** Older items stay in the list but do not ask for attention. */
const UNREAD_DAYS = 30;

const InboxContext = createContext<InboxValue | null>(null);

/** Only what decides the answer. Shares, costs and notes never leave the browser from here. */
export function question(p: Portfolio): string | null {
  if (![p.positions, p.follows, p.theses, p.priceAlerts, p.screens, p.notes, p.cases].some((list) => list.length) && !p.marketInsiders) return null;
  return JSON.stringify({
    positions: p.positions.map(({ ticker, addedAt }) => ({ ticker, addedAt })),
    follows: p.follows,
    theses: p.theses.map((t) => ({ ...t, note: '' })),
    priceAlerts: p.priceAlerts,
    screens: p.screens,
    notes: p.notes.map((n) => ({ ...n, text: '' })),
    cases: p.cases,
    marketInsiders: p.marketInsiders,
  });
}

export function InboxProvider({ children }: { children: React.ReactNode }) {
  const { portfolio, ready, setRead } = usePro();
  const [answer, setAnswer] = useState<{ to: string; body: InboxAnswer | null } | null>(null);
  const asked = useMemo(() => (ready ? question(portfolio) : null), [portfolio, ready]);

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    // A short wait turns a run of edits into one request.
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: asked,
          signal: controller.signal,
        });
        setAnswer({ to: asked, body: res.ok ? await res.json() : null });
      } catch {
        if (!controller.signal.aborted) setAnswer({ to: asked, body: null });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asked]);

  const body = asked ? (answer?.body ?? null) : null;
  const items = body?.items ?? [];
  const read = new Set(portfolio.read);
  const oldest = body ? new Date(Date.parse(body.asOf) - UNREAD_DAYS * 86_400_000).toISOString().slice(0, 10) : '';
  const isRead = (item: AlertItem) => read.has(item.key) || (item.date !== null && item.date < oldest);
  const value: InboxValue = {
    status: !asked ? (ready ? 'empty' : 'loading') : body ? 'ready' : answer?.to === asked ? 'error' : 'loading',
    items,
    hidden: body?.hidden ?? 0,
    reached: body?.reached ?? {},
    sinceNote: body?.sinceNote ?? {},
    unread: items.filter((i) => !isRead(i)).length,
    isRead,
    markRead: (keys) => {
      // Keys that left the inbox are dropped here, so a check that fails again later is new again.
      const current = new Set(items.map((i) => i.key));
      setRead([...new Set([...portfolio.read.filter((k) => current.has(k)), ...keys])]);
    },
  };
  return <InboxContext.Provider value={value}>{children}</InboxContext.Provider>;
}

export function useInbox() {
  const ctx = useContext(InboxContext);
  if (!ctx) throw new Error('useInbox must be used inside InboxProvider');
  return ctx;
}
