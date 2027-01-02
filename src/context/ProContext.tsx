'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { switchOff } from '@/lib/phone';
import {
  EMPTY_PORTFOLIO,
  MAX_READ,
  PortfolioSchema,
  type FollowedCase,
  type Note,
  type OwnCall,
  type Portfolio,
  type Position,
  type PriceAlert,
  type SavedScreen,
  type UserThesis,
} from '@/lib/portfolio';
import { FREE_LIMITS, PRO_LIMITS, type LimitedList, type ListLimits } from '@/lib/plans';
import type { UserEntitlement } from '@/lib/types';

type SaveState = 'device' | 'saving' | 'saved' | 'error';
export type AddResult = 'added' | 'exists' | 'limit';
type New<T> = Omit<T, 'id' | 'createdAt'>;

interface ProContextValue {
  entitlement: UserEntitlement;
  isPro: boolean;
  authenticated: boolean;
  /** False until the browser has read stored data, so the page does not flash an empty state. */
  ready: boolean;
  saveState: SaveState;
  portfolio: Portfolio;
  limits: ListLimits;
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
  addThesis: (thesis: New<UserThesis>) => AddResult;
  removeThesis: (id: string) => void;
  addPriceAlert: (alert: New<PriceAlert>) => AddResult;
  removePriceAlert: (id: string) => void;
  addCall: (call: New<OwnCall>) => AddResult;
  updateCall: (id: string, patch: Partial<OwnCall>) => void;
  removeCall: (id: string) => void;
  addScreen: (screen: New<SavedScreen>) => AddResult;
  updateScreen: (id: string, patch: Partial<SavedScreen>) => void;
  removeScreen: (id: string) => void;
  addNote: (note: New<Note>) => AddResult;
  updateNote: (id: string, patch: Partial<Note>) => void;
  removeNote: (id: string) => void;
  addCase: (item: New<FollowedCase>) => AddResult;
  removeCase: (id: string) => void;
  setMarketInsiders: (on: boolean) => void;
  /** Makes new private links, which switches the old ones off, or only switches them off. False when it failed. */
  switchLinks: (on: boolean) => Promise<boolean>;
  /** Replaces the list of read inbox items. */
  setRead: (keys: string[]) => void;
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

const hasContent = (p: Portfolio) =>
  [p.positions, p.theses, p.follows, p.priceAlerts, p.calls, p.screens, p.notes, p.cases].some((list) => list.length > 0) || p.marketInsiders;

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
  // Two changes in one click must build on each other, so changes read this and not the last render.
  const latest = useRef<Portfolio>(EMPTY_PORTFOLIO);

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
          } else {
            start = { ...local, feedKey: parsed.data.feedKey };
            if (hasContent(local)) push(start);
          }
        }
      }
      latest.current = start;
      setPortfolio(start);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [push]);

  const limits: ListLimits = entitlement.isPro ? PRO_LIMITS : FREE_LIMITS;

  const save = (patch: Partial<Portfolio>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setPortfolio(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be full or blocked; the change still applies to this visit.
    }
    if (synced.current) push(next);
  };

  const stamp = () => ({ id: crypto.randomUUID(), createdAt: new Date().toISOString() });

  /** Adds to a list unless the plan is full or the same thing is already there. */
  function append<K extends Exclude<LimitedList, 'positions'>>(
    list: K,
    item: New<Portfolio[K][number]>,
    same: (existing: Portfolio[K][number]) => boolean = () => false
  ): AddResult {
    const current = latest.current[list] as Portfolio[K][number][];
    if (current.some(same)) return 'exists';
    if (current.length >= limits[list]) return 'limit';
    save({ [list]: [...current, { ...item, ...stamp() }] });
    return 'added';
  }

  const without = <T extends { id: string }>(items: T[], id: string) => items.filter((i) => i.id !== id);
  const patched = <T extends { id: string }>(items: T[], id: string, patch: Partial<T>) =>
    items.map((i) => (i.id === id ? { ...i, ...patch } : i));

  const isHeld = (ticker: string) => portfolio.positions.some((p) => p.ticker === ticker.toUpperCase());

  const addPositions: ProContextValue['addPositions'] = (items) => {
    const positions = [...latest.current.positions];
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
          boughtOn: null,
          note: '',
          addedAt: new Date().toISOString(),
        });
        added += 1;
      }
    }
    save({ positions });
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
      // While still signed in: this device should stop hearing about this reader's stocks.
      await switchOff().catch(() => null);
      await fetch('/api/auth/signout', { method: 'POST' });
      synced.current = false;
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Nothing to clear.
      }
      // A full load on purpose: it drops everything this tab still knows about the reader.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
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
      save({ positions: latest.current.positions.map((p) => (p.ticker === ticker ? { ...p, ...patch } : p)) }),
    removePosition: (ticker) =>
      save({ positions: latest.current.positions.filter((p) => p.ticker !== ticker.toUpperCase()) }),
    addThesis: (thesis) =>
      append(
        'theses',
        thesis,
        (t) =>
          t.ticker === thesis.ticker && t.metric === thesis.metric && t.operator === thesis.operator && t.target === thesis.target
      ),
    removeThesis: (id) => save({ theses: without(latest.current.theses, id) }),
    addPriceAlert: (alert) =>
      append(
        'priceAlerts',
        alert,
        (a) => a.ticker === alert.ticker && a.direction === alert.direction && a.price === alert.price
      ),
    removePriceAlert: (id) => save({ priceAlerts: without(latest.current.priceAlerts, id) }),
    addCall: (call) =>
      append(
        'calls',
        call,
        (c) => c.ticker === call.ticker && c.direction === call.direction && c.openedOn === call.openedOn
      ),
    updateCall: (id, patch) => save({ calls: patched(latest.current.calls, id, patch) }),
    removeCall: (id) => save({ calls: without(latest.current.calls, id) }),
    addScreen: (screen) => append('screens', screen, (s) => s.query === screen.query),
    updateScreen: (id, patch) => save({ screens: patched(latest.current.screens, id, patch) }),
    removeScreen: (id) => save({ screens: without(latest.current.screens, id) }),
    addNote: (note) => append('notes', note, (n) => n.ticker === note.ticker && n.text === note.text),
    updateNote: (id, patch) => save({ notes: patched(latest.current.notes, id, patch) }),
    removeNote: (id) => save({ notes: without(latest.current.notes, id) }),
    addCase: (item) => append('cases', item, (c) => c.callId === item.callId),
    removeCase: (id) => save({ cases: without(latest.current.cases, id) }),
    setMarketInsiders: (marketInsiders) => save({ marketInsiders }),
    switchLinks: async (on) => {
      try {
        const res = await fetch('/api/portfolio/links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ on }),
        });
        if (!res.ok) return false;
        const { feedKey } = (await res.json()) as Pick<Portfolio, 'feedKey'>;
        latest.current = { ...latest.current, feedKey };
        setPortfolio(latest.current);
        return true;
      } catch {
        return false;
      }
    },
    setRead: (read) => save({ read: read.slice(-MAX_READ) }),
    follows: (slug) => portfolio.follows.includes(slug),
    toggleFollow: (slug) => {
      const follows = latest.current.follows;
      save({ follows: follows.includes(slug) ? follows.filter((s) => s !== slug) : [...follows, slug] });
    },
  };

  return <ProContext.Provider value={value}>{children}</ProContext.Provider>;
}

const ProContext = createContext<ProContextValue | null>(null);

export function usePro() {
  const ctx = useContext(ProContext);
  if (!ctx) throw new Error('usePro must be used inside ProProvider');
  return ctx;
}
