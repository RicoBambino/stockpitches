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
 * Disambiguates company mentions in research post titles and excerpts without
 * false-matching common English words like "BE", "ALL", or "NOW".
 */
export function matchCompanySafely(
  title: string,
  excerpt: string,
  companies: Company[]
): Company | null {
  const haystack = `${title} ${excerpt.slice(0, 600)}`;

  for (const company of companies) {
    const ticker = company.ticker.toUpperCase();
    const escTicker = escapeRegex(ticker);
    const shortName = normalizedShortCompanyName(company.name);
    const hasNameMatch =
      shortName.length >= 4 &&
      new RegExp(`\\b${escapeRegex(shortName)}\\b`, 'i').test(haystack);

    // 1. Explicit cashtag ($TPB) or exchange-qualified ((NYSE: BE), (NASDAQ: SYM))
    const explicitTicker = new RegExp(
      `(\\$${escTicker}\\b|\\((?:NYSE|NASDAQ|TSX|TSXV|AMEX|LSE|TYO)?:?\\s*${escTicker}\\))`
    );
    if (explicitTicker.test(haystack)) {
      return company;
    }

    // 2. Ambiguous English stopwords require company name co-occurrence
    if (AMBIGUOUS_TICKER_STOPWORDS.has(ticker)) {
      if (hasNameMatch) return company;
      continue;
    }

    // 3. Unambiguous 3-5 char uppercase ticker in parentheses or standalone uppercase token
    if (ticker.length >= 3 && new RegExp(`\\b${escTicker}\\b`).test(haystack)) {
      return company;
    }

    // 4. Full company name match
    if (hasNameMatch) {
      return company;
    }
  }

  return null;
}
