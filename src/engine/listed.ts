import { secFetch, tidyName, toTitleCaseCompany, type SecIssuer } from '@/engine/sec-universe';

const EXCHANGES = new Set(['NYSE', 'Nasdaq', 'CBOE', 'TXSE']);
/** Warrants, units, rights and preferred shares: "ABC-WT", "ABC-UN", "ABC-PA". */
const NOT_COMMON = /-(?:W[ST]?|WT[A-Z]?|UN?|RI?|RT|P[A-Z]?)$/;

/** Ticker, name and CIK of everything on a US exchange, largest first. */
export type ListedRow = [ticker: string, name: string, cik: number];

/** The list is ordered by size. About this many are above $5 billion, where we compare with the S&P 500. */
export const LARGE_COMPANIES = 2200;

export async function fetchListed(): Promise<ListedRow[]> {
  const res = await secFetch('https://www.sec.gov/files/company_tickers_exchange.json');
  if (!res.ok) throw new Error(`EDGAR answered ${res.status} for the list of tickers`);
  const { data } = (await res.json()) as { data: [number, string, string, string | null][] };
  return data
    .filter(([, , ticker, exchange]) => exchange && EXCHANGES.has(exchange) && !NOT_COMMON.test(ticker))
    .map(([cik, name, ticker]) => [ticker, tidyName(toTitleCaseCompany(name)), cik]);
}

export const toIssuer = ([ticker, name, cik]: ListedRow): SecIssuer => ({ ticker, name, cik: String(cik).padStart(10, '0') });
