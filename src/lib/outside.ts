import fs from 'node:fs';
import path from 'node:path';
import { FILING_DAYS, type EnrichedStore } from '@/engine/enrich';
import { buildFilingEvents, buildInsiderEvents, type FeedEvent } from '@/engine/events';
import { dropRepeats, type FilingNote } from '@/engine/filing-notes';
import type { FinancialHistory } from '@/engine/financial-history';
import { toIssuer, type ListedRow } from '@/engine/listed';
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
export const getListed = () => (listed ??= new Map(readData<ListedRow[]>('listed.json', []).map((r) => [r[0], r])));

const built = new WeakMap<WiderRecord, OutsideStock>();

function toStock(record: WiderRecord): OutsideStock {
  const known = built.get(record);
  if (known) return known;
  const company = widerCompany(record);
  const history = record.reported?.history ?? null;
  const notes = dropRepeats(record.notes.notes);
  const since = new Date(Date.parse(record.readAt) - FILING_DAYS * 86_400_000).toISOString().slice(0, 10);
  const stock = { company, history, notes, events: [...buildFilingEvents(company, history, notes, since), ...buildInsiderEvents(company).filter((e) => e.date >= since)], readAt: record.readAt };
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

export const nameOfListed = (ticker: string): string | null => getListed().get(normal(ticker))?.[1] ?? null;

/** Reads the filings now when they were not read ahead of time. Null for anything not on a US exchange. */
export async function openOutside(ticker: string): Promise<OutsideStock | null> {
  const ready = getOutside(ticker);
  if (ready) return ready;
  const row = isCovered(ticker) ? null : getListed().get(normal(ticker));
  if (!row) return null;
  const record = await readListed(toIssuer(row));
  return record && toStock(record);
}

/** The most companies to read while somebody waits, and how long that may take. */
const MAX_READ_NOW = 8;
const PATIENCE_MS = 9_000;

/** Whatever could be read in time. The rest is asked for again on the next visit. */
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
  if (slow.length) {
    const reading = slow.slice(0, MAX_READ_NOW).map(async (ticker) => {
      const stock = await openOutside(ticker).catch(() => null);
      if (stock) stocks.set(ticker, stock);
      waiting.delete(ticker);
    });
    await Promise.race([Promise.all(reading), new Promise((r) => setTimeout(r, PATIENCE_MS))]);
  }
  return { stocks, waiting: [...waiting] };
}

/** `ticker` is what the reader typed, so "BRK.B" on their list finds its card. */
export const outsideCard = (stock: OutsideStock, ticker = stock.company.ticker): CoverageCard => ({
  ...toCard(stock.company, getLiveStore().lastUpdatedAt),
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
