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

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** A stock held in two accounts is one stock, at the average of what was paid. */
export function addHolding(found: Map<string, ParsedHolding>, next: ParsedHolding): void {
  const before = found.get(next.ticker);
  if (before?.shares && next.shares) {
    const shares = before.shares + next.shares;
    const costBasis =
      before.costBasis && next.costBasis
        ? round((before.costBasis * before.shares + next.costBasis * next.shares) / shares)
        : null;
    found.set(next.ticker, { ticker: next.ticker, shares, costBasis });
  } else if (!before) found.set(next.ticker, next);
}

const COLUMNS = {
  ticker: /^(symbol|ticker|ticker symbol|symbol\/cusip|instrument)$/,
  shares: /^(quantity|qty|qty \(quantity\)|shares|share quantity|share count|units)$/,
  average: /^(average cost|avg\.? cost|average cost basis|average price|avg\.? price|average buy price|cost basis per share|cost\/share|cost per share|unit cost|purchase price|price paid)( ?\$)?$/,
  total: /^(cost basis total|total cost|total cost basis|cost basis|book value|book cost|cost)( ?\$)?$/,
} as const;

/** Splits one line of a CSV file, leaving separators inside quotes alone. */
function cells(line: string, separator: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === separator && !quoted) {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  return [...out, cell.trim()];
}

/**
 * Reads the positions file most brokers let you download. Titles above the table, cash, options and
 * totals are skipped, and a stock held in two accounts is added up. Null means there was no table
 * with a ticker column.
 */
export function parseBrokerCsv(text: string): ParsedHolding[] | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let columns: { separator: string; ticker: number; shares: number; average: number; total: number } | null = null;
  const found = new Map<string, ParsedHolding>();
  for (const line of lines) {
    if (!columns) {
      for (const separator of [',', ';', '\t']) {
        const names = cells(line, separator).map((c) => c.toLowerCase().replace(/\s+/g, ' '));
        const at = (name: RegExp) => names.findIndex((n) => name.test(n));
        if (names.length > 1 && at(COLUMNS.ticker) >= 0) {
          columns = {
            separator,
            ticker: at(COLUMNS.ticker),
            shares: at(COLUMNS.shares),
            average: at(COLUMNS.average),
            total: at(COLUMNS.total),
          };
          break;
        }
      }
      continue;
    }
    const row = cells(line, columns.separator);
    const ticker = (row[columns.ticker] ?? '').toUpperCase().replace('/', '.');
    // Rules out cash funds ("SPAXX**"), options ("AAPL 01/15/2027 200 C") and footers.
    if (!/^[A-Z]{1,5}(?:[.-][A-Z]{1,2})?$/.test(ticker) || ticker === 'CASH' || /money market|cash (and|&) cash/i.test(line)) continue;
    const quantity = row[columns.shares] ?? '';
    // A short position is not something the reader owns.
    if (/^[-(]/.test(quantity.replace('$', ''))) continue;
    const shares = toNumber(quantity);
    const total = toNumber(row[columns.total]);
    const average = toNumber(row[columns.average]) ?? (shares && total ? round(total / shares) : null);
    addHolding(found, { ticker, shares, costBasis: average });
  }
  return columns ? [...found.values()] : null;
}
