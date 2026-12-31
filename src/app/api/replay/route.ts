import { getServerEntitlement } from '@/lib/auth';
import { nameOfListed, storeFor } from '@/lib/outside';
import { portfolioOf } from '@/lib/portfolio';
import { buildReplay, type Replay } from '@/lib/replay';
import { getDailyBars } from '@/lib/repository';
import { freeCutoff, visibleEvents } from '@/lib/signals';
import { fail, json, unexpected } from '../respond';

const MAX_STOCKS = 40;

export interface ReplayAnswer extends Replay {
  /** Newer alerts that the free plan shows later. */
  hidden: number;
  stocks: { ticker: string; name: string; slug: string; priced: boolean }[];
  /** Neither pitched nor listed in the US, or the SEC was too slow. */
  missing: string[];
  /** Listed, but the SEC did not answer in time. Worth asking again. */
  unread: string[];
  asOf: string;
}

/** What the past year would have looked like for these stocks. Nothing is stored. */
export async function GET(req: Request) {
  const tickers = [
    ...new Set(
      (new URL(req.url).searchParams.get('stocks') ?? '')
        .toUpperCase()
        .split(',')
        .filter((t) => /^[A-Z0-9.-]{1,10}$/.test(t))
    ),
  ];
  if (!tickers.length) return fail(400, 'Name at least one stock.');
  if (tickers.length > MAX_STOCKS) return fail(400, `Up to ${MAX_STOCKS} stocks at a time.`);
  try {
    const [{ isPro }, { store, events }] = await Promise.all([getServerEntitlement(), storeFor(portfolioOf(tickers))]);
    const companies = new Map(store.companies.map((c) => [c.ticker, c]));
    const prices = Object.fromEntries([...tickers, 'SPY'].map((t) => [t, getDailyBars(t)]));
    const visible = visibleEvents(events, isPro, freeCutoff(store.lastUpdatedAt));
    const all = buildReplay(tickers, events, store, prices, store.lastUpdatedAt);
    const replay = isPro ? all : buildReplay(tickers, visible, store, prices, store.lastUpdatedAt);
    return json({
      ...replay,
      hidden: all.items.length - replay.items.length,
      stocks: tickers.flatMap((ticker) => {
        const c = companies.get(ticker);
        return c ? [{ ticker, name: c.name, slug: c.slug, priced: prices[ticker].length > 0 }] : [];
      }),
      missing: tickers.filter((t) => !companies.has(t) && !nameOfListed(t)),
      unread: tickers.filter((t) => !companies.has(t) && nameOfListed(t)),
      asOf: store.lastUpdatedAt,
    } satisfies ReplayAnswer);
  } catch (err) {
    return unexpected('replay', err);
  }
}
