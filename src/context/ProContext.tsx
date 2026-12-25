'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { UserEntitlement } from '@/lib/types';

export interface WatchlistEntry {
  ticker: string;
  addedAt: string;
  alertOnThesisBroken: boolean;
  notes: string;
}

interface ProContextValue {
  entitlement: UserEntitlement;
  isPro: boolean;
  authenticated: boolean;
  signOut: () => Promise<void>;
  watchlist: WatchlistEntry[];
  isWatched: (ticker: string) => boolean;
  toggleWatchlist: (ticker: string) => void;
  importTickers: (tickers: string[]) => number;
  updateWatchlistNote: (ticker: string, notes: string) => void;
}

const DEFAULT_ENTITLEMENT: UserEntitlement = {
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

const ProContext = createContext<ProContextValue | null>(null);
const STORAGE_WATCHLIST = 'stockpitches_watchlist_v2';

/**
 * Hydrates user auth & Pro tier strictly from server-verified `/api/auth/me`
 * (backed by Supabase Auth JWT cookie + Postgres `stockpitches.profiles`).
 * Zero localStorage tier spoofing and zero fake Pro unlock buttons.
 */
export function ProProvider({ children }: { children: React.ReactNode }) {
  const [entitlement, setEntitlement] = useState<UserEntitlement>(DEFAULT_ENTITLEMENT);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : DEFAULT_ENTITLEMENT))
      .then((data: UserEntitlement) => {
        if (!cancelled && data && typeof data.authenticated === 'boolean') {
          setEntitlement(data);
        }
      })
      .catch(() => {
        // Keep anonymous entitlement on network error
      });

    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const saved = localStorage.getItem(STORAGE_WATCHLIST);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setWatchlist(parsed);
        }
      } catch {
        // Ignore storage errors
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = async () => {
    await fetch('/api/auth/signout', { method: 'POST' });
    setEntitlement(DEFAULT_ENTITLEMENT);
  };

  const persist = (next: WatchlistEntry[]) => {
    try {
      localStorage.setItem(STORAGE_WATCHLIST, JSON.stringify(next));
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
              alertOnThesisBroken: true,
              notes: '',
            },
            ...prev,
          ];
      persist(next);
      return next;
    });
  };

  const importTickers = (tickers: string[]): number => {
    const clean = Array.from(
      new Set(
        tickers
          .map((t) => t.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, ''))
          .filter((t) => t.length >= 1 && t.length <= 8)
      )
    );
    let added = 0;
    setWatchlist((prev) => {
      const existing = new Set(prev.map((w) => w.ticker.toUpperCase()));
      const additions: WatchlistEntry[] = [];
      for (const sym of clean) {
        if (!existing.has(sym)) {
          added += 1;
          additions.push({
            ticker: sym,
            addedAt: new Date().toISOString(),
            alertOnThesisBroken: true,
            notes: 'Imported via Portfolio Radar',
          });
        }
      }
      const next = [...additions, ...prev];
      persist(next);
      return next;
    });
    return added;
  };

  const updateWatchlistNote = (ticker: string, notes: string) => {
    const sym = ticker.toUpperCase();
    setWatchlist((prev) => {
      const next = prev.map((item) =>
        item.ticker.toUpperCase() === sym ? { ...item, notes } : item
      );
      persist(next);
      return next;
    });
  };

  return (
    <ProContext.Provider
      value={{
        entitlement,
        isPro: entitlement.isPro,
        authenticated: entitlement.authenticated,
        signOut,
        watchlist,
        isWatched,
        toggleWatchlist,
        importTickers,
        updateWatchlistNote,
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
