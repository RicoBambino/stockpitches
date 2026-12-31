import type { CallBasis, CallDirection, CoverageReason, Stance } from '@/lib/types';

/**
 * Decides whether a harvested post is a directional stock call that belongs on a track record,
 * or coverage (roundups, link lists, news commentary, interviews) that must never be scored.
 *
 * Bias: when the headline and excerpt do not clearly support a direction, the post is coverage.
 * Leaving a real call off the record is recoverable; crediting an author with a call they did
 * not make is not.
 */

export interface PostToClassify {
  title: string;
  excerpt: string;
  ticker: string;
  companyName: string;
  feedStance: Stance;
  /** Publications that mix news commentary with ideas need an explicit cue before scoring. */
  requiresExplicitCue?: boolean;
}

export interface PostClassification {
  kind: 'call' | 'coverage';
  direction: CallDirection | null;
  /** `stated`: the text itself says long/short/buying/target. `inferred`: single-stock write-up. */
  basis: CallBasis | null;
  reason: CoverageReason | null;
  /** The post reports on an existing position; it can follow up a call but reads as an update. */
  isUpdate: boolean;
}

/** Commentary-first publications, where a post about a company is not by itself a pitch. */
export const COMMENTARY_FIRST_AUTHOR_IDS = new Set(['auth-accrued-interest', 'auth-libertyrpf']);

const ROUNDUP_TITLE = [
  /^\s*\d{2,4}\s*:/, // numbered link newsletters: "678: Lessons from…"
  /\bsome links\b/i,
  /\blinks?\s+\d+\s*\/\s*\d{2,4}/i,
  /\bweekly\s+(cypher|wrap|recap|digest)\b/i,
  /\bportfolio review\b/i,
  /\bround-?up\b/i,
];

const NOT_RESEARCH = [/what'?s new in (our|the)\b/i, /\bour\b.{0,24}\bapp\b/i, /\bwebinar\b/i];

const MANAGEMENT_INTERVIEW = /\b(with|interview:?)\b.{0,60}\b(CEO|CFO|chairman|president)\s+of\b/i;

/** A host who puts a question to an investor has not made that investor's call. */
const GUEST_IN_TITLE = [
  /\(feat\. /i,
  /^\s*podcast:/i,
  // "Jane Smith on $ABC", and not "Doubling Down on $ABC" or "Quick Thoughts on $ABC".
  /^(?!\w+ing\b|(?:Deep|Quick|Short|Long|More|Some|New|My|Our|The|An?|Brief|Final|Initial|First|Latest|Further|Bull|Bear|Big|Why|How|All|Still|Very|Follow|Another|One|Two|Three)\b)[A-Z][\w'’-]+ (?!(?:Thoughts?|Notes?|Updates?|Down|Up|Long|Short|Bullish|Bearish|Dive|Take|Look|Case|Pitch|Idea|Bet|In|Out|Again)\b)[A-Z][\w'’-]+ on \$/,
];
const FIRM_AT_END = /\|\s*([^|]*\b(?:Capital|Partners|Funds?|Management|Advisors))\s*$/;
/** "Idea | Oak Hill Partners" names a guest. "Idea | Main Street Capital" can name the stock itself. */
const endsWithGuestFirm = (title: string, companyName: string) => {
  const firm = title.match(FIRM_AT_END)?.[1].trim().toLowerCase();
  return firm !== undefined && !firm.includes(companyCoreName(companyName).toLowerCase());
};
const GUEST_IN_EXCERPT = [/\bjoins (YAVP|the podcast)\b/i, /\bYAVP #\d+/];

const CLOSED_POSITION = [
  /post-?mortem/i,
  /\bcovered my\b.{0,40}\bshort\b/i,
  /\b(sold|exited|closed)\s+(my|our)\s+(position|shares|stake)\b/i,
  /\boptions win\b/i,
];

const NEGATIVE_CUE = [
  /\b(why )?I doubt\b/i,
  /\bwhat the hell\b/i,
  /\bdigging a hole\b/i,
  /\bstill don'?t know what\b/i,
  /\bwhy I'?m avoiding\b/i,
  /\bholy debt\b/i,
  /\bdon'?t own\b/i,
];

/** Only in a headline: an excerpt that opens with "Short note on…" says nothing about a position. */
const SHORT_HEADLINE = /^\s*short\b/i;

const SHORT_CUE = [
  /\(short\)/i,
  /\bshort (thesis|case|idea|report)\b/i,
  /\bwe are short\b/i,
  /\btaken a short position\b/i,
  /\bbear case (for|on|against)\b/i,
  /^\s*problems at\b/i,
  /\bred flag alert\b/i,
];

const LONG_CUE = [
  /\bconviction long\b/i,
  /\bhigh conviction\b.{0,20}\blong\b/i,
  /[+]\s?\d+\/\d+\s+long\b/i,
  /\b(why )?I('| a)?m buying\b/i,
  /\bbuying (it|more|shares)\b/i,
  /\bwhy I am buying\b/i,
  /\bI bought\b/i,
  /\btrade idea\b/i,
  /\b(quick )?pitch\b/i,
  /\bmispriced\b/i,
  /\bundervalued\b/i,
  /\b\d+% upside\b/i,
  /\btarget\b.{0,12}\$\s?\d/i,
  /\$\s?\d+(\.\d+)?\s+target\b/i,
  /\bbargain\b/i,
  /\bbusted (garp|spinoff|biotech)\b/i,
];

const UPDATE_TITLE =
  /\b(update|updates|updated|recap|preview|tracker|earnings|Q[1-4]['’]?\d{0,4}|week of|quarterly|notebook)\b/i;

const NON_TICKER_TOKENS = new Set(
  (
    'A AI ALL AM AND API AR ARR AUM BDC BDCS BN BS CAGR CEF CEFS CEO CEOS CFO CL CLO CMD COGS CPG CPI CRE CTO DD DOE DOJ EBIT EBITDA ' +
    'EMEA EPS ETF EU EV EVS FAQ FCF FDA FDIC FOIA FOIAS FTC FY GAAP GARP GDP GLP GMV GPT GPU GPUS HBO II III IP IPO IPOS IR IRR IRS IT ' +
    'IV KPI LBO LLC LLM LP LTM LTV MNA NAV NAVS NFL NI NOI NYSE OK OR PE PEG PLC PM PMF PSG Q QOQ R RD REIT REITS RMT ROE ROI ROIC RX SAAS ' +
    'SBC SEC SKU SOTP SPAC SWI TAM TLDR TV UK US USA USD VC VIP VP VS WACC YAVP YOY'
  ).split(' ')
);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "Turning Point Brands, Inc." → "Turning Point Brands"; "Dorian Lpg Ltd." → "Dorian Lpg". */
export function companyCoreName(name: string): string {
  return name
    .replace(/\/[a-z]{2}\/?$/i, '')
    .split(',')[0]
    .replace(
      /\s+(plc|inc\.?|corp\.?|corporation|ltd\.?|limited|n\.?v\.?|s\.?a\.?|s\.?p\.?a\.?|ag|se|ab|a s|co\.?|company|holdings?|holding|group|pbc)\.?$/gi,
      ''
    )
    .replace(/\s+(holdings?|holding|group|corp\.?|inc\.?)$/i, '')
    .trim();
}

export function mentionsCompany(text: string, ticker: string, companyName: string): boolean {
  const t = escapeRegex(ticker.toUpperCase());
  if (new RegExp(`\\$\\s?${t}\\b`).test(text)) return true;
  if (new RegExp(`\\(\\s*(?:[A-Z]+\\s*:\\s*)?\\$?\\s?${t}\\s*\\)`).test(text)) return true;
  if (ticker.length >= 3 && new RegExp(`\\b${t}\\b`).test(text)) return true;

  const core = companyCoreName(companyName);
  if (core.length >= 4 && new RegExp(`\\b${escapeRegex(core)}`, 'i').test(text)) return true;

  // Distinctive first word ("Netflix", "Roblox", "MercadoLibre"), never a generic one.
  const first = core.split(/\s+/)[0] ?? '';
  const generic = /^(global|first|american|national|united|general|advanced|colony|green|natural|group|liberty|walt|sea|on|red|stem|net|seaport)$/i;
  return first.length >= 6 && !generic.test(first) && new RegExp(`\\b${escapeRegex(first)}`, 'i').test(text);
}

/**
 * Distinct symbols a headline is about, used to spot multi-stock posts. Bare capitals only count
 * inside a list ("NRP, CPRT, DIS and NFLX") so shouted headlines ("TRADE IDEA: $CNNE") do not.
 */
export function tickerTokens(text: string): string[] {
  const found = new Set<string>();
  const add = (sym: string) => {
    if (!NON_TICKER_TOKENS.has(sym)) found.add(sym);
  };
  for (const m of text.matchAll(/\$\s?([A-Z]{1,5})\b/g)) found.add(m[1]);
  for (const m of text.matchAll(/\(([^)]*)\)/g)) {
    for (const t of m[1].matchAll(/\b([A-Z]{2,5})\b/g)) add(t[1]);
  }
  const list = /\b[A-Z]{2,5}\b(?:\s*(?:,|&|\/|,?\s+and)\s*\$?[A-Z]{2,5}\b)+/g;
  for (const m of text.matchAll(list)) {
    for (const t of m[0].matchAll(/\b([A-Z]{2,5})\b/g)) add(t[1]);
  }
  return [...found];
}

const coverage = (reason: CoverageReason, isUpdate = false): PostClassification => ({
  kind: 'coverage',
  direction: null,
  basis: null,
  reason,
  isUpdate,
});

export function classifyPost(post: PostToClassify): PostClassification {
  const title = post.title.trim();
  // The harvester used to synthesize "<title> — published by <firm>." when a feed had no excerpt.
  const excerpt = /— published by .+\.$/.test(post.excerpt) ? '' : post.excerpt.trim();
  const text = `${title} ${excerpt}`;

  if (post.feedStance === 'watch') return coverage('neutral');
  if (ROUNDUP_TITLE.some((r) => r.test(title))) return coverage('roundup');
  if (NOT_RESEARCH.some((r) => r.test(title))) return coverage('not_research');
  if (MANAGEMENT_INTERVIEW.test(title)) return coverage('interview');
  if (GUEST_IN_TITLE.some((r) => r.test(title)) || endsWithGuestFirm(title, post.companyName) || GUEST_IN_EXCERPT.some((r) => r.test(excerpt))) return coverage('guest');

  const inTitle = mentionsCompany(title, post.ticker, post.companyName);
  const inExcerpt = mentionsCompany(excerpt.slice(0, 220), post.ticker, post.companyName);
  if (!inTitle && !inExcerpt) return coverage('subject_unverified');

  const titleTickers = tickerTokens(title);
  const excerptTickers = tickerTokens(excerpt.slice(0, 220));
  if (titleTickers.length >= 3) return coverage('roundup');
  if (!inTitle && excerptTickers.length >= 3) return coverage('roundup');

  if (CLOSED_POSITION.some((r) => r.test(text))) return coverage('closed_position');

  const isUpdate = UPDATE_TITLE.test(title);
  const shortStated = SHORT_HEADLINE.test(title) || SHORT_CUE.some((r) => r.test(title) || r.test(excerpt));

  if (post.feedStance === 'short' || shortStated) {
    return {
      kind: 'call',
      direction: 'short',
      basis: shortStated ? 'stated' : 'inferred',
      reason: null,
      isUpdate,
    };
  }

  if (NEGATIVE_CUE.some((r) => r.test(text))) return coverage('direction_unclear', isUpdate);

  const longStated = LONG_CUE.some((r) => r.test(title) || r.test(excerpt));
  if (longStated) {
    return { kind: 'call', direction: 'long', basis: 'stated', reason: null, isUpdate };
  }

  // Without a stated position, only a stand-alone write-up from an ideas publication counts.
  if (post.requiresExplicitCue || isUpdate || !inTitle) {
    return coverage(isUpdate ? 'update_only' : 'direction_unclear', isUpdate);
  }
  // Two stocks or several topics in the headline: nothing says which one the author favors.
  if (titleTickers.length >= 2 || (title.match(/;/g) ?? []).length >= 2) return coverage('direction_unclear');
  return { kind: 'call', direction: 'long', basis: 'inferred', reason: null, isUpdate };
}

/** Author-stated price target, e.g. "Price $318 | Target $405" or "with a $90 target". */
export function extractPriceTarget(text: string): number | null {
  const m =
    text.match(/\btarget(?:\s+(?:price|of))?\s*:?\s*\$\s?(\d{1,5}(?:\.\d{1,2})?)/i) ??
    text.match(/\$\s?(\d{1,5}(?:\.\d{1,2})?)\s+(?:price\s+)?target\b/i);
  if (!m) return null;
  const value = Number(m[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}
