import type { Company } from '@/lib/types';

/**
 * Common English words that collide with real exchange tickers (e.g. BE, ALL, ON, IT, NOW).
 * These MUST NEVER match plain text unless explicitly prefixed with `$`, paired with an
 * exchange (`NYSE: BE`), or accompanied by the issuer's company name.
 */
export const AMBIGUOUS_TICKER_STOPWORDS = new Set([
  'A', 'AI', 'ALL', 'AM', 'AN', 'ARE', 'AS', 'AT', 'BE', 'BIG', 'BY', 'CAN', 'CAR',
  'CASH', 'DAY', 'DO', 'EAT', 'FAST', 'FOR', 'FUN', 'GO', 'GOOD', 'HAS', 'HE', 'HI',
  'IN', 'IS', 'IT', 'KEY', 'LOW', 'MAN', 'ME', 'NET', 'NEW', 'NEXT', 'NOW', 'ON',
  'ONE', 'OPEN', 'OR', 'OUT', 'PAY', 'PLAY', 'PRO', 'REAL', 'RUN', 'SAVE', 'SEE',
  'SO', 'TRUE', 'TWO', 'UP', 'US', 'VERY', 'WAY', 'WE', 'WELL', 'WORK', 'YOU',
]);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizedShortCompanyName(name: string): string {
  return name
    .split(',')[0]
    .replace(
      /\s+(plc|Inc\.?|Corp\.?|Corporation|Ltd\.?|Limited|N\.V\.|S\.A\.|AB|Group|Holdings|Co\.?)$/i,
      ''
    )
    .trim();
}

/**
 * How a text names a company, without false-matching common English words like "BE", "ALL", or "NOW".
 */
function findMention(text: string, company: Company): 'ticker' | 'name' | null {
  const ticker = company.ticker.toUpperCase();
  const escTicker = escapeRegex(ticker);

  // Explicit cashtag ($TPB) or exchange-qualified ((NYSE: BE), (NASDAQ: SYM))
  const explicitTicker = new RegExp(
    `(\\$${escTicker}\\b|\\((?:NYSE|NASDAQ|TSX|TSXV|AMEX|LSE|TYO)?:?\\s*${escTicker}\\))`
  );
  if (explicitTicker.test(text)) return 'ticker';

  // Unambiguous 3-5 char uppercase ticker as a standalone token
  const isWord = ticker.length < 3 || AMBIGUOUS_TICKER_STOPWORDS.has(ticker);
  if (!isWord && new RegExp(`\\b${escTicker}\\b`).test(text)) return 'ticker';

  const shortName = normalizedShortCompanyName(company.name);
  const isNamed =
    shortName.length >= 4 && new RegExp(`\\b${escapeRegex(shortName)}\\b`, 'i').test(text);
  return isNamed ? 'name' : null;
}

export interface TrackedCompanyMatch {
  company: Company;
  confidence: 'high' | 'medium';
}

/**
 * Finds the tracked company a post is about. Only a headline that names it is high confidence: an
 * excerpt often mentions a company in passing, and a short one-word name ("Wise", "Stem") is also an
 * ordinary English word.
 */
export function matchCompanySafely(
  title: string,
  excerpt: string,
  companies: Company[]
): TrackedCompanyMatch | null {
  const byTicker = companies.find((c) => findMention(title, c) === 'ticker');
  if (byTicker) return { company: byTicker, confidence: 'high' };

  const byName = companies.find((c) => findMention(title, c) === 'name');
  if (byName) {
    const name = normalizedShortCompanyName(byName.name);
    return { company: byName, confidence: name.length >= 6 || name.includes(' ') ? 'high' : 'medium' };
  }

  const opening = excerpt.slice(0, 600);
  const inExcerpt = companies.find((c) => findMention(opening, c) !== null);
  return inExcerpt ? { company: inExcerpt, confidence: 'medium' } : null;
}
