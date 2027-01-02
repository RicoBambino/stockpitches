import fs from 'node:fs';
import path from 'node:path';
import { buildPreview, previewEvent, type Preview } from '@/engine/before-results';
import { readDividend } from '@/engine/dividend';
import { isFinancialCompany } from '@/engine/plausibility';
import { announcedOn, reportsSince } from '@/engine/results-report';
import { slugOf } from '@/engine/blank-company';
import { FILING_DAYS, type EnrichedStore } from '@/engine/enrich';
import { buildDividendEvents, buildFilingEvents, buildInsiderEvents, buildOwnerEvents, buildRiskEvents, type FeedEvent } from '@/engine/events';
import { dropRepeats, isForeign, noticeGap, type FilingNote, type NoticeGap } from '@/engine/filing-notes';
import { getDeeper } from '@/lib/deeper';
import type { FinancialHistory } from '@/engine/financial-history';
import { toIssuer, type ListedRow } from '@/engine/listed';
import { secWaitMs, tidyName } from '@/engine/sec-universe';
import { widerCompany, type Wider, type WiderRecord } from '@/engine/wider';
import type { AlertStore } from '@/lib/inbox';
import type { CoverageCard, Portfolio } from '@/lib/portfolio';
import { readListed } from '@/lib/read-listed';
import { getEvents, getLiveStore, STORE_PATH, toCard } from '@/lib/repository';
import type { Company } from '@/lib/types';

/**
 * Stocks that nobody we follow has pitched. The largest are read ahead of time by the engine and any
 * other US-listed company is read from the SEC the moment someone asks for it.
 */
export interface OutsideStock {
  company: Company;
  history: FinancialHistory | null;
  notes: FilingNote[];
  /** What we could not look at, so the page never says "no warnings" about it. */
  gap: NoticeGap;
  /** What to know before the next report, once that is near. */
  preview: Preview | null;
  /** Reports to the SEC under the rules for foreign companies. */
  foreign: boolean;
  events: FeedEvent[];
  readAt: string;
}

const DATA = path.dirname(STORE_PATH);

function readData<T>(name: string, otherwise: T): T {
  const file = path.join(DATA, name);
  if (!fs.existsSync(/* turbopackIgnore: true */ file)) return otherwise;
  return JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ file, 'utf-8')) as T;
}

let wider: Wider | null = null;
const getWider = () => (wider ??= readData<Wider>('wider.json', {}));

let listed: Map<string, ListedRow> | null = null;
export const getListed = () => (listed ??= new Map(readData<ListedRow[]>('listed.json', []).map(([ticker, name, cik]) => [ticker, [ticker, tidyName(name), cik]])));

const built = new WeakMap<WiderRecord, OutsideStock>();

function toStock(record: WiderRecord): OutsideStock {
  const known = built.get(record);
  if (known) return known;
  const company = widerCompany(record);
  const history = record.reported?.history ?? null;
  const notes = dropRepeats(record.notes.notes);
  const since = new Date(Date.parse(record.readAt) - FILING_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { owners, risks } = getDeeper();
  const today = getLiveStore().lastUpdatedAt.slice(0, 10);
  const entries = reportsSince(history, since, isFinancialCompany(company)).map((report) => ({ report, announced: announcedOn(report, notes), reaction: null }));
  const preview = buildPreview({ company, entries, claims: [], calls: [], notes, dividend: readDividend(company, history), today });
  const stock: OutsideStock = {
    company,
    history,
    notes,
    gap: noticeGap(record.notes),
    preview,
    foreign: isForeign(company.reports?.[0]?.form ?? record.reported?.filings.reports[0]?.form),
    events: [
      ...buildFilingEvents(company, history, notes, since),
      ...buildDividendEvents(company, history, since),
      ...buildOwnerEvents(company, owners[company.ticker], since),
      ...buildRiskEvents(company, risks[company.ticker], since),
      ...buildInsiderEvents(company).filter((e) => e.date >= since),
      ...previewEvent(company, preview, today),
    ],
    readAt: record.readAt,
  };
  built.set(record, stock);
  return stock;
}

/** "brk-b", "BRK.B" and "BRK-B" are all the same share. */
const normal = (ticker: string) => ticker.trim().toUpperCase().replace(/[./]/g, '-');

const isCovered = (ticker: string) => getLiveStore().companies.some((c) => c.ticker === ticker || c.ticker.replace('.', '-') === normal(ticker));

/** Without waiting: only what the engine has read ahead of time. */
export function getOutside(ticker: string): OutsideStock | null {
  const key = normal(ticker);
  const record = isCovered(key) ? null : getWider()[key];
  return record ? toStock(record) : null;
}

/** Every company the engine reads ahead of time besides the pitched ones. */
export const getWiderRecords = (): WiderRecord[] => Object.values(getWider()).filter((r) => !isCovered(r.ticker));

/** Whether `/stocks/` has a page for it. */
export const hasPage = (ticker: string) => isCovered(ticker) || getListed().has(normal(ticker));

export const nameOfListed = (ticker: string): string | null => getListed().get(normal(ticker))?.[1] ?? null;

/** The name and address of any listed stock, pitched or not. */
export function pageOf(ticker: string): { name: string; slug: string } | null {
  const own = getLiveStore().companies.find((c) => c.ticker === ticker);
  if (own) return { name: own.name, slug: own.slug };
  const name = nameOfListed(ticker);
  return name ? { name, slug: slugOf(normal(ticker)) } : null;
}

/** With this much already in line, one more company would only make everyone wait. */
const LINE_IS_LONG_MS = 6_000;

/** Reads the filings now when they were not read ahead of time. Null for anything not on a US exchange. */
export async function openOutside(ticker: string): Promise<OutsideStock | null> {
  const ready = getOutside(ticker);
  if (ready) return ready;
  const row = isCovered(ticker) ? null : getListed().get(normal(ticker));
  if (!row) return null;
  const record = await readListed(toIssuer(row));
  return record && toStock(record);
}

/** The SEC sets the pace, so a few at a time finish sooner than many side by side. */
const READ_AT_ONCE = 3;
const PATIENCE_MS = 9_000;

/** Whatever could be read in time. The rest, and any the SEC did not answer for, stays in `waiting`. */
export async function openMany(tickers: string[]): Promise<{ stocks: Map<string, OutsideStock>; waiting: string[] }> {
  const stocks = new Map<string, OutsideStock>();
  const slow: string[] = [];
  for (const ticker of new Set(tickers)) {
    if (isCovered(ticker)) continue;
    const ready = getOutside(ticker);
    if (ready) stocks.set(ticker, ready);
    else if (getListed().has(normal(ticker))) slow.push(ticker);
  }
  const waiting = new Set(slow);
  // Not everything may fit in the time. Another order each time means nothing is always the one left out.
  slow.sort(() => Math.random() - 0.5);
  if (slow.length) {
    const until = Date.now() + PATIENCE_MS;
    const reading = Array.from({ length: READ_AT_ONCE }, async () => {
      for (let next = slow.shift(); next && Date.now() < until; next = slow.shift()) {
        // Whoever asks for hundreds of companies at once must not hold up the rest, nor annoy the SEC.
        if (secWaitMs() > LINE_IS_LONG_MS) return;
        const stock = await openOutside(next).catch(() => null);
        if (!stock) continue;
        stocks.set(next, stock);
        waiting.delete(next);
      }
    });
    await Promise.race([Promise.all(reading), new Promise((r) => setTimeout(r, PATIENCE_MS))]);
  }
  return { stocks, waiting: [...waiting] };
}

/** `ticker` is what the reader typed, so "BRK.B" on their list finds its card. */
export const outsideCard = (stock: OutsideStock, ticker = stock.company.ticker): CoverageCard => ({
  ...toCard(stock.company, getLiveStore().lastUpdatedAt, stock.history),
  ticker,
  outside: true,
});

export interface ReaderStore {
  store: AlertStore & Pick<EnrichedStore, 'dailyPrices' | 'lastUpdatedAt'>;
  events: FeedEvent[];
}

const watched = (p: Portfolio) => [...p.positions, ...p.theses, ...p.notes].map((x) => x.ticker);

/** The site's data with the reader's own uncovered stocks added, so alerts treat them like any other. */
export async function storeFor(portfolio: Portfolio, onlyReady = false): Promise<ReaderStore> {
  const store = getLiveStore();
  const events = getEvents();
  const tickers = [...new Set(watched(portfolio))];
  const stocks = onlyReady
    ? new Map(tickers.flatMap((t) => { const s = getOutside(t); return s ? [[t, s] as const] : []; }))
    : (await openMany(tickers)).stocks;
  if (!stocks.size) return { store, events };
  const own = [...stocks];
  return {
    store: { ...store, companies: [...store.companies, ...own.map(([ticker, s]) => ({ ...s.company, ticker }))] },
    events: [...events, ...own.flatMap(([ticker, s]) => s.events.map((e) => ({ ...e, ticker })))].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/** Listed companies whose ticker or name starts with the words, largest first. */
export function searchListed(query: string, limit = 6): { ticker: string; name: string }[] {
  const q = query.trim().replace(/^\$/, '').toLowerCase();
  if (q.length < 1) return [];
  const rows = [...getListed().values()].filter(([t]) => !isCovered(t));
  const code = normal(q);
  const exact = rows.filter(([t]) => t === code);
  const starts = q.length > 1 ? rows.filter(([t, name]) => t !== code && name.toLowerCase().startsWith(q)) : [];
  const words = q.length > 2 ? rows.filter(([t, name]) => t !== code && !name.toLowerCase().startsWith(q) && name.toLowerCase().includes(` ${q}`)) : [];
  // Some companies list several classes of the same share.
  const seen = new Set<number>();
  return [...exact, ...starts, ...words].filter(([, , cik]) => !seen.has(cik) && seen.add(cik)).slice(0, limit).map(([ticker, name]) => ({ ticker, name }));
}
