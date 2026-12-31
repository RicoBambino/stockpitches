import type { ListedRow } from '@/engine/listed';

/**
 * Every purchase by an insider and every active stake of more than 5%, across all US-listed companies.
 * The SEC publishes one list of filings a day. We open the ones about listed companies and keep only what
 * an investor could learn something from.
 */
export interface InsiderBuy {
  /** Accession number and line, so a filing read twice counts once. */
  id: string;
  ticker: string;
  who: string;
  /** "Chief Financial Officer", "Director" or "10% owner". */
  role: string;
  /** Runs the company or sits on its board. A large shareholder alone is not an insider in that sense. */
  inside: boolean;
  /** The day of the last purchase in the filing, YYYY-MM-DD. */
  on: string;
  filed: string;
  shares: number;
  usd: number;
  /** How much the purchase added to what they already held, in percent. Null when they held nothing, or the filing leaves it open. */
  addedPct: number | null;
  /** They held no shares before this. */
  first?: true;
  /** Ordered months ahead under a fixed plan. */
  planned?: true;
  url: string;
}

export interface MarketScan {
  /** Days whose list has been read to the end. */
  days: string[];
  buys: InsiderBuy[];
}

export interface IndexRow {
  form: string;
  cik: string;
  filed: string;
  path: string;
}

/** The daily list is a table with fixed columns, but the widths have changed over the years. */
export function readIndex(text: string, forms: ReadonlySet<string>): IndexRow[] {
  return text.split('\n').flatMap((line) => {
    const m = line.match(/^(.+?)\s{2,}.+?\s{2,}(\d+)\s+(\d{8})\s+(edgar\/data\/\S+\.txt)\s*$/);
    if (!m || !forms.has(m[1])) return [];
    return [{ form: m[1], cik: m[2], filed: `${m[3].slice(0, 4)}-${m[3].slice(4, 6)}-${m[3].slice(6)}`, path: m[4] }];
  });
}

/** One company can list several shares. The first is the main one. */
export function tickersByCik(listed: ListedRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const [ticker, , cik] of listed) if (!map.has(String(Number(cik)))) map.set(String(Number(cik)), ticker);
  return map;
}

const text = (s: string | undefined) =>
  (s ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
const tag = (xml: string, name: string) => text(xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1]);
const yes = (v: string) => v === '1' || v.toLowerCase() === 'true';
const amount = (v: string) => Number(v.replace(/[$,]/g, ''));

/** "DOE JANE A" is how the SEC writes a person. Companies keep their own spelling. */
export function personName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (/\b(LLC|L\.L\.C|LP|L\.P|INC|CORP|FUND|TRUST|LTD|PARTNERS|CAPITAL|HOLDINGS?|MANAGEMENT|GROUP|COMPANY|CO|PLC|S\.?A|GMBH|AG|N\.?V|FOUNDATION|BANK)\b/i.test(name)) return titled(name);
  const [last, ...rest] = name.replace(/,/g, '').split(' ');
  if (!rest.length) return titled(name);
  const suffix = /^(JR|SR|II|III|IV)\.?$/i;
  const end = rest.filter((r) => suffix.test(r));
  // "VAN DER BERG JAN" cannot be told apart from "SMITH JAN PIETER", so particles stay with the family name.
  const particles = /^(van|von|de|der|den|del|della|di|la|le|el|al|bin|st|mac|mc|dos|da)$/i;
  const first = rest.filter((r) => !suffix.test(r));
  let family = last;
  while (particles.test(family.split(' ').at(-1)!) && first.length > 1) family += ` ${first.shift()}`;
  // "GARCIA RODRIGUEZ ROBERTO" and "OSBORN MICHAEL JORDAN" look the same, so three full names stay as filed.
  if (first.length > 1 && first.every((f) => f.replace('.', '').length > 1)) return titled(name);
  return titled([...first, family, ...end].join(' '));
}

/** Undoes capitals. Letters that cannot be read as a word, as in "FMR" and "TD", stay as they are. */
export const titled = (s: string) =>
  s === s.toUpperCase()
    ? s.toLowerCase().replace(/(^|[\s'’.-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Llc|Lp|Llp|Plc|Ii|Iii|Iv|Sa|Ag|Nv)\b/g, (w) => w.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => `Mc${c.toUpperCase()}`).replace(/\b[B-DF-HJ-NP-TV-XZ][b-df-hj-np-tv-xz]{1,3}\b(?!\.)/g, (w) => (/^(?:Mr|Dr|St|Jr|Sr|Ltd|Mc|Ms|Mrs)$/.test(w) ? w : w.toUpperCase()))
    : s;

/** Shares bought straight from the company, or by a standing order, say little about what the buyer thinks. */
const NOT_A_CHOICE =
  /\b(?:public offering|registered (?:direct )?offering|private placement|rights offering|subscription agreement|securities purchase agreement|purchased (?:directly )?from the (?:issuer|company)|initial public|IPO|directed share|underwrit\w+|dividend reinvest\w*|reinvest\w* (?:of )?dividends?|DRIP|employee stock purchase|ESPP|401\(k\)|in lieu of|business combination|merger|conversion of|inadvertent|broker error|matching purchase)\b/i;
/** Insiders of foreign companies now file too, and some give the price in their own money. */
const OTHER_MONEY = /\b(?:NT\$|HK\$|C\$|A\$|R\$)|\b(?:CAD|CDN|AUD|BRL|RMB|CNY|TWD|HKD|EUR|euros?|GBP|pence|sterling|JPY|yen|KRW|INR|NIS|ILS|SEK|NOK|DKK|CHF|SGD|MXN|ZAR|pesos?|rupees?|kron[ae]r?|(?:hong kong|canadian|australian|taiwan|singapore) dollars?)\b|[€£¥₩₹]/i;
const TO_DOLLARS = /\b(?:converted|translated|conversion|exchange rate|equivalent)\b/i;

const OTHER_SECURITY = /preferred|warrant|note|debenture|unit/i;

/** Pure reader of a Form 4. Empty when nothing was bought on the open market. */
export function readBuys(file: string, row: Pick<IndexRow, 'filed' | 'path'>, tickers: Map<string, string>): InsiderBuy[] {
  const xml = file.match(/<ownershipDocument>[\s\S]*?<\/ownershipDocument>/i)?.[0];
  if (!xml) return [];
  const ticker = tickers.get(String(Number(tag(xml, 'issuerCik'))));
  if (!ticker) return [];
  const footnotes = new Map([...xml.matchAll(/<footnote id="([^"]+)"[^>]*>([\s\S]*?)<\/footnote>/gi)].map((m) => [m[1], text(m[2])]));
  const remarks = tag(xml, 'remarks');
  const owners = [...xml.matchAll(/<reportingOwner>[\s\S]*?<\/reportingOwner>/gi)].map(([o]) => ({
    name: personName(tag(o, 'rptOwnerName')),
    title: tag(o, 'officerTitle'),
    officer: yes(tag(o, 'isOfficer')),
    director: yes(tag(o, 'isDirector')),
    large: yes(tag(o, 'isTenPercentOwner')),
  }));
  // A fund and the person behind it file together. The person who runs the company is the one to name.
  const lead = owners.find((o) => o.officer) ?? owners.find((o) => o.director) ?? owners[0];
  if (!lead) return [];

  let shares = 0;
  let usd = 0;
  let on = '';
  for (const [block] of xml.matchAll(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/gi)) {
    if (tag(block, 'transactionCode').toUpperCase() !== 'P' || tag(block, 'transactionAcquiredDisposedCode').toUpperCase() === 'D') continue;
    const count = amount(tag(block, 'transactionShares'));
    const price = amount(tag(block, 'transactionPricePerShare'));
    if (!(count > 0) || !(price > 0)) continue;
    const said = [...block.matchAll(/footnoteId id="([^"]+)"/gi)].map((m) => footnotes.get(m[1]) ?? '').join(' ');
    if (NOT_A_CHOICE.test(said) || (OTHER_MONEY.test(said) && !TO_DOLLARS.test(said))) continue;
    if (OTHER_SECURITY.test(tag(block, 'securityTitle'))) continue;
    shares += count;
    usd += count * price;
    const day = tag(block, 'transactionDate').slice(0, 10);
    if (day > on) on = day;
  }
  if (!shares || !on || NOT_A_CHOICE.test(remarks)) return [];
  // What every account holds in the end. People buy through one and hold through another, and the filing lists them all.
  const after = new Map<string, number>();
  for (const [block] of xml.matchAll(/<nonDerivative(Transaction|Holding)>[\s\S]*?<\/nonDerivative\1>/gi)) {
    const title = tag(block, 'securityTitle');
    if (OTHER_SECURITY.test(title)) continue;
    after.set([title, tag(block, 'directOrIndirectOwnership'), tag(block, 'natureOfOwnership')].join(' ').toLowerCase(), amount(tag(block, 'sharesOwnedFollowingTransaction')));
  }
  // A balance that does not add up stays open. It is no first purchase.
  const before = Math.round([...after.values()].reduce((sum, n) => sum + n, 0) - shares);
  return [
    {
      id: row.path.match(/([\d-]+)\.txt$/)![1],
      ticker,
      who: lead.name,
      role: lead.officer && lead.title && !/^see |remarks/i.test(lead.title) ? lead.title : lead.director ? 'Director' : lead.officer ? 'Executive' : '10% owner',
      inside: lead.officer || lead.director,
      on,
      filed: row.filed,
      shares: Math.round(shares),
      usd: Math.round(usd),
      addedPct: before > 0 ? Math.round((shares / before) * 1000) / 10 : null,
      ...(before === 0 && { first: true as const }),
      ...(yes(tag(xml, 'aff10b5One')) && { planned: true as const }),
      url: `https://www.sec.gov/Archives/${row.path.replace(/([\d-]+)\.txt$/, (_, a: string) => `${a.replace(/-/g, '')}/${a}-index.htm`)}`,
    },
  ];
}
