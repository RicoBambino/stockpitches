import { AMBIGUOUS_TICKER_STOPWORDS } from '@/engine/ticker-resolver';

export interface SecIssuer {
  ticker: string;
  name: string;
  cik: string; // 10-digit zero-padded CIK
}

const SEC_USER_AGENT =
  process.env.SEC_USER_AGENT || 'StockPitches.com Research Engine (research@stockpitches.com)';
/** EDGAR's fair access policy allows at most 10 requests a second. Two jobs side by side have to share that. */
const SEC_MIN_GAP_MS = Math.max(130, Number(process.env.SEC_GAP_MS) || 0);
let nextSecSlot = 0;

/** How long a new request would wait for its turn. */
export const secWaitMs = () => Math.max(0, nextSecSlot - Date.now());

/** Every EDGAR request goes through here, so that parallel workers share one rate limit. */
export async function secFetch(url: string): Promise<Response> {
  const now = Date.now();
  const slot = Math.max(now, nextSecSlot);
  nextSecSlot = slot + SEC_MIN_GAP_MS;
  if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
  return fetch(url, {
    headers: { 'User-Agent': SEC_USER_AGENT },
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });
}

/**
 * Extra non-ticker uppercase abbreviations that appear constantly in equity write-ups.
 */
const FINANCE_ABBREV_BLOCKLIST = new Set([
  ...AMBIGUOUS_TICKER_STOPWORDS,
  'CEO', 'CFO', 'COO', 'CTO', 'CIO', 'IPO', 'ETF', 'ETFS', 'SEC', 'FED', 'GDP', 'CPI',
  'EPS', 'FCF', 'NAV', 'ROE', 'ROA', 'ROI', 'ROIC', 'EBITDA', 'EV', 'PE', 'PB', 'PS',
  'YOY', 'QOQ', 'TTM', 'LTM', 'NTM', 'YTD', 'CAGR', 'IRR', 'NPV', 'DCF', 'WACC', 'ARR',
  'MRR', 'NRR', 'GMV', 'AUM', 'BDC', 'REIT', 'MLP', 'SPAC', 'MNA', 'MA', 'USA', 'USD',
  'CAD', 'EUR', 'GBP', 'JPY', 'CNY', 'HKD', 'NYSE', 'TSX', 'TSXV', 'OTC', 'ADR', 'SOTP',
  'AI', 'LLM', 'SAAS', 'API', 'B2B', 'B2C', 'Q1', 'Q2', 'Q3', 'Q4', 'FY', 'H1', 'H2',
  'TOP', 'BEST', 'FREE', 'PAID', 'BUY', 'SELL', 'HOLD', 'LONG', 'SHORT', 'DEEP', 'DIVE',
  'IDEA', 'IDEAS', 'NOTE', 'POST', 'WEEK', 'YEAR', 'DATA', 'FUND', 'CASH', 'DEBT', 'CORE',
  'HIGH', 'LOW', 'REAL', 'PURE', 'TRUE', 'FULL', 'NEXT', 'FAST', 'LIVE', 'OPEN', 'PLUS',
  'PRO', 'MAX', 'BIG', 'NEW', 'OLD', 'ALL', 'ANY', 'THE', 'AND', 'FOR', 'NOT', 'BUT', 'ARE',
  'WHY', 'HOW', 'WHO', 'WHAT', 'WHEN', 'WITH', 'FROM', 'INTO', 'OVER', 'THIS', 'THAT',
  'WILL', 'HAVE', 'BEEN', 'MORE', 'LESS', 'MOST', 'SOME', 'MANY', 'MUCH', 'JUST', 'ONLY',
  'VERY', 'GOOD', 'BACK', 'DOWN', 'HERE', 'EVEN', 'STILL', 'LOOK', 'MAKE', 'TAKE', 'GIVE',
  'TIME', 'PART', 'CASE', 'PLAN', 'RISK', 'RATE', 'GROW', 'PLAY', 'STEP', 'VIEW', 'READ',
  'LIST', 'LINK', 'PAGE', 'BLOG', 'NEWS', 'TECH', 'BANK', 'GOLD', 'OIL', 'GAS', 'LIFE',
  'HOME', 'WORK', 'TEAM', 'GAME', 'LOVE', 'CARE', 'HELP', 'MIND', 'SELF', 'ZERO', 'FIVE',
  'FOUR', 'NINE', 'TEN', 'SIX', 'TWO', 'ONE', 'III', 'LLC', 'INC', 'LTD', 'PLC', 'CORP',
  'PDF', 'RSS', 'FAQ', 'ESG', 'FDA', 'FTC', 'DOJ', 'IRS', 'GAAP', 'XBRL', 'VIC', 'YAVP',
  'YAVB', 'VDL', 'CSV', 'TSOH', 'MBI', 'SP500', 'SPY', 'IWM', 'QQQ', 'DIA', 'VTI', 'EWC',
]);

let cachedUniverse: Map<string, SecIssuer> | null = null;

/**
 * Fetches official public-domain SEC EDGAR `company_tickers.json` (~10,000 US public issuers)
 * at $0 cost so our harvester can resolve ANY US ticker + official CIK automatically.
 */
export async function loadSecTickerUniverse(): Promise<Map<string, SecIssuer>> {
  if (cachedUniverse) return cachedUniverse;
  const map = new Map<string, SecIssuer>();
  try {
    const res = await secFetch('https://www.sec.gov/files/company_tickers.json');
    if (!res.ok) return map;
    const raw = (await res.json()) as Record<
      string,
      { cik_str: number | string; ticker: string; title: string }
    >;
    for (const entry of Object.values(raw)) {
      const ticker = String(entry.ticker || '').toUpperCase().trim();
      if (!ticker || ticker.length > 6 || !/^[A-Z0-9.-]+$/.test(ticker)) continue;
      // Prefer primary common share (shortest / non-warrant / first occurrence)
      if (map.has(ticker)) continue;
      map.set(ticker, {
        ticker,
        name: toTitleCaseCompany(String(entry.title || ticker)),
        cik: String(entry.cik_str).padStart(10, '0'),
      });
    }
    cachedUniverse = map;
  } catch {
    // Graceful fallback if offline
  }
  return map;
}

/** EDGAR marks where a company is registered, "Duke Energy Corp /DE/", and shouts one word of some names. */
export const tidyName = (name: string): string =>
  name
    .replace(/\s*\/(?:[a-z]{2,4}\/?)?$/i, '')
    .replace(/\b(CORP|INC|LTD|CO)\b/g, (w) => (name === name.toUpperCase() ? w : w.charAt(0) + w.slice(1).toLowerCase()));

export function toTitleCaseCompany(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned !== cleaned.toUpperCase()) return cleaned;
  const keepUpper = new Set(['LLC', 'LP', 'L.P.', 'PLC', 'NV', 'N.V.', 'SA', 'S.A.', 'USA', 'US', 'UK', 'AI', 'IT', 'TCP', 'LKQ', 'BDC', 'REIT']);
  const lowerWords = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'at', 'to', 'by']);
  return cleaned
    .split(' ')
    .map((word, idx) => {
      const bare = word.replace(/[.,]/g, '');
      if (keepUpper.has(bare)) return word;
      if (idx > 0 && lowerWords.has(bare.toLowerCase())) return word.toLowerCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export interface TickerMatchResult {
  issuer: SecIssuer;
  confidence: 'high' | 'medium';
  matchedVia: 'cashtag' | 'parenthesized' | 'exchange_qualified';
}

/**
 * Strictly extracts a verified US public issuer ticker from a research headline/excerpt.
 * Only accepts explicit cashtags (`$TPB`), exchange prefixes (`NYSE: SLGN`, `NASDAQ: LKQ`),
 * or parenthesized tickers (`Silgan Holdings (SLGN)`) verified against the official SEC universe.
 */
export function extractIssuerFromPost(
  title: string,
  excerpt: string,
  universe: Map<string, SecIssuer>
): TickerMatchResult | null {
  if (!universe.size) return null;
  const titleText = title.trim();
  // Skip posts whose title explicitly identifies a non-US exchange listing (e.g. TYO 6875, LON: WISE)
  if (/\((?:TYO|TSE|JPX|LON|LSE|HKG|EPA|FRA|ASX|SGX|STO)\s*:?\s*[A-Z0-9.]+\)/i.test(titleText)) {
    return null;
  }
  const combined = `${titleText} ${excerpt.slice(0, 350)}`;

  // 1. Exchange-qualified in title or excerpt: (NYSE: TPB), NASDAQ: SYM, NYSE:TPB
  const exchRegex = /\b(?:NYSE|NASDAQ|AMEX|NYSE American)\s*:\s*\$?([A-Z]{1,5}(?:-[A-Z])?)\b/g;
  for (const m of combined.matchAll(exchRegex)) {
    const sym = m[1].toUpperCase();
    const issuer = universe.get(sym);
    if (issuer && !FINANCE_ABBREV_BLOCKLIST.has(sym)) {
      return { issuer, confidence: 'high', matchedVia: 'exchange_qualified' };
    }
  }

  // 2. Cashtag in title first, then excerpt: $TPB, $CROX, $HIMS
  const cashRegex = /\$([A-Z]{2,5}(?:\.[A-Z])?)\b/g;
  for (const text of [titleText, combined]) {
    for (const m of text.matchAll(cashRegex)) {
      const sym = m[1].toUpperCase();
      const issuer = universe.get(sym);
      if (issuer && !FINANCE_ABBREV_BLOCKLIST.has(sym)) {
        return { issuer, confidence: 'high', matchedVia: 'cashtag' };
      }
    }
  }

  // 3. Parenthesized uppercase ticker in title: "Problems at Symbotic (SYM)", "Quick Value #343 — LKQ Corporation (LKQ)"
  const parenRegex = /\(\s*([A-Z]{2,5})\s*\)/g;
  for (const m of titleText.matchAll(parenRegex)) {
    const sym = m[1].toUpperCase();
    const issuer = universe.get(sym);
    if (issuer && !FINANCE_ABBREV_BLOCKLIST.has(sym)) {
      return { issuer, confidence: 'high', matchedVia: 'parenthesized' };
    }
  }

  // 4. Parenthesized uppercase ticker in opening excerpt (medium confidence, requires 3+ chars)
  for (const m of excerpt.slice(0, 260).matchAll(parenRegex)) {
    const sym = m[1].toUpperCase();
    if (sym.length < 3) continue;
    const issuer = universe.get(sym);
    if (issuer && !FINANCE_ABBREV_BLOCKLIST.has(sym)) {
      return { issuer, confidence: 'medium', matchedVia: 'parenthesized' };
    }
  }

  return null;
}
