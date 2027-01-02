import { titled, type InsiderBuy } from '@/engine/market-scan';

/**
 * Several people who run the same company buying its stock in the same weeks. One purchase can have many
 * reasons. Three people spending their own money at the same time have fewer.
 */
interface Together {
  /** Largest purchase first. */
  people: { who: string; role: string; usd: number; on: string; addedPct: number | null; url: string }[];
  usd: number;
  from: string;
  to: string;
}

export interface InsiderGroup extends Together {
  /** The stock and the day the third person's filing came out, which is when anyone could have known. */
  id: string;
  ticker: string;
  known: string;
  /** The group as it stood on the first day it was large enough to tell readers about. Later purchases are not in it. */
  alert: (Together & { known: string }) | null;
}

export const GROUP_PEOPLE = 3;
export const GROUP_DAYS = 30;

const DAY_MS = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/** Everybody paying one price on one day is an offering or a company program, not a decision each made alone. */
function isArranged(buys: InsiderBuy[]): boolean {
  return new Set(buys.map((b) => `${b.on} ${(b.usd / b.shares).toFixed(2)}`)).size === 1;
}

function together(buys: InsiderBuy[]): Together {
  const people = new Map<string, Together['people'][number]>();
  for (const b of buys) {
    const same = people.get(b.who);
    if (!same) people.set(b.who, { who: b.who, role: roleWords(b.role), usd: b.usd, on: b.on, addedPct: b.addedPct, url: b.url });
    else people.set(b.who, { ...same, usd: same.usd + b.usd, on: b.on > same.on ? b.on : same.on, url: b.url });
  }
  const days = buys.map((b) => b.on).sort();
  return {
    people: [...people.values()].sort((a, b) => b.usd - a.usd),
    usd: buys.reduce((s, b) => s + b.usd, 0),
    from: days[0],
    to: days[days.length - 1],
  };
}

/** A purchase reported long after the fact says little about now. */
const isTimely = (b: InsiderBuy) => b.filed <= addDays(b.on, GROUP_DAYS);

function groupOf(ticker: string, buys: InsiderBuy[], alertUsd: number): InsiderGroup[] {
  const own = buys.filter((b) => b.inside && !b.planned && isTimely(b)).sort((a, b) => a.filed.localeCompare(b.filed) || a.id.localeCompare(b.id));
  const groups: InsiderGroup[] = [];
  for (const [i, last] of own.entries()) {
    // The rest of a group belongs to it, and does not start another one.
    if (groups.length && last.filed <= addDays(groups[groups.length - 1].known, GROUP_DAYS)) continue;
    const before = own.slice(0, i + 1).filter((b) => b.on >= addDays(last.on, -GROUP_DAYS));
    if (new Set(before.map((b) => b.who)).size < GROUP_PEOPLE || isArranged(before)) continue;
    const start = before.reduce((d, b) => (b.on < d ? b.on : d), last.on);
    const all = own.filter((b) => b.on >= start && b.filed <= addDays(last.filed, GROUP_DAYS));
    const until = (day: string) => together(all.filter((b) => b.filed <= day));
    const day = [...new Set(all.map((b) => b.filed))].find((d) => d >= last.filed && until(d).usd >= alertUsd);
    groups.push({ id: `market:${ticker}:${last.filed}`, ticker, known: last.filed, ...together(all), alert: day ? { known: day, ...until(day) } : null });
  }
  return groups;
}

/** The few US shares that cost more than this. */
const DEAR_PRICE = 2500;
const DEAR_STOCKS = new Set(['AZO', 'BH-A', 'BKNG', 'BRK-A', 'MKL', 'NVR', 'SEB', 'WTM']);
/** Nobody running a company has bought this much of it in one go. */
const MOST_USD = 2e9;

/** Some filers type the total, or another currency, where the price of one share belongs, or a day that has not come yet. Those purchases are left out. */
export function believable(buys: InsiderBuy[]): InsiderBuy[] {
  const lowest = new Map<string, number>();
  for (const b of buys) lowest.set(b.ticker, Math.min(lowest.get(b.ticker) ?? Infinity, b.usd / b.shares));
  return buys.filter((b) => {
    const price = b.usd / b.shares;
    return b.on <= b.filed && b.usd < MOST_USD && price < lowest.get(b.ticker)! * 100 && (price < DEAR_PRICE || DEAR_STOCKS.has(b.ticker));
  });
}

/** "PRESIDENT AND CEO" as "President and CEO". */
export const roleWords = (role: string): string =>
  role.length > 4 && role === role.toUpperCase()
    ? titled(role)
        .replace(/\b(?:Ceo|Cfo|Coo|Cto|Cio|Cao|Cmo|Evp|Svp|Vp)\b/g, (w) => w.toUpperCase())
        .replace(/ (And|Of|The|For) /g, (w) => w.toLowerCase())
    : role;

/** Newest first. `alertUsd` is what a group has to add up to before readers hear about it. */
export function insiderGroups(buys: InsiderBuy[], alertUsd: number): InsiderGroup[] {
  const byTicker = new Map<string, InsiderBuy[]>();
  for (const b of buys) byTicker.set(b.ticker, [...(byTicker.get(b.ticker) ?? []), b]);
  return [...byTicker].flatMap(([ticker, list]) => groupOf(ticker, list, alertUsd)).sort((a, b) => b.known.localeCompare(a.known) || b.usd - a.usd);
}

const TOP = /\b(?:chief executive|ceo|chief financial|cfo|president|chair(?:man|woman|person)?)\b/i;

/** The largest purchases by the people at the very top, one line a person. */
export function largestPurchases(buys: InsiderBuy[], limit: number): InsiderBuy[] {
  const lines = new Map<string, InsiderBuy>();
  for (const b of buys) {
    if (!b.inside || b.planned || !isTimely(b) || !TOP.test(b.role) || /\bvice president\b/i.test(b.role)) continue;
    const key = `${b.ticker} ${b.who}`;
    const same = lines.get(key);
    lines.set(key, same ? { ...(b.on > same.on ? b : same), usd: same.usd + b.usd, shares: same.shares + b.shares } : b);
  }
  return [...lines.values()]
    .sort((a, b) => b.usd - a.usd)
    .slice(0, limit)
    .map((b) => ({ ...b, role: roleWords(b.role) }));
}
