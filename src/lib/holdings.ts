export interface ParsedHolding {
  ticker: string;
  shares: number | null;
  costBasis: number | null;
}

const HEADER_WORDS = new Set(['SYMBOL', 'TICKER', 'SHARES', 'QTY', 'QUANTITY', 'PRICE', 'COST', 'AVG', 'AVERAGE', 'BASIS', 'NAME', 'STOCK', 'USD']);

const toNumber = (s: string | undefined) => {
  const n = Number(s?.replace(/[$,]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Accepts what people actually paste: "TPB, MELI $RBLX", or one row per stock copied from a
 * broker or spreadsheet with ticker, shares and average cost.
 */
export function parseHoldings(text: string): ParsedHolding[] {
  const found = new Map<string, ParsedHolding>();
  for (const line of text.split(/\r?\n/)) {
    // Commas inside "1,250.00" are thousands separators, not column breaks.
    const cells = line
      .replace(/(\d),(?=\d{3}(\D|$))/g, '$1')
      .split(/[\s,;|]+/)
      .map((c) => c.replace(/^["'(]+|["')]+$/g, ''))
      .filter(Boolean);
    const isTicker = (c: string) => /^\$?[A-Za-z][A-Za-z0-9.-]{0,7}$/.test(c) && !HEADER_WORDS.has(c.replace('$', '').toUpperCase());
    const numbers = cells.filter((c) => toNumber(c) !== null);
    // In a broker row only the first cell is a ticker; the rest is the company name and figures.
    const tickers = numbers.length ? cells.filter(isTicker).slice(0, 1) : cells.filter(isTicker);
    for (const cell of tickers) {
      const ticker = cell.replace('$', '').toUpperCase();
      if (!found.has(ticker)) {
        found.set(ticker, { ticker, shares: toNumber(numbers[0]), costBasis: toNumber(numbers[1]) });
      }
    }
  }
  return [...found.values()];
}
