import { readSixK } from '@/engine/foreign-notes';
import type { RecentSubmissions } from '@/engine/form4-ingestor';
import { secFetch } from '@/engine/sec-universe';
import { stripHtml } from '@/lib/html';

/**
 * What a company told the SEC between its reports. Large events have to be filed within days on a form
 * 8-K, under a numbered heading that says what happened, so nothing here is a guess about the subject.
 */
export type NoteKind =
  | 'bankruptcy'
  | 'restated'
  | 'debt'
  | 'late'
  | 'delisting'
  | 'auditor'
  | 'share_sale'
  | 'private_sale'
  | 'impairment'
  | 'merger'
  | 'control'
  | 'layoffs'
  | 'leadership'
  | 'board'
  | 'deal'
  | 'big_holder'
  | 'dividend'
  | 'outlook'
  | 'results';

export interface FilingNote {
  /** Accession number and kind: one filing can report several things. */
  id: string;
  kind: NoteKind;
  /** YYYY-MM-DD */
  filedAt: string;
  form: string;
  url: string;
  /** The company's own first sentence about it. Null when the filing only points to an attachment. */
  says: string | null;
  /** What is being sold, for a share sale: "$160 million" or "47.4 million shares". */
  amount?: string;
}

/** The kinds that a careful owner would want to hear about the same day. */
export const WARNING_KINDS: ReadonlySet<NoteKind> = new Set([
  'bankruptcy',
  'restated',
  'debt',
  'late',
  'delisting',
  'auditor',
  'share_sale',
  'private_sale',
  'impairment',
]);

/** In order of weight. A filing with several headings leads with the first of these. */
const ITEMS: [string, NoteKind][] = [
  ['1.03', 'bankruptcy'],
  ['4.02', 'restated'],
  ['2.04', 'debt'],
  ['3.01', 'delisting'],
  ['4.01', 'auditor'],
  ['3.02', 'private_sale'],
  ['2.06', 'impairment'],
  ['1.01', 'merger'],
  ['5.01', 'control'],
  ['2.05', 'layoffs'],
  ['5.02', 'leadership'],
  ['2.01', 'deal'],
  ['2.02', 'results'],
];

export interface FilingRow {
  form: string;
  filedAt: string;
  accession: string;
  url: string;
  items: string[];
}

const tidy = (s: string) =>
  s
    .replace(/[\u200b\u200e\u200f\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/([“(]) /g, '$1')
    .replace(/ ([”),.;:])/g, '$1')
    .trim();

/** The filings of the past year that could hold something an owner should know. */
export function notableFilings(cik: string, recent: RecentSubmissions, since: string): FilingRow[] {
  return (recent.form ?? []).flatMap((form, i) => {
    const filedAt = String(recent.filingDate?.[i] ?? '');
    if (filedAt < since || !/^(8-K|6-K|NT (?:10-[KQ]|20-F)|424B[45]|SC(HEDULE)? 13D)$/.test(form)) return [];
    const accession = String(recent.accessionNumber?.[i] ?? '');
    const document = String(recent.primaryDocument?.[i] ?? '');
    const items = String(recent.items?.[i] ?? '').split(',').filter(Boolean);
    if (form === '8-K' && !ITEMS.some(([item]) => items.includes(item))) return [];
    return [
      { form, filedAt, accession, items, url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, '')}/${document}` },
    ];
  });
}

/** Everything under one numbered heading of an 8-K, without the heading itself. */
export function itemText(text: string, item: string): string {
  const heading = /item\s*(\d\.\d\d)\.?/gi;
  const marks = [...text.matchAll(heading)];
  // A heading is followed by its official title. A mention inside a sentence is not.
  const starts = marks.filter((m) => /^[\s.:\-–—]*[A-Z]/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 6)));
  const at = starts.findIndex((m) => m[1] === item);
  if (at < 0) return '';
  const from = starts[at].index + starts[at][0].length;
  const next = starts.slice(at + 1).find((m) => m[1] !== item);
  const body = text.slice(from, Math.min(next?.index ?? Infinity, from + 6000)).replace(/\b(SIGNATURES?)\b[\s\S]*$/, '');
  return tidy(withoutTitle(body, item));
}

/** The official title of each heading ends with one of these words. */
const TITLE_END: Record<string, RegExp> = {
  '1.01': /material\s+definitive\s+agreement/i,
  '1.03': /bankruptcy\s+or\s+receivership/i,
  '2.01': /disposition\s+of\s+assets/i,
  '2.02': /financial\s+condition/i,
  '2.04': /off-balance\s+sheet\s+arrangement/i,
  '2.05': /disposal\s+activities/i,
  '2.06': /material\s+impairments?/i,
  '3.01': /transfer\s+of\s+listing/i,
  '3.02': /sales?\s+of\s+(equity\s+)?securities/i,
  '4.01': /certifying\s+accountants?/i,
  '4.02': /completed\s+interim\s+review/i,
  '5.01': /control\s+of\s+registrant/i,
  '5.02': /(arrangements\s+of\s+certain\s+officers|appointment\s+of\s+(certain|principal)\s+officers|election\s+of\s+directors)/gi,
};

function withoutTitle(body: string, item: string): string {
  const head = body.slice(0, 330);
  const end = TITLE_END[item];
  if (!end) return body;
  const all = [...head.matchAll(new RegExp(end.source, 'gi'))];
  const last = all.at(-1);
  return last ? body.slice(last.index + last[0].length).replace(/^[\s.:;*\-–—]+/, '') : body;
}

const ABBREVIATION = /(?:\b(?:Inc|Corp|Co|Ltd|Bros|L\.?L\.?C|L\.?P|N\.?A|S\.?A|S\.p\.A|U\.S|No|Nos|Mr|Ms|Mrs|Dr|Jr|Sr|St|vs|v|p\.m|a\.m|D\.C|Sec|et al)|\b[A-Z])\.$/;

/** Splits on full stops that end a sentence, not the ones in "Inc." or "U.S.". */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?][”"’)]?\s+(?=[“"(]?[A-Z0-9])/g)) {
    const end = m.index + m[0].trimEnd().length;
    const piece = text.slice(start, end).trim();
    if (ABBREVIATION.test(piece.replace(/[”"’)]$/, ''))) continue;
    if (piece) out.push(piece);
    start = m.index + m[0].length;
  }
  const rest = text.slice(start).trim();
  return rest ? [...out, rest] : out;
}

const DEFINED_TERM = /\s*\((?:(?:collectively|together|each|as amended|individually|such)[^)“"]*)?,?\s*(?:(?:the|this|an?|our|or|and|we|us|as)[\s,]*)*[“"][^)]{1,160}\)/gi;
const POINTER = /incorporated\s+(?:herein\s+|into\s+this\s+[^.]{0,30})?by\s+reference|(?:information|disclosure)s?\s+(?:set forth|contained|provided|appearing|in|under)/i;
/** Sub-headings run into the sentence below them once the layout is gone. */
const SUBHEADING =
  /^(?:Dismissal|Entry|Notice|Resignation|Appointment|Triggering|Voluntary|Agreement|Closing|Transaction|Departure|Election|Retirement|Engagement|Change)s?\b[^.]{0,220}?\s(?=(?:On (?:and )?(?:January|February|March|April|May|June|July|August|September|October|November|December|the)|Effective|As of|The (?:Audit Committee|Board|Company))\b)/;
/** Any other title in front of a dated sentence: "Executive Transitions On April 7, 2026, ...". */
const TITLE_WORD = "(?:[A-Z][\\w’'&.-]*|of|and|or|the|to|for|in|with|by|an?|[-–—])";
export const GLUED_TITLE = new RegExp(
  `^(?:${TITLE_WORD}\\s+){1,18}(?=On (?:and effective\\b|(?:January|February|March|April|May|June|July|August|September|October|November|December) \\d))`
);
const ONE_TITLE_WORD = /^(?:[A-Z][\w’'&.–—-]*|of|and|or|the|to|for|in|with|by|an?|[-–—])$/;
/** Word by word: one pattern for the whole line takes forever on a long signature block. */
const isOnlyATitle = (s: string) => s.trim().split(/\s+/).every((word) => ONE_TITLE_WORD.test(word));
/** "(d) and (e) On May 1, ..." answers several parts of one heading at once. */
export const LIST_MARKS = /^(?:(?:,|and|&)?\s*\(?[a-e]\)[\s,.:]*)+/i;
const MAX_SAYS = 300;

/** Cut between words, never inside a number. */
export function shorten(text: string, max = MAX_SAYS): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:\-–—(“]+$/, '').trimEnd()}…`;
}

/** The first sentence that says something, without the lawyers' bracketed definitions. */
export function firstStatement(text: string, wanted?: RegExp, unwanted?: RegExp): string | null {
  const list = sentences(tidy(tidy(text).replace(DEFINED_TERM, '')))
    .map((s) => s.replace(LIST_MARKS, '').replace(SUBHEADING, '').replace(GLUED_TITLE, '').replace(/(?<!\.)\.\.$/, '.').replace(/^As previously (?:disclosed|announced|reported)[^,]{0,140}, /i, (m) => (m.length < 160 ? '' : m)))
    .map((s) => s[0]?.toUpperCase() + s.slice(1))
    .filter((s) => s.length > 40 && !/^\d/.test(s) && !isOnlyATitle(s) && !unwanted?.test(s) && !POINTER.test(s) && !/forward-looking statements?/i.test(s));
  const best = (wanted && list.slice(0, 12).find((s) => wanted.test(s))) || list[0];
  return best ? shorten(best) : null;
}

const LEAVING = /\b(resign(?:s|ed|ation)?|retir(?:e|es|ed|ing|ement)|step(?:s|ped|ping)? down|depart(?:s|ed|ing|ure)?|terminat(?:ed|ion) (?:of|the employment|his|her)|ceas(?:e|ed) to serve|no longer serve|removed|succeed(?:s|ed|ing)?|separat(?:e|ed|ion))\b/i;
const JOINING = /\b(appoint(?:s|ed|ment)?|named|promot(?:ed|ion)|hired|elected)\b/i;
const OFFICER = /\b(chief (?:executive|financial|operating|accounting|legal|technology|commercial|medical|scientific|investment|revenue) officer|CEO|CFO|COO|president|principal (?:financial|accounting|executive) officer|general counsel)\b/i;

function classifyLeadership(text: string): NoteKind | null {
  const early = sentences(text).slice(0, 14).filter((s) => LEAVING.test(s) || JOINING.test(s));
  if (early.some((s) => OFFICER.test(s))) return 'leadership';
  return early.some((s) => /\bdirector|\bboard\b/i.test(s)) ? 'board' : null;
}

const DELISTING = /not in compliance|non-?compliance|deficien|suspend(?:ed)? trading|fail(?:ed|ure)? to (?:meet|satisfy|comply|maintain|timely|regain)|below (?:the )?\$1/i;
const DEBT_TROUBLE = /grace period|event of default|elected not to (?:make|pay)|did not (?:make|pay)|failure to pay|accelerat(?:e|ed|ion)|fundamental change/i;

/** "Nasdaq confirmed that the company has regained compliance" is the end of a problem, unless it is still an if. */
const isBackInLine = (body: string) =>
  sentences(body).some(
    (s) =>
      /\b(?:has|have|had) (?:now |since |therefore |again )?(?:regained|returned to) compliance\b/i.test(s) &&
      /\b(?:nasdaq|nyse|exchange|staff|letter|notice|confirm\w*|notif\w*)\b/i.test(s) &&
      !/\b(?:if|until|unless|once|whether|would|believes?)\b/i.test(s)
  );

/** What one heading of an 8-K amounts to, or null when it turns out to be routine. */
function readItem(text: string, item: string, kind: NoteKind): Pick<FilingNote, 'kind' | 'says'> | null {
  let body = itemText(text, item);
  // "The information in Item 1.01 is incorporated by reference": go and read that one.
  const pointsTo = POINTER.test(body.slice(0, 400)) ? body.slice(0, 500).match(/items?\s+(\d\.\d\d)/i)?.[1] : undefined;
  if (pointsTo && pointsTo !== item) body = `${body} ${itemText(text, pointsTo)}`;
  if (kind === 'results') return { kind, says: null };
  if (kind === 'leadership') {
    const change = classifyLeadership(body);
    if (!change) return null;
    const wanted = change === 'leadership' ? new RegExp(`(?=.*(?:${LEAVING.source}|${JOINING.source}))(?=.*${OFFICER.source})`, 'i') : new RegExp(`${LEAVING.source}|${JOINING.source}`, 'i');
    return { kind: change, says: firstStatement(body, wanted) };
  }
  if (kind === 'merger') {
    // A new agreement, not one of the many papers signed when a merger closes.
    const signed = /entered into (?:an?|the)[^.]{0,60}(?:agreement and plan of merger|merger agreement)/i;
    const says = firstStatement(body, signed);
    return says && signed.test(body.slice(0, 1500)) ? { kind, says } : null;
  }
  if (kind === 'delisting') return DELISTING.test(body) && !isBackInLine(body) ? { kind, says: firstStatement(body, DELISTING) } : null;
  if (kind === 'debt') return DEBT_TROUBLE.test(body) ? { kind, says: firstStatement(body, DEBT_TROUBLE) } : null;
  if (kind === 'private_sale') {
    const legal = /exempt|section 4\(a\)|registered under|in reliance|private placement was conducted/i;
    return { kind, says: firstStatement(body, /\b(?:issued?|sell|sold|sale|issuance)\b.*\b(?:shares|stock|notes|warrants|units)\b/i, legal) };
  }
  return { kind, says: firstStatement(body) };
}

const COUNT = (raw: string) => {
  const n = Number(raw.replace(/[$,]/g, ''));
  return n >= 1e9 ? `${+(n / 1e9).toFixed(1)} billion` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)} million` : n.toLocaleString('en-US');
};

/** New shares or something else? The cover of a prospectus supplement names what is on offer. */
export function readOffering(text: string): Pick<FilingNote, 'kind' | 'says' | 'amount'> | null {
  const cover = tidy(text).slice(0, 3500);
  const start = cover.search(/prospectus/i);
  const top = cover.slice(Math.max(start, 0), Math.max(start, 0) + 900);
  if (/\b(notes|debentures|bonds)\b/i.test(top.slice(0, 500)) || /subscription rights/i.test(top.slice(0, 400))) return null;
  if (!/(common stock|common shares|ordinary shares|class [ab] shares|american depositary shares)/i.test(top)) return null;
  // With a first listing there was no owner yet whose part could shrink.
  if (/initial public offering price|no public market for our/i.test(cover)) return null;
  // When holders sell their own shares the company gets nothing, and the cover often says so with "by us".
  // With a page number behind it, it is a line of the table of contents, there whether or not any holder sells.
  const holdersSell = /selling (?:stock|share|security)holders?\b(?!\W*(?:S-)?\d{1,3}\b)/i.test(cover);
  const isOurs =
    /\bwe are (?:offering|selling)\b/i.test(cover) ||
    sentences(cover.replace(/no par value/gi, '')).some((s) => /\bby us\b/i.test(s) && !/\b(?:no|not|none|any)\b/i.test(s));
  if (holdersSell && !isOurs) return null;
  const dollars = top.match(/\$\s?(\d{1,3}(?:,\d{3}){1,})(?!\.\d)/);
  const shares = top.match(/\b(\d{1,3}(?:,\d{3}){1,})\s+(?:class [ab]\s+)?(?:common |ordinary |american depositary )?shares/i);
  // The number on top is for everyone together. Only the company's own part is new shares.
  const own = cover.match(/\bwe are (?:offering|selling) (?:up to )?(?:an aggregate of )?(\d{1,3}(?:,\d{3})+)\b/i);
  const amount = holdersSell ? (own ? `${COUNT(own[1])} shares` : undefined) : dollars ? `$${COUNT(dollars[1])}` : shares ? `${COUNT(shares[1])} shares` : undefined;
  const overTime = /at[- ]the[- ]market|from time to time/i.test(cover);
  return {
    kind: 'share_sale',
    amount,
    says: overTime
      ? 'The company can sell these shares bit by bit at the market price, whenever it chooses.'
      : `The company is selling these shares in one offering.${holdersSell ? ' Some of its shareholders sell theirs in the same offering.' : ''}`,
  };
}

export function readLate(text: string): string | null {
  const story = tidy(text).split(/PART\s+III\s*[-–—:.]*\s*NARRATIVE/i)[1] ?? '';
  const body = story.replace(/^.{0,260}?could not be filed within the prescribed time period\.?/i, '').split(/PART\s+IV/i)[0];
  return firstStatement(body.replace(/\(Attach extra sheets if needed\.?\)/i, ''), /\b(unable|additional time|delay|require|complete)/i);
}

/** An activist or a founder has to file this above 5%. A company also files it about others. */
function readHolder(text: string, cik: string): string | null | undefined {
  const issuer = text.match(/<(?:\w+:)?issuerCIK>\s*0*(\d+)\s*</i)?.[1];
  if (issuer !== String(Number(cik))) return undefined;
  // A group lists each member. The one with the most votes is the one that matters.
  const names = [...text.matchAll(/<(?:\w+:)?reportingPersonName>\s*([^<]+?)\s*</gi)].map((m) => m[1]);
  const shares = [...text.matchAll(/<(?:\w+:)?percentOfClass>\s*([\d.]+)/gi)].map((m) => Number(m[1]));
  const share = Math.max(0, ...shares);
  const name = names[shares.length === names.length ? shares.indexOf(share) : 0];
  if (!name) return null;
  if (shares.length && share < 4.5) return undefined;
  const who = name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Lp|Llc|Lllp|Plc|Sa|Ii|Iii)\b/g, (w) => w.toUpperCase()) : name;
  return `${who} reports holding${share > 0 ? ` ${share}%` : ' more than 5%'} of the shares and may seek a say in how the company is run.`;
}

/** Pure reader of one filing. An empty list means there was nothing an owner needs. */
export function readFiling(row: FilingRow, cik: string, raw: string): FilingNote[] {
  const base = { filedAt: row.filedAt, form: row.form, url: row.url };
  const note = (found: Pick<FilingNote, 'kind' | 'says' | 'amount'>): FilingNote => ({ id: `${row.accession}:${found.kind}`, ...base, ...found });
  if (/13D$/.test(row.form)) {
    const says = readHolder(raw, cik);
    return says === undefined ? [] : [note({ kind: 'big_holder', says })];
  }
  if (row.form === '6-K') {
    const news = readSixK(raw);
    return news ? [note({ ...news, says: shorten(tidy(news.says)) })] : [];
  }
  const text = tidy(stripHtml(raw.replace(/<(ix:header|head|script|style)\b[\s\S]*?<\/\1>/gi, ' ')));
  if (row.form.startsWith('NT')) return [note({ kind: 'late', says: readLate(text) })];
  if (row.form.startsWith('424')) {
    const offering = readOffering(text);
    return offering?.amount ? [note(offering)] : [];
  }
  const found = ITEMS.filter(([item]) => row.items.includes(item)).flatMap(([item, kind]) => readItem(text, item, kind) ?? []);
  // Issuing shares to pay for a merger is one event, not two, and so is a sale that ends a listing.
  const kinds = new Set(found.map((f) => f.kind));
  return found.filter((f) => !(f.kind === 'private_sale' && (kinds.has('merger') || kinds.has('bankruptcy')))).map(note);
}

/** Structured forms are read without their style sheet. A foreign notice is read with what is attached to it. */
const documentOf = (row: FilingRow) =>
  row.form === '6-K' ? row.url.replace(/[^/]*$/, `${row.accession}.txt`) : row.url.replace(/\/xsl[^/]+\//, '/');

/** A prospectus can run to ten megabytes, and everything needed is on its cover. */
const MAX_BYTES = 400_000;

async function readStart(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return res.text();
  const decoder = new TextDecoder();
  let text = '';
  while (text.length < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text;
}

export interface FilingNotes {
  notes: FilingNote[];
  /** Every filing already opened, so that the next run only reads new ones. */
  read: string[];
  /** Filings that should have been opened and could not be, or were left for later. */
  unread?: number;
}

/** 'none' when the company files none of the notices we read, as funds do. 'part' when some could not be opened. */
export type NoticeGap = 'none' | 'part' | null;
export function noticeGap(f: FilingNotes | undefined): NoticeGap {
  if (!f || (!f.read.length && !f.unread)) return 'none';
  return f.unread ? 'part' : null;
}

/** Foreign companies choose for themselves what they report between their annual reports. */
export const isForeign = (latestReport: string | undefined) => /^(?:20-F|40-F|6-K)/.test(latestReport ?? '');

export const NOTE_DAYS = 370;

/** A share sale is filed once with a proposed size and again with the final one. The last one counts. */
const SAME_SALE_DAYS = 7;
export function dropRepeats(notes: FilingNote[]): FilingNote[] {
  const sales = notes.filter((n) => n.kind === 'share_sale');
  const replaced = new Set(
    sales
      .filter((n) =>
        sales.some((later) => {
          const gap = Date.parse(later.filedAt) - Date.parse(n.filedAt);
          return later !== n && gap <= SAME_SALE_DAYS * 86_400_000 && (gap > 0 || (gap === 0 && later.id > n.id));
        })
      )
      .map((n) => n.id)
  );
  return notes.filter((n) => !replaced.has(n.id));
}

/**
 * Opens the filings that have not been read yet, newest first. One that cannot be loaded is left out
 * of `read`, so the next run tries it again.
 */
export async function fetchFilingNotes(
  cik: string,
  recent: RecentSubmissions,
  now: string,
  known: FilingNotes = { notes: [], read: [] },
  limit = Infinity,
  onFail?: () => void
): Promise<FilingNotes> {
  const since = new Date(Date.parse(now) - NOTE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const rows = notableFilings(cik, recent, since);
  const done = new Set(known.read);
  const fresh: FilingNote[] = [];
  const read: string[] = [];
  let opened = 0;
  await Promise.all(
    rows
      .filter((r) => !done.has(r.accession))
      .map(async (row) => {
        // Announced results point to a press release, so there is nothing to open.
        if (row.form === '8-K' && !row.items.some((i) => i !== '2.02' && ITEMS.some(([item]) => item === i))) {
          fresh.push({ id: `${row.accession}:results`, kind: 'results', filedAt: row.filedAt, form: row.form, url: row.url, says: null });
          read.push(row.accession);
          return;
        }
        if (opened >= limit) return;
        opened += 1;
        try {
          const res = await secFetch(documentOf(row)).catch(() => null);
          if (!res?.ok) return res?.status === 404 ? undefined : onFail?.();
          fresh.push(...readFiling(row, cik, await readStart(res)));
          read.push(row.accession);
        } catch {
          // Tried again on the next run.
        }
      })
  );
  const recentIds = new Set(rows.map((r) => r.accession));
  const unread = rows.filter((r) => !done.has(r.accession)).length - read.length;
  return {
    ...(unread > 0 && { unread }),
    notes: [...fresh, ...known.notes.filter((n) => n.filedAt >= since)].sort((a, b) => b.filedAt.localeCompare(a.filedAt) || a.id.localeCompare(b.id)),
    read: [...read, ...known.read.filter((id) => recentIds.has(id))],
  };
}
