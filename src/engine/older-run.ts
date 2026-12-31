import fs from 'node:fs';
import path from 'node:path';
import { measureCall, MIN_SESSIONS_TO_SCORE } from '@/engine/calls';
import type { ListedRow } from '@/engine/listed';
import { getActiveMarketProvider } from '@/engine/market-provider';
import { firstPosts, olderId, type OlderCall, type OlderPost } from '@/engine/older';
import { getLiveStore, STORE_PATH } from '@/lib/repository';
import { getOlder, OLDER_PATH, readOlderPosts } from '@/lib/older';
import type { DailyBar } from '@/lib/types';

/**
 * Prices the posts from before our feeds began, against the same index and by the same rules as every other
 * call. Only the results are kept: the site needs no price history for them.
 */
const AT_ONCE = 6;
/** The list of companies is ordered by size. About this many are above $5 billion, where we compare with the S&P 500. */
const LARGE = 2200;

async function main() {
  const store = getLiveStore();
  const listed = JSON.parse(fs.readFileSync(path.join(path.dirname(STORE_PATH), 'listed.json'), 'utf-8')) as ListedRow[];
  const rank = new Map(listed.map((r, i) => [r[0], i]));
  const known = new Map(store.companies.map((c) => [c.ticker, c]));
  const before = new Map(getOlder().map((o) => [o.id, o]));

  // Posts we already show, but whose first day lies before our own prices begin, belong here as well.
  const pricesBegin = store.dailyPrices.SPY?.[0]?.date ?? '';
  const early: OlderPost[] = store.calls
    .filter((c) => c.status === 'entry_unverified' && c.publishedAt.slice(0, 10) < pricesBegin)
    .map((c) => ({
      author: c.authorSlug,
      ticker: c.ticker,
      side: c.direction,
      at: c.publishedAt,
      title: c.headline,
      url: c.sourceUrl,
      paid: c.isPaywalledSource,
    }));
  const posts = firstPosts([...readOlderPosts(), ...early]);
  const market = getActiveMarketProvider();
  const from = new Date(Date.parse(posts[0].at) - 10 * 86_400_000).toISOString().slice(0, 10);
  const bars: Record<string, DailyBar[]> = {};
  // A ticker no longer on the list may by now belong to someone else, so it is not looked up at all.
  const queue = ['SPY', 'IWM', ...new Set(posts.map((p) => p.ticker).filter((t) => rank.has(t)))];
  const failed: string[] = [];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length) {
        const ticker = queue.shift()!;
        bars[ticker] = await market.fetchDailyHistory(ticker, from);
        if (!bars[ticker].length) bars[ticker] = await market.fetchDailyHistory(ticker, from);
        if (!bars[ticker].length) failed.push(ticker);
      }
    })
  );
  if (!bars.SPY?.length || !bars.IWM?.length) throw new Error('No prices for the index, so nothing was changed');

  const older: OlderCall[] = posts.map((p) => {
    const benchmark = known.get(p.ticker)?.benchmarkTicker ?? ((rank.get(p.ticker) ?? Infinity) < LARGE ? 'SPY' : 'IWM');
    const perf = measureCall(p.at, p.side, bars[p.ticker] ?? [], bars[benchmark] ?? bars.SPY);
    const id = olderId(p);
    const result =
      perf && perf.sessionsOpen >= MIN_SESSIONS_TO_SCORE
        ? {
            entryDate: perf.entryDate,
            lastDate: perf.lastDate,
            sessions: perf.sessionsOpen,
            returnPct: perf.returnPct,
            benchmarkPct: perf.benchmarkPct,
            alphaPct: perf.alphaPct,
            benchmark,
            horizons: perf.horizons,
          }
        : null;
    const name = known.get(p.ticker)?.name ?? listed[rank.get(p.ticker) ?? -1]?.[1] ?? p.ticker;
    // A day without an answer keeps the last result, and so does a company that has left the market: a buyout
    // or a bankruptcy belongs in the record. The date on the result shows where it ends.
    return { id, ...p, name: rank.has(p.ticker) ? name : (before.get(id)?.name ?? name), result: result ?? before.get(id)?.result ?? null };
  });
  older.sort((a, b) => a.author.localeCompare(b.author) || b.at.localeCompare(a.at));
  fs.writeFileSync(`${OLDER_PATH}.tmp`, `[\n${older.map((o) => JSON.stringify(o)).join(',\n')}\n]\n`);
  fs.renameSync(`${OLDER_PATH}.tmp`, OLDER_PATH);
  const scored = older.filter((o) => o.result);
  console.log(`Priced ${scored.length} of ${older.length} older calls by ${new Set(older.map((o) => o.author)).size} authors.`);
  if (failed.length) console.log(`No prices for ${failed.join(', ')}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
