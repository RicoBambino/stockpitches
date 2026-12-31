import type { NoteKind } from '@/engine/filing-notes';
import { stripHtml } from '@/lib/html';

/**
 * Foreign companies do not number their news the way American ones do. They send the SEC whatever they
 * published at home, under a cover that is the same every time. What it is about has to come from the
 * headline, so only a headline that leaves no doubt gets a kind and everything routine is left out.
 */

const BLOCK_END = /<\/(?:p|div|tr|li|h[1-6]|table|title)>|<br\s*\/?>|<hr[^>]*>/gi;

/** The text of a page with its line breaks, which the headline can only be told by. */
export function linesOf(html: string): string[] {
  return html
    .replace(/<(ix:header|head|script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    // The source wraps its lines anywhere. Only the markup says where a line really ends.
    .replace(/\s+/g, ' ')
    .replace(BLOCK_END, '\n')
    .split('\n')
    .map((l) => stripHtml(l).replace(/[\u200b\u200e\u200f\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Lines that every such filing has, whatever it says. */
const COVER =
  /^(?:united states|securities and exchange commission|washington,? d\.?\s?c|form 6-?k\b|report of foreign (?:private )?issuer|pursuant to (?:rule|section)|(?:under|of) the securities exchange act|the securities exchange act|for the (?:month|period|quarter|year) of|commission file n|\(?(?:exact )?(?:name|translation) of (?:the )?registrant|\(?(?:registrant['’]?s? name|translation of registrant|address of|jurisdiction of|zip code|I\.?R\.?S)|indicate by check mark|(?:form )?20-f\b|form 40-f|yes\b.{0,12}no\b|if ["“]?yes|\(?check one|note ?: regulation|rule 101\(b\)|1934 act registration|n\/a$|\d{1,3}$|[_\-–—=*•.\s☐☒xo¨þ]+$|page \d|tel(?:ephone)?\b|enclosures?:?$|exhibit(?:s| index| list)?:?$|exhibit (?:no|number)\.?|description(?: of (?:exhibit|document))?$|table of contents|index(?: to exhibits)?$|item$|document$|dated? |date:|by:|\/s\/|name:|title:|signatures?$|pursuant to the requirements|the registrant|incorporat(?:ed|ion) (?:by|herein)|this (?:report|form 6-k)|(?:the )?information (?:contained|in|furnished)|explanatory note|other information$)/i;
const CORPORATE_COVER = /\b(?:registration statement|incorporated by reference|duly caused this report|deemed (?:to be )?["“]?filed|check mark|file number|file no\b)/i;

/** Regular paperwork. It says nothing about the business, and some companies send it every day. */
const ROUTINE =
  /\b(?:to discuss|buy-?backs?|repurchases?|treasury (?:shares|stock)|purchased for cancellation|transactions? in (?:own|treasury) (?:shares|securities)|(?:purchase|repurchase|buy-?back|cancellation|acquisition|disposal) of (?:its )?own (?:ordinary )?(?:shares|securities)|own share purchase|share (?:re)?purchase transactions?|share (?:buy-?back|repurchase) program(?:me)? (?:transactions?|update|status|weekly|progress|\w+ update)|weekly (?:report|update)|daily (?:share )?(?:buy-?back|repurchase)|total voting rights|voting rights and capital|director(?:'s|s'|\/| )?(?:s)?(?:\/| and )?\s?(?:PDMR|dealing|shareholding|declaration)|\bPDMRs?\b|person(?:s)? (?:discharging|closely)|managerial responsibilities|managers['’]? transactions?|major (?:share)?holdings?|holdings? in (?:the )?company|block listing|next day disclosure|monthly return|grant of (?:awards|options|share|restricted)|equity issuer|publication of (?:a |the |final |base |supplementa?r?y? )*(?:prospectus|terms|pricing|offering|circular|notice|documents?)|final terms|pricing supplement|notice (?:of|to|regarding|for)\b.{0,60}(?:meeting|redemption|holders)|(?:annual|extraordinary|general|special|ordinary)(?: (?:and|&) \w+)? (?:general |shareholders['’]? )?meeting|\bA?E?AGM\b|proxy|voting results|results? of (?:the )?(?:voting|poll|agm|annual)|resolutions? (?:passed|adopted|approved)|poll results|articles of association|bylaws|code of (?:conduct|ethics)|corporate governance|board (?:diversity|charter|committee)|director['’]?s?['’]? interests?|date of (?:the )?board|amended and restated|to (?:release|report|announce|host|publish)\b.{0,60}(?:results|earnings)|conference call|webcast|record date|euro equivalent|form of|calendar of|financial calendar|investor (?:presentation|day)|presentation (?:to|for)|slides?\b|sustainability|modern slavery|gender pay|tax (?:strategy|contribution)|conflict minerals|change of (?:registered )?(?:address|office|name of (?:the )?(?:registrar|depositary))|consent of|certification of|xbrl|interactive data|ISIN|underwriting agreement|indenture|legal opinion|opinion of|statement of (?:capital|changes)|issued (?:share )?capital|(?:reference|exchange) rate|material change report|early closing|holiday|notification of (?:major|transactions?|dealing|availability)|availability of|filing of (?:the )?(?:annual|form)|annual report on form|dual listing|dealing day|stabili[sz]ation|coupon|interest (?:payment|rate) (?:notice|determination))\b/i;

/** In order of weight. The first that fits the headline decides. */
const KINDS: [NoteKind, RegExp][] = [
  ['bankruptcy', /\b(?:bankruptcy|insolvency|chapter 11|creditor protection|judicial recovery|administration order|CCAA)\b/i],
  // Regions and segments are "restated" whenever a company draws its map anew. Only earlier accounts are a warning.
  ['restated', /\b(?:non-reliance|can(?:not| no longer) be relied|restate(?:s|ment of)? (?:its |the |certain )?(?:previous|prior|earlier|consolidated|audited|financial statements|accounts)|(?:to be |will be )restated)/i],
  ['delisting', /\b(?:(?:minimum bid|listing) (?:price )?(?:requirement|deficiency)|delisting (?:notice|determination)|non-?compliance with|notice (?:from|of) (?:nasdaq|nyse|deficiency)|trading suspension|suspension of trading)\b/i],
  ['auditor', /\b(?:(?:change|replacement|resignation|dismissal) (?:of|in|to) (?:the |its )?(?:independent |external |certifying |registered )*(?:auditor|accountant)s?|appoint\w* .{0,40}(?:auditor|accounting firm))\b/i],
  ['debt', /\b(?:event of default|covenant (?:breach|waiver)|debt (?:restructuring|standstill)|defaults? on)\b/i],
  ['impairment', /\b(?:impairment|write-?(?:down|off))s?\b/i],
  ['share_sale', /\b(?:(?:pricing|launch|announce\w*|proposed|closing|completion) (?:of )?(?:an? |its |the )?(?:upsized |underwritten |registered |public |follow-on |secondary |direct |concurrent |primary |US\$?[\d.]+ ?\w+ )*(?:offering|placement|placing)(?: of (?:american|ordinary|common|class|new|shares|ads))?|rights issue|at-the-market (?:offering|program))\b/i],
  ['merger', /\b(?:(?:agree(?:s|d|ment)?|offer|proposal|bid) .{0,40}(?:to (?:acquire|be acquired|merge|combine)|merger|takeover|combination)|merger agreement|to acquire|acquires?|acquisition of|takeover|tender offer|definitive agreement)\b/i],
  ['deal', /\b(?:complet(?:es?|ed|ion)|clos(?:es?|ed|ing)) (?:of |the |its )*.{0,50}(?:acquisition|sale|disposal|divest\w*|merger|spin-?off|transaction)\b|\b(?:divest\w*|disposal of|sale of|to sell|sells|spin-?off|demerger|separate listing)\b/i],
  ['leadership', /\b(?:(?:chief (?:executive|financial|operating)(?: officer)?|CEO|CFO|COO|president|chair(?:man|woman|person)?)\b.{0,80}\b(?:appoint\w*|succe\w+|retire\w*|resign\w*|step\w* down|leav\w*|transition|nominat\w*|depart\w*|change)|(?:appoint\w*|succe\w+|retire\w*|resign\w*|names?|nominat\w*|depart\w*|change) .{0,80}\b(?:chief (?:executive|financial|operating)(?: officer)?|CEO|CFO|COO|president|chair(?:man|woman|person)?))\b/i],
  ['board', /\b(?:(?:board|director)s?\b.{0,40}\b(?:change|appoint\w*|resign\w*|retire\w*|step\w* down|nominat\w*)|(?:change|appoint\w*|resign\w*|retire\w*|nominat\w*).{0,60}\b(?:board|directors?|director))\b/i],
  ['layoffs', /\b(?:restructuring|redundanc\w+|job cuts|layoffs?|workforce reduction|cost[- ](?:cutting|reduction|savings?) (?:plan|program(?:me)?))\b/i],
  ['outlook', /\b(?:(?:revis\w+|rais\w+|lower\w*|cuts?|upgrad\w+|downgrad\w+|updat\w+|withdraw\w*|narrow\w*) .{0,60}(?:forecast|guidance|outlook|earnings targets?)|profit warning|projects .{0,60}(?:growth|sales))\b/i],
  ['results', /\b(?:(?:first|second|third|fourth|1st|2nd|3rd|4th|half|full|interim|nine|six|three|twelve|annual|quarterly|semi-?annual|year(?:ly|-end)?|Q[1-4]|[1-4]Q|H[12]|[12]H|FY)\b.{0,70}\b(?:results?|earnings|report|statements?|figures|profit|revenues?|sales|net income|trading statement|trading update)|(?:results?|earnings|revenues?|sales|net income|profit|financial statements?|interim report)\b.{0,70}\b(?:quarter|half|year|months|interim|Q[1-4]|[1-4]Q|H[12]|FY|20\d\d)|(?:results|earnings) (?:release|announcement)|reports? .{0,30}(?:results|earnings)|trading (?:statement|update)|monthly (?:revenue|sales)|revenue report)\b/i],
  ['dividend', /\b(?:dividends?(?! forecast)|distribution (?:to|per)|interest on (?:capital|equity)|return of capital)\b/i],
];

/** The same words about something else: a loan instead of shares, a machine instead of a company. */
const NOT_THIS: Partial<Record<NoteKind, RegExp>> = {
  share_sale: /\b(?:notes?|bonds?|debentures?|debt|(?:capital|tier \d) securities)\b/i,
  impairment: /\b(?:contingent capital|capital securities|offset by|driven by)\b/i,
  merger:
    /\b(?:machinery|equipment|facilities|right-of-use|spectrum|(?:gold|silver|metals?|royalty)[\w ]{0,20} streams?|exploration block|ring-fence|field|takeover code|acquisition of (?:\w+ )?shares$)|tender offer(?!.*\b(?:acquire|shares|Inc|Co|Corp|Corporation|Ltd|AG|SE|S\.A)\b)|tender offer.*\b(?:notes|securities|bonds|debentures)\b(?! code)/i,
  deal: /\b(?:vesting|awards?)\b/i,
};
/** A row of a table: figures with the losses in brackets. */
const TABLE_ROW = /\(\d[\d,.]+\)/;

/** What a headline is about. Undefined when it leaves that open. */
export const kindOf = (title: string): NoteKind | undefined =>
  TABLE_ROW.test(title) ? undefined : KINDS.find(([kind, pattern]) => pattern.test(title) && !NOT_THIS[kind]?.test(title))?.[0];

const DATELINE = /^.{0,80}?\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.? \d{1,2},? (?:20\d\d)?\W*[-–—:]+\s*/i;

const tidyTitle = (s: string) =>
  s
    .replace(/^(?:exhibits?|ex\.?)\s*(?:no\.?\s*)?\d{1,2}(?:\.\d{1,2})?\s*[-–—:.)]*\s*/i, '')
    .replace(/^\(?\d{1,2}(?:\.\d{1,2})?(?:\)|\s*[-–—:.)]|\.?\s(?=[A-Z][a-z]))\s*/, '')
    .replace(/^(?:press release|news release|announcement|translation|english translation|stock exchange announcement|company announcement(?: no\.? ?\d+)?)(?: (?:dated|of|issued)[^:–—-]{0,40}|,? (?:entitled|titled|headed))?\s*[-–—:,]*\s*/i, '')
    .replace(/^["“'‘]+|["”'’]+$/g, '')
    .replace(/["”],? (?:press release )?dated .*$/i, '')
    .replace(/,? dated (?:as of )?(?:\w+ \d{1,2}, 20\d\d|\d{1,2} \w+ 20\d\d)\.?$/i, '')
    .trim();

/** Lines that could be a headline, in the order they appear. */
export function headlines(html: string, limit: number): string[] {
  const out: string[] = [];
  for (const [i, raw] of linesOf(html).entries()) {
    if (i > limit || out.length >= 12) break;
    // The first line can hold the name of the file, the form and then the title of the page.
    const line = raw.replace(/^.{0,40}?\S+\.html?\s+/i, '');
    if (COVER.test(line) || CORPORATE_COVER.test(line)) continue;
    const title = tidyTitle(line.replace(DATELINE, ''));
    if (title.length < 12 || title.split(' ').length < 3 || !/^[\p{Lu}\d€£$“"‘]/u.test(title) || COVER.test(title)) continue;
    out.push(title);
  }
  return out;
}

interface Part {
  type: string;
  html: string;
}

/** The complete submission holds the cover first and then what is attached to it. */
export function partsOf(submission: string): Part[] {
  return submission.split(/<DOCUMENT>/i).slice(1).map((doc) => ({
    type: doc.match(/<TYPE>([^\s<]+)/i)?.[1] ?? '',
    html: doc.slice(Math.max(0, doc.search(/<TEXT>/i))).replace(/^<TEXT>/i, ''),
  }));
}

/** Results of a drug trial or a vote are not the results of a company. */
const OTHER_RESULTS = /\b(?:phase|trials?|study|studies|patients?|topline|clinical|approv\w+|fitch|moody|rating|newspapers?|employs|website|supplementary)\b/i;
/** A sentence can mention anything. It counts when it says that the company announces something, early on. */
const isAnnouncement = (t: string) => /\b(?:announce[sd]?|reports|declared?|declares|furnished|published)\b/i.test(t.slice(0, 190)) && !/^(?:such|this|these|that|the (?:number|issuer|decision|approval))\b/i.test(t);

const isHeadline = (t: string) => t.length <= 210 && !/[.;:]$/.test(t) && !/^(?:on|the company|please|attached|such|this|these|see|we) /i.test(t);

/** What a foreign company published, in the words of its own headline. Null for paperwork, or when the headline leaves it open. */
export function readSixK(submission: string): { kind: NoteKind; says: string } | null {
  const [cover, ...attached] = partsOf(submission);
  if (!cover) return null;
  const release = attached.filter((p) => /^EX-(?:99|1(?:\.|$))/i.test(p.type)).slice(0, 2);
  const lists = [headlines(cover.html, 60), ...release.map((p) => headlines(p.html, 14))];
  let found: { kind: NoteKind; says: string } | null = null;
  for (const [i, list] of lists.entries()) {
    for (const title of list) {
      if (title.length > 260) continue;
      if (ROUTINE.test(title)) {
        // The cover names the subject. Once that is paperwork, nothing attached to it can be news.
        if (i === 0 && !found && isHeadline(title)) return null;
        continue;
      }
      const kind = kindOf(title);
      if (!kind || (found && kind !== found.kind) || ((kind === 'results' || kind === 'outlook') && OTHER_RESULTS.test(title))) continue;
      if (isHeadline(title)) return { kind, says: title };
      if (isAnnouncement(title)) found ??= { kind, says: title };
    }
  }
  return found;
}
