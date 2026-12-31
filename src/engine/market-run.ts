import fs from 'node:fs';
import path from 'node:path';
import type { ListedRow } from '@/engine/listed';
import { readBuys, readIndex, tickersByCik, type IndexRow, type MarketScan } from '@/engine/market-scan';
import { secFetch } from '@/engine/sec-universe';
import { STORE_PATH } from '@/lib/repository';

/**
 * Reads the SEC's lists of filings, newest day first, for insider purchases at any listed company. A
 * normal run only has the last day to read. The first ones work their way back.
 */
const dir = path.dirname(STORE_PATH);
const FILE = path.join(dir, 'insider-buys.json');
const DAYS_KEPT = 65;
/** Smaller purchases are often a few shares for form's sake. */
const MIN_USD = 5_000;
const AT_ONCE = 8;
const MINUTES = Number(process.env.MARKET_MINUTES ?? 12);

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const quarterOf = (d: string) => Math.ceil(Number(d.slice(5, 7)) / 3);

const save = (scan: MarketScan) => {
  const buys = [...scan.buys].sort((a, b) => b.filed.localeCompare(a.filed) || a.id.localeCompare(b.id));
  const body = `{"days":${JSON.stringify([...scan.days].sort().reverse())},\n"buys":[\n${buys.map((b) => JSON.stringify(b)).join(',\n')}\n]}\n`;
  fs.writeFileSync(`${FILE}.tmp`, body);
  fs.renameSync(`${FILE}.tmp`, FILE);
};

/** Null when the SEC did not answer. A weekend or a holiday has no list, which is an answer. */
async function listOf(date: string): Promise<IndexRow[] | null> {
  const url = `https://www.sec.gov/Archives/edgar/daily-index/${date.slice(0, 4)}/QTR${quarterOf(date)}/form.${date.replace(/-/g, '')}.idx`;
  const res = await secFetch(url).catch(() => null);
  if (!res) return null;
  if (res.status === 403 || res.status === 404) return [];
  return res.ok ? readIndex(await res.text(), new Set(['4'])) : null;
}

async function main() {
  const stopAt = Date.now() + MINUTES * 60_000;
  const listed = JSON.parse(fs.readFileSync(path.join(dir, 'listed.json'), 'utf-8')) as ListedRow[];
  const tickers = tickersByCik(listed);
  const known: MarketScan = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf-8')) : { days: [], buys: [] };
  const oldest = day(DAYS_KEPT);
  const scan: MarketScan = { days: known.days.filter((d) => d >= oldest), buys: known.buys.filter((b) => b.filed >= oldest) };
  const ids = new Set(scan.buys.map((b) => b.id));

  for (let ago = 1; ago <= DAYS_KEPT && Date.now() < stopAt; ago += 1) {
    const date = day(ago);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (scan.days.includes(date) || weekday === 0 || weekday === 6) continue;
    const rows = await listOf(date);
    // The list of a day can come out late, so a missing recent one is asked for again.
    if (!rows || (!rows.length && ago <= 3)) continue;
    // A filing is listed once for the company and once for each person. The company's line is the one we can match.
    const queue = [...new Map(rows.filter((r) => tickers.has(r.cik)).map((r) => [r.path.split('/').pop()!, r])).values()];
    const total = queue.length;
    const missed: IndexRow[] = [];
    let found = 0;
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (queue.length) {
          const row = queue.shift()!;
          const res = await secFetch(`https://www.sec.gov/Archives/${row.path}`).catch(() => null);
          if (!res?.ok) {
            missed.push(row);
            continue;
          }
          for (const buy of readBuys(await res.text().catch(() => ''), row, tickers)) {
            if (buy.usd < MIN_USD || ids.has(buy.id)) continue;
            ids.add(buy.id);
            scan.buys.push(buy);
            found += 1;
          }
        }
      })
    );
    // With more than a few missing the day stays open, and the next run reads it again.
    if (missed.length <= total * 0.02) scan.days.push(date);
    save(scan);
    console.log(`${date}: ${total} filings, ${found} purchases${missed.length ? `, ${missed.length} not answered` : ''}`);
  }
  save(scan);
  console.log(`${scan.buys.length} purchases on file, ${scan.days.length} days read.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
