export interface SearchEntry {
  kind: 'stock' | 'author' | 'page';
  href: string;
  /** Ticker, for stocks. */
  code?: string;
  name: string;
  note: string;
}

export const SITE_PAGES: SearchEntry[] = [
  ['/map', 'Market map', 'Every stock on one page, by sector'],
  ['/screener', 'Screener', 'Filter every stock by calls, checks and figures'],
  ['/compare', 'Compare stocks', 'Up to four side by side'],
  ['/valuation', 'What has to be true', 'Valuation: the growth a price needs'],
  ['/calendar', 'Calendar', 'Company reports and call milestones ahead'],
  ['/results', 'Results', 'What the latest company reports changed'],
  ['/setups', 'Setups', 'Situations worth a look'],
  ['/setups/record', 'Do our own screens work?', 'Saved every week, scored later'],
  ['/authors', 'Scoreboard', 'Who has been right'],
  ['/authors/compare', 'Compare authors', 'Records side by side'],
  ['/review', 'Year in review', 'The best and worst calls of the year'],
  ['/timing', 'Is it too late?', 'Buying a week or a month after a call'],
  ['/simulator', 'Simulator', 'Test rules on past calls'],
  ['/signals', 'Signals', 'Everything that changed'],
  ['/shorts', 'Short reports', 'The case against'],
  ['/insiders', 'Insider buying', 'What executives did with their own money, in every US stock'],
  ['/dividends', 'Dividends', 'Is the dividend covered by cash?'],
  ['/check', 'Check a newsletter', 'Paste a link and see how its picks did'],
  ['/brief', 'Weekly brief', 'The week in one page'],
  ['/portfolio', 'Your portfolio', 'The stocks you own'],
  ['/portfolio/inbox', 'Your inbox', 'What changed for you'],
  ['/portfolio/results', 'Your results', 'Your stocks against the same dollars in the S&P 500'],
  ['/portfolio/journal', 'Journal', 'What you thought, and the price that day'],
  ['/portfolio/checkup', 'Portfolio checkup', 'What stands out in your mix'],
  ['/portfolio/alerts', 'Your alerts', 'Prices, checks, cases and screens you watch'],
  ['/portfolio/month', 'Your month', 'What changed on your stocks and what came after'],
  ['/portfolio/calls', 'Your track record', 'Score your own calls'],
  ['/replay', 'What we would have told you', 'A year of alerts for your stocks'],
  ['/start', 'Get started', 'Set up your list in two minutes'],
  ['/pricing', 'Pricing', 'Free and Pro'],
  ['/methodology', 'How scoring works', 'The rules behind every number'],
].map(([href, name, note]) => ({ kind: 'page', href, name, note }));

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Lower is better. A ticker typed in full always wins. */
function rank(entry: SearchEntry, q: string): number | null {
  const code = entry.code?.toLowerCase();
  const name = plain(entry.name);
  if (code === q) return 0;
  if (name === q) return 1;
  if (code?.startsWith(q)) return 2;
  if (name.startsWith(q)) return 3;
  if (name.split(/[^a-z0-9]+/).some((w) => w.startsWith(q))) return 4;
  if (q.length > 2 && name.includes(q)) return 5;
  if (q.length > 2 && plain(entry.note).includes(q)) return 6;
  return null;
}

const KIND_ORDER = { stock: 0, author: 1, page: 2 };

export function searchEntries(entries: SearchEntry[], query: string, limit = 12): SearchEntry[] {
  const q = plain(query.trim().replace(/^\$/, ''));
  if (!q) return [];
  return entries
    .flatMap((entry) => {
      const score = rank(entry, q);
      return score === null ? [] : [{ entry, score }];
    })
    .sort(
      (a, b) =>
        a.score - b.score || KIND_ORDER[a.entry.kind] - KIND_ORDER[b.entry.kind] || a.entry.name.localeCompare(b.entry.name)
    )
    .slice(0, limit)
    .map((r) => r.entry);
}

/** Whether an unmatched search could be a ticker we do not cover yet. */
export const looksLikeTicker = (query: string) => /^\$?[A-Za-z]{1,5}(?:[.-][A-Za-z])?$/.test(query.trim());
