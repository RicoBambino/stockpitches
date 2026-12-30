'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  EMPTY_PORTFOLIO,
  PortfolioSchema,
  type Portfolio,
  type Position,
  type UserThesis,
} from '@/lib/portfolio';
import { FREE_LIMITS, PRO_LIMITS } from '@/lib/plans';
import type { UserEntitlement } from '@/lib/types';

type SaveState = 'device' | 'saving' | 'saved' | 'error';
type AddResult = 'added' | 'exists' | 'limit';

interface ProContextValue {
  entitlement: UserEntitlement;
  isPro: boolean;
  authenticated: boolean;
  /** False until the browser has read stored data, so the page does not flash an empty state. */
  ready: boolean;
  saveState: SaveState;
  portfolio: Portfolio;
  limits: { positions: number; theses: number };
  signOut: () => Promise<void>;
  setViewAsPro: (pro: boolean) => Promise<void>;
  isHeld: (ticker: string) => boolean;
  addPositions: (items: { ticker: string; shares?: number | null; costBasis?: number | null }[]) => {
    added: number;
    skipped: number;
  };
  addPosition: (ticker: string) => AddResult;
  updatePosition: (ticker: string, patch: Partial<Position>) => void;
  removePosition: (ticker: string) => void;
  addThesis: (thesis: Omit<UserThesis, 'id' | 'createdAt'>) => AddResult;
  removeThesis: (id: string) => void;
  follows: (slug: string) => boolean;
  toggleFollow: (slug: string) => void;
}

const ANONYMOUS: UserEntitlement = {
  authenticated: false,
  userId: null,
  email: null,
  fullName: null,
  tier: 'free',
  isPro: false,
  role: 'user',
  isAdmin: false,
  hasStripeCustomer: false,
};

const STORAGE_KEY = 'stockpitches_portfolio_v3';
const LEGACY_KEY = 'stockpitches_watchlist_v2';

function readLocal(): Portfolio {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = PortfolioSchema.safeParse(JSON.parse(saved));
      if (parsed.success) return parsed.data;
    }
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '[]') as { ticker: string; addedAt: string }[];
    const parsed = PortfolioSchema.safeParse({
      ...EMPTY_PORTFOLIO,
      positions: legacy.map((w) => ({ ticker: w.ticker, addedAt: w.addedAt })),
    });
    if (parsed.success) return parsed.data;
  } catch {
    // Private browsing or damaged storage: start empty.
  }
  return EMPTY_PORTFOLIO;
}

const hasContent = (p: Portfolio) => p.positions.length + p.theses.length + p.follows.length > 0;

/**
 * Subscription state always comes from the server. Portfolio data lives in this browser until the
 * reader signs in; after that the account copy is the source of truth.
 */
export function ProProvider({ children }: { children: React.ReactNode }) {
  const [entitlement, setEntitlement] = useState<UserEntitlement>(ANONYMOUS);
  const [portfolio, setPortfolio] = useState<Portfolio>(EMPTY_PORTFOLIO);
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('device');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const synced = useRef(false);

  const push = useCallback((next: Portfolio) => {
    if (timer.current) clearTimeout(timer.current);
    setSaveState('saving');
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/portfolio', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
        setSaveState(res.ok ? 'saved' : 'error');
      } catch {
        setSaveState('error');
      }
    }, 600);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const local = readLocal();
      const me: UserEntitlement = await fetch('/api/auth/me', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : ANONYMOUS))
        .catch(() => ANONYMOUS);
      if (cancelled) return;
      setEntitlement(me);

      let start = local;
      if (me.authenticated) {
        const res = await fetch('/api/portfolio', { cache: 'no-store' }).catch(() => null);
        const parsed = res?.ok ? PortfolioSchema.safeParse(await res.json()) : null;
        if (cancelled) return;
        if (parsed?.success) {
          synced.current = true;
          if (hasContent(parsed.data)) {
            start = parsed.data;
            setSaveState('saved');
          } else if (hasContent(local)) push(local);
        }
      }
      setPortfolio(start);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [push]);

  const limits = entitlement.isPro
    ? { positions: PRO_LIMITS.positions, theses: PRO_LIMITS.theses }
    : { positions: FREE_LIMITS.positions, theses: FREE_LIMITS.theses };

  const save = (next: Portfolio) => {
    setPortfolio(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be full or blocked; the change still applies to this visit.
    }
    if (synced.current) push(next);
  };

  const isHeld = (ticker: string) => portfolio.positions.some((p) => p.ticker === ticker.toUpperCase());

  const addPositions: ProContextValue['addPositions'] = (items) => {
    const positions = [...portfolio.positions];
    let added = 0;
    let skipped = 0;
    for (const item of items) {
      const ticker = item.ticker.trim().toUpperCase();
      const existing = positions.findIndex((p) => p.ticker === ticker);
      if (existing >= 0) {
        if (item.shares) {
          positions[existing] = { ...positions[existing], shares: item.shares, costBasis: item.costBasis ?? positions[existing].costBasis };
        }
      } else if (positions.length >= limits.positions) {
        skipped += 1;
      } else {
        positions.push({
          ticker,
          shares: item.shares ?? null,
          costBasis: item.costBasis ?? null,
          note: '',
          addedAt: new Date().toISOString(),
        });
        added += 1;
      }
    }
    save({ ...portfolio, positions });
    return { added, skipped };
  };

  const value: ProContextValue = {
    entitlement,
    isPro: entitlement.isPro,
    authenticated: entitlement.authenticated,
    ready,
    saveState,
    portfolio,
    limits,
    signOut: async () => {
      await fetch('/api/auth/signout', { method: 'POST' });
      synced.current = false;
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Nothing to clear.
      }
      window.location.assign('/');
    },
    setViewAsPro: async (pro) => {
      await fetch('/api/preview/view-as', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pro }),
      });
      window.location.reload();
    },
    isHeld,
    addPositions,
    addPosition: (ticker) => {
      if (isHeld(ticker)) return 'exists';
      return addPositions([{ ticker }]).added ? 'added' : 'limit';
    },
    updatePosition: (ticker, patch) =>
      save({ ...portfolio, positions: portfolio.positions.map((p) => (p.ticker === ticker ? { ...p, ...patch } : p)) }),
    removePosition: (ticker) =>
      save({ ...portfolio, positions: portfolio.positions.filter((p) => p.ticker !== ticker.toUpperCase()) }),
    addThesis: (thesis) => {
      if (portfolio.theses.length >= limits.theses) return 'limit';
      const same = portfolio.theses.some(
        (t) => t.ticker === thesis.ticker && t.metric === thesis.metric && t.operator === thesis.operator && t.target === thesis.target
      );
      if (same) return 'exists';
      const theses = [...portfolio.theses, { ...thesis, id: crypto.randomUUID(), createdAt: new Date().toISOString() }];
      save({ ...portfolio, theses });
      return 'added';
    },
    removeThesis: (id) => save({ ...portfolio, theses: portfolio.theses.filter((t) => t.id !== id) }),
    follows: (slug) => portfolio.follows.includes(slug),
    toggleFollow: (slug) =>
      save({
        ...portfolio,
        follows: portfolio.follows.includes(slug)
          ? portfolio.follows.filter((s) => s !== slug)
          : [...portfolio.follows, slug],
      }),
  };

  return <ProContext.Provider value={value}>{children}</ProContext.Provider>;
}

const ProContext = createContext<ProContextValue | null>(null);

export function usePro() {
  const ctx = useContext(ProContext);
  if (!ctx) throw new Error('usePro must be used inside ProProvider');
  return ctx;
}
