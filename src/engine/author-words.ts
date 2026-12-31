import type { AuthorClaim, AuthorTarget, AuthorTest, AuthorWords } from '@/data/author-words';
import type { FilingNote } from '@/engine/filing-notes';
import type { FinancialHistory } from '@/engine/financial-history';
import { evaluateThesisClaim } from '@/engine/thesis-evaluator';
import type { CallDirection, CallTarget, Company, DailyBar, Pitch, ThesisClaim } from '@/lib/types';

/** Curly quotes and odd spaces differ between a feed and its page, the words do not. */
export const plain = (s: string) =>
  s
    .replace(/[‘’´`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

export const isQuoted = (text: string, quote: string) => quote.trim().length > 0 && plain(text).includes(plain(quote));

const round1 = (v: number) => Math.round(v * 10) / 10;
const dollars = (millions: number) =>
  Math.abs(millions) >= 1000 ? `$${(millions / 1000).toFixed(2).replace(/\.?0+$/, '')} billion` : `$${round1(millions)} million`;
const day = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

type Figure = Extract<AuthorTest, { kind: 'figure' }>['figure'];

const FIGURES: Record<Figure, { label: string; show: (v: number) => string; read: (c: Company) => number | null | undefined }> = {
  revenue_growth: { label: 'Revenue growth', show: (v) => `${round1(v)}%`, read: (c) => c.revenueGrowthYoyPct },
  operating_margin: { label: 'Operating margin', show: (v) => `${round1(v)}%`, read: (c) => c.operatingMarginPct },
  gross_margin: { label: 'Gross margin', show: (v) => `${round1(v)}%`, read: (c) => c.grossMarginPct },
  net_debt_ebitda: { label: 'Net debt', show: (v) => `${round1(v)}x EBITDA`, read: (c) => c.netDebtEbitda },
  growth_plus_cash_margin: {
    label: 'Revenue growth plus the free cash flow margin',
    show: (v) => String(round1(v)),
    read: (c) =>
      c.revenueGrowthYoyPct == null || c.ttmFcfUsdM == null || !c.ttmRevenueUsdM
        ? null
        : round1(c.revenueGrowthYoyPct + (c.ttmFcfUsdM / c.ttmRevenueUsdM) * 100),
  },
  revenue_12m: { label: 'Revenue over the last twelve months', show: dollars, read: (c) => c.ttmRevenueUsdM },
};

export interface Evidence {
  company: Company;
  history: FinancialHistory | null;
  notes: FilingNote[];
  /** The report the current figures come from. */
  filing: { url: string; date: string | null } | null;
  /** Set when the filings no longer describe the business that trades today. */
  isStale: boolean;
  asOf: string;
}

type Grade = Pick<
  ThesisClaim,
  'status' | 'latestObservedValue' | 'latestEvidenceSummary' | 'latestFilingUrl' | 'latestFilingDate'
>;
const open = (summary: string): Grade => ({
  status: 'unresolved',
  latestObservedValue: null,
  latestEvidenceSummary: summary,
  latestFilingUrl: null,
  latestFilingDate: null,
});

const holds = (op: '>=' | '<=', now: number, value: number) => (op === '>=' ? now >= value : now <= value);

function gradeFigure(test: Extract<AuthorTest, { kind: 'figure' }>, by: string | undefined, said: string, e: Evidence): Grade {
  const f = FIGURES[test.figure];
  const now = e.isStale ? null : f.read(e.company);
  if (now === null || now === undefined) return open('The latest filings have no figure we can use for this yet.');
  const limit = `${test.op === '>=' ? 'at least' : 'no more than'} ${f.show(test.value)}`;
  const source = { latestObservedValue: now, latestFilingUrl: e.filing?.url ?? null, latestFilingDate: e.filing?.date ?? null };
  const today = e.asOf.slice(0, 10);
  if (by) {
    const met = holds(test.op, now, test.value);
    if (!met && today <= by) {
      return {
        ...source,
        status: 'unresolved',
        latestEvidenceSummary: `${f.label} is ${f.show(now)} now. The goal is ${limit} by ${day(by)}.`,
      };
    }
    return {
      ...source,
      status: met ? (today <= by ? 'on_track' : 'achieved') : 'broken',
      latestEvidenceSummary: `${f.label} is ${f.show(now)}. The goal was ${limit}.`,
    };
  }
  const graded = evaluateThesisClaim(
    { metricKey: test.figure, operator: test.op, targetValue: test.value } as ThesisClaim,
    { [test.figure]: now },
    null,
    null
  );
  const early = e.filing?.date && e.filing.date < said.slice(0, 10) ? ' That report was already out when they wrote it.' : '';
  return { ...source, status: graded.status, latestEvidenceSummary: `${f.label} is ${f.show(now)}. It takes ${limit}.${early}` };
}

function gradeYear(test: Extract<AuthorTest, { kind: 'year_revenue' }>, by: string | undefined, e: Evidence): Grade {
  const periods = (e.history?.periods ?? []).filter((p) => p.end.startsWith(String(test.year)) && p.revenueUsdM !== null);
  const total = periods.reduce((sum, p) => sum + p.revenueUsdM!, 0);
  const isWhole = periods.length >= (e.history?.basis === 'year' ? 1 : 4);
  // A total only grows, so a year can be decided before it is over.
  const decided = isWhole || (test.op === '>=' ? total >= test.value : total > test.value);
  if (!periods.length) return open(`No revenue reported for ${test.year} yet.${by ? ` We look again by ${day(by)}.` : ''}`);
  const source = {
    latestObservedValue: round1(total),
    latestFilingUrl: e.filing?.url ?? null,
    latestFilingDate: periods.at(-1)!.filed,
  };
  if (!decided)
    return {
      ...source,
      status: 'unresolved',
      latestEvidenceSummary: `Revenue is ${dollars(total)} so far for ${test.year}, with more to report.`,
    };
  return {
    ...source,
    status: holds(test.op, total, test.value) ? 'achieved' : 'broken',
    latestEvidenceSummary: `Revenue for ${test.year} was ${dollars(total)}.`,
  };
}

function gradeRestatement(by: string | undefined, said: string, e: Evidence): Grade {
  const note = e.notes.find((n) => n.kind === 'restated' && n.filedAt >= said.slice(0, 10));
  if (note) {
    return {
      status: 'achieved',
      latestObservedValue: null,
      latestEvidenceSummary: 'The company told investors to stop relying on earlier accounts.',
      latestFilingUrl: note.url,
      latestFilingDate: note.filedAt,
    };
  }
  if (by && e.asOf.slice(0, 10) > by) return { ...open(`No such notice was filed by ${day(by)}.`), status: 'broken' };
  return open(`No such notice so far.${by ? ` They expected it by ${day(by)}.` : ''}`);
}

function grade(claim: AuthorClaim, said: string, e: Evidence): Grade {
  const { test, by } = claim;
  if (test?.kind === 'figure') return gradeFigure(test, by, said, e);
  if (test?.kind === 'year_revenue') return gradeYear(test, by, e);
  if (test?.kind === 'restatement') return gradeRestatement(by, said, e);
  if (!by) return open('Company filings cannot settle this one.');
  if (e.asOf.slice(0, 10) <= by) return open(`We will know by ${day(by)}.`);
  return open(`This was due by ${day(by)}. The filings do not settle it in a way we can read.`);
}

/** The author's own claims, each with its quote and what the filings say about it today. */
export function gradeAuthorClaims(pitch: Pitch, words: AuthorWords | undefined, e: Evidence): ThesisClaim[] {
  return (words?.claims ?? []).map((c, i) => ({
    id: `said-${pitch.id}-${i}`,
    pitchId: pitch.id,
    companyId: pitch.companyId,
    claimOrder: i,
    claimType: c.test ? 'xbrl_metric' : 'filing_catalyst',
    statement: c.says,
    quote: c.quote,
    metricKey: c.test?.kind === 'figure' ? c.test.figure : (c.test?.kind ?? null),
    operator: c.test && 'op' in c.test ? c.test.op : 'event',
    targetValue: c.test && 'value' in c.test ? c.test.value : null,
    deadlineDate: c.by ?? null,
    ...grade(c, pitch.publishedAt, e),
    updatedAt: e.asOf,
    origin: 'author',
  }));
}

/** Targets as prices, with the first day the stock traded there. `bars` start at our entry. */
export function placeTargets(
  targets: AuthorTarget[],
  direction: CallDirection,
  entryPrice: number | null,
  bars: DailyBar[]
): CallTarget[] {
  return targets.flatMap((t): CallTarget[] => {
    const isDerived = t.low === undefined;
    if (isDerived && (!t.upsidePct || entryPrice === null)) return [];
    const cents = (v: number) => Math.round(v * 100) / 100;
    const low = t.low ?? cents(entryPrice! * (1 + t.upsidePct![0] / 100));
    const high = t.high ?? (isDerived ? cents(entryPrice! * (1 + t.upsidePct![1] / 100)) : low);
    const isAbove = entryPrice === null ? null : low > entryPrice;
    // A target on the wrong side of our entry was passed before anyone could act on it.
    const canReach = isAbove !== null && (t.kind === 'downside' || isAbove === (direction === 'long'));
    // Adjusted the way our entry price is, so a special dividend does not count as reaching a target.
    const scale = (b: DailyBar) => (b.close > 0 ? b.adjClose / b.close : 1);
    const hit = canReach ? bars.find((b) => (isAbove ? b.high * scale(b) >= low : b.low * scale(b) <= high)) : undefined;
    return [
      {
        kind: t.kind,
        low,
        high,
        by: t.by ?? null,
        quote: t.quote,
        whose: t.whose ?? null,
        isDerived,
        reachedOn: hit?.date ?? null,
      },
    ];
  });
}

/** Neither the first half of "$12-14 billion" nor "$6 per pound" is a share price. */
const PRICE = String.raw`\$\s?(\d{1,4}(?:,\d{3})?(?:\.\d{1,2})?)(?![\d,.]*(?:\s?(?:-|–|to)\s?\$?[\d,.]+)?\s?(?:k|m|mm|mn|b|bn|t|million|billion|trillion|%)\b)(?!\s?(?:\/|per |an? )\s?(?:pound|lb|ounce|oz|barrel|bbl|tonne?|ton|mmbtu|mcf|gallon|bushel|day|month|year|user|unit)\b)`;
const TARGET_PATTERNS = [
  new RegExp(
    String.raw`\b(?:price target|target price|fair value|valuation|my target)\b(?: (?:is|of|at|to|for|now|remains|around|about|roughly|approximately|per share))*\s*:?\s*~?(?:US)?${PRICE}`,
    'i'
  ),
  new RegExp(String.raw`~?${PRICE} (?:price target|target|fair value)\b`, 'i'),
  new RegExp(
    String.raw`${PRICE}(?:\s?-\s?\$?\d+(?:\.\d+)?)? (?:per|a) share (?:or|\() ?(?:around |about |roughly |~)?\d+%\+? upside`,
    'i'
  ),
];
/** "$50 by 2028" can be earnings or copper just as well, so the sentence has to say that it is about the stock. */
const BY_YEAR = new RegExp(String.raw`${PRICE} by (?:the end of |year-?end |mid |early |late )?20[2-4]\d\b`, 'i');
const ABOUT_THE_STOCK = /\b(?:the stock|stock price|share price|shares (?:could|can|should|will|may|to|at|are|reach|trade)|price target|target)\b/i;
const ANOTHER_NUMBER = /\b(?:earn(?:s|ed|ings?)?|eps|revenues?|sales|dividends?|cash flow|fcf|ebitda|book value|nav|copper|gold|silver|oil|gas|uranium|lithium|coal|steel)\b/i;
/** Someone else's number: an analyst, the company, an old target. */
const NOT_THEIRS =
  /\b(analysts?|wall street|consensus|street|sell-side|bank|goldman|morgan|jefferies|previous|prior|old|conversion|strike|low(?:est)? target|bear)\b/i;

/**
 * Price targets stated outright, for posts nobody has read yet. Narrow on purpose: a missed target
 * costs a line on the page, a wrong one puts words in someone's mouth.
 */
export function readTargets(text: string, direction: CallDirection, price: number | null): AuthorTarget[] {
  if (!price) return [];
  const found = new Map<number, AuthorTarget>();
  const sentences = plain(text).split(/(?<=[.!?])\s+(?=[A-Z"'($])/);
  for (const sentence of sentences) {
    if (NOT_THEIRS.test(sentence)) continue;
    const patterns = ABOUT_THE_STOCK.test(sentence) && !ANOTHER_NUMBER.test(sentence) ? [...TARGET_PATTERNS, BY_YEAR] : TARGET_PATTERNS;
    for (const pattern of patterns) {
      const m = sentence.match(pattern);
      if (!m) continue;
      const value = Number(m[1].replace(/,/g, ''));
      const ratio = value / price;
      if (direction === 'long' ? ratio < 1.05 || ratio > 6 : ratio > 0.95 || ratio < 0.05) continue;
      const start = Math.max(0, m.index! - 40);
      const quote = sentence.slice(start === 0 ? 0 : sentence.indexOf(' ', start) + 1, m.index! + m[0].length);
      if (!found.has(value)) found.set(value, { kind: 'target', low: value, quote: quote.trim() });
    }
  }
  // Several different numbers mean scenarios, and code cannot tell which one the author stands behind.
  return found.size === 1 ? [...found.values()] : [];
}

const numbersIn = (s: string) => (plain(s).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, '')));

/** Drops everything that is not word for word in the post, or whose number is not in its own quote. */
export function keepProven(words: AuthorWords, text: string): AuthorWords {
  const isShown = (quote: string) => quote.length <= 220 && isQuoted(text, quote);
  const isBacked = (quote: string, values: (number | undefined)[]) => {
    const numbers = numbersIn(quote);
    return values.every((v) => v === undefined || numbers.some((n) => n === v || n * 1000 === v));
  };
  return {
    targets: (words.targets ?? []).filter((t) => isShown(t.quote) && isBacked(t.quote, [t.low, t.high, ...(t.upsidePct ?? [])])),
    claims: (words.claims ?? [])
      .filter((c) => isShown(c.quote))
      .map((c) => (c.test && 'value' in c.test && !isBacked(c.quote, [c.test.value]) ? { ...c, test: undefined } : c)),
    exits: (words.exits ?? []).filter((x) => isShown(x.quote)),
  };
}
