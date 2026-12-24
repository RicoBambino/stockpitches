'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { SubscriptionTier, WatchlistEntry } from '@/lib/types';

interface ProContextValue {
  tier: SubscriptionTier;
  isPro: boolean;
  setTier: (tier: SubscriptionTier) => void;
  watchlist: WatchlistEntry[];
  isWatched: (ticker: string) => boolean;
  toggleWatchlist: (ticker: string) => void;
  updateWatchlistNote: (ticker: string, notes: string, minConvictionAlert: number | null) => void;
  dossierViewsRemaining: number;
  recordDossierView: (ticker: string) => boolean;
}

const ProContext = createContext<ProContextValue | null>(null);

const STORAGE_TIER = 'stockpitches_tier_v1';
const STORAGE_WATCHLIST = 'stockpitches_watchlist_v1';
const STORAGE_VIEWS = 'stockpitches_dossier_views_v1';
const FREE_DOSSIER_LIMIT = 3;

const DEFAULT_WATCHLIST: WatchlistEntry[] = [
  {
    ticker: 'WISE',
    addedAt: '2026-12-18T14:00:00Z',
    alertOnNewPitch: true,
    minConvictionAlert: 90,
    notes: 'Monitoring US primary listing update & Wise Platform bank ramp.',
  },
  {
    ticker: 'CSU',
    addedAt: '2026-12-15T10:30:00Z',
    alertOnNewPitch: true,
    minConvictionAlert: 88,
    notes: 'Track annual M&A capital deployment pace.',
  },
  {
    ticker: 'EVO',
    addedAt: '2026-12-20T09:15:00Z',
    alertOnNewPitch: true,
    minConvictionAlert: 85,
    notes: 'Deep value buyback yield >6.5%. Watch Asia sequential recovery.',
  },
];

export function ProProvider({ children }: { children: React.ReactNode }) {
  const [tier, setTierState] = useState<SubscriptionTier>('free');
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(DEFAULT_WATCHLIST);
  const [viewedTickers, setViewedTickers] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const savedTier = localStorage.getItem(STORAGE_TIER) as SubscriptionTier | null;
        if (savedTier === 'free' || savedTier === 'pro' || savedTier === 'institutional') {
          setTierState(savedTier);
        }
        const savedWl = localStorage.getItem(STORAGE_WATCHLIST);
        if (savedWl) {
          const parsed = JSON.parse(savedWl);
          if (Array.isArray(parsed)) setWatchlist(parsed);
        }
        const savedViews = localStorage.getItem(STORAGE_VIEWS);
        if (savedViews) {
          const parsed = JSON.parse(savedViews);
          if (Array.isArray(parsed)) setViewedTickers(parsed);
        }
      } catch {
        // Ignore storage errors in private browsing
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setTier = (next: SubscriptionTier) => {
    setTierState(next);
    try {
      localStorage.setItem(STORAGE_TIER, next);
    } catch {
      // ignore
    }
  };

  const isWatched = (ticker: string) =>
    watchlist.some((w) => w.ticker.toUpperCase() === ticker.toUpperCase());

  const toggleWatchlist = (ticker: string) => {
    const sym = ticker.toUpperCase();
    setWatchlist((prev) => {
      const exists = prev.some((w) => w.ticker.toUpperCase() === sym);
      const next = exists
        ? prev.filter((w) => w.ticker.toUpperCase() !== sym)
        : [
            {
              ticker: sym,
              addedAt: new Date().toISOString(),
              alertOnNewPitch: true,
              minConvictionAlert: 85,
              notes: '',
            },
            ...prev,
          ];
      try {
        localStorage.setItem(STORAGE_WATCHLIST, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const updateWatchlistNote = (
    ticker: string,
    notes: string,
    minConvictionAlert: number | null
  ) => {
    const sym = ticker.toUpperCase();
    setWatchlist((prev) => {
      const next = prev.map((item) =>
        item.ticker.toUpperCase() === sym
          ? { ...item, notes, minConvictionAlert }
          : item
      );
      try {
        localStorage.setItem(STORAGE_WATCHLIST, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const recordDossierView = (ticker: string) => {
    if (tier !== 'free') return true;
    const sym = ticker.toUpperCase();
    if (viewedTickers.includes(sym)) return true;
    if (viewedTickers.length >= FREE_DOSSIER_LIMIT) return false;
    const next = [...viewedTickers, sym];
    setViewedTickers(next);
    try {
      localStorage.setItem(STORAGE_VIEWS, JSON.stringify(next));
    } catch {
      // ignore
    }
    return true;
  };

  const isPro = tier === 'pro' || tier === 'institutional';
  const dossierViewsRemaining = isPro
    ? 999
    : Math.max(0, FREE_DOSSIER_LIMIT - viewedTickers.length);

  return (
    <ProContext.Provider
      value={{
        tier,
        isPro,
        setTier,
        watchlist,
        isWatched,
        toggleWatchlist,
        updateWatchlistNote,
        dossierViewsRemaining,
        recordDossierView,
      }}
    >
      {children}
    </ProContext.Provider>
  );
}

export function usePro() {
  const ctx = useContext(ProContext);
  if (!ctx) {
    throw new Error('usePro must be used inside ProProvider');
  }
  return ctx;
}
