import { sentences, shorten } from '@/engine/filing-notes';
import { linesOf } from '@/engine/foreign-notes';
import type { RecentSubmissions } from '@/engine/form4-ingestor';
import { secFetch } from '@/engine/sec-universe';

/**
 * Every annual report lists what could go wrong. Most of it is copied from the year before, so what was
 * added, dropped or reworded is where a company tells its owners something new. Nothing here is judged:
 * both versions are shown in the company's own words.
 */
export interface Rewording {
  was: string;
  now: string;
  /** The old text said it could happen, the new one says it did. */
  happened?: true;
}

export interface RiskChange {
  now: { filed: string; url: string };
  before: { filed: string; url: string };
  /** How much of the section is new, in percent of its words. */
  newPct: number;
  added: string[];
  dropped: string[];
  reworded: Rewording[];
  /** How many there were before the lists above were cut to the longest. */
  counts: { added: number; dropped: number; reworded: number };
}

/** By ticker. Null when we looked and found no two reports to compare. */
export interface RiskRecord {
  /** The annual report this was read from. */
  id: string;
  change: RiskChange | null;
}

/** Without spaces, because some files break a heading in the middle of a word. */
const squeezed = (line: string) => (line.length > 140 ? '' : line.replace(/\s+/g, '').toLowerCase());
const HEADING = /^(?:parti.{0,3})?item1a[.:\-–—]*(?:$|(?:summaryof)?riskfactors)/;
const BUSINESS = /^(?:parti.{0,3})?item1[.:\-–—]*(?:$|business(?:$|\())/;
const NEXT = /^item(?:1b|1c|2)[.:\-–—]*(?:unresolved|cybersecurity|properties|$)/;
const FURNITURE = /^(?:\W*|\d{1,3}|table of contents|(?:back to )?(?:table of )?contents|(?:20\d\d )?(?:annual report|form 10-k).{0,30}|.{0,40}form 10-k.{0,12}|risk factors(?: \(continued\))?|item 1a.{0,40}|part i)$/i;

/** Item 1A paragraph by paragraph. The table of contents names it too, so the longest stretch is the real one. */
export function riskSection(html: string): string[] {
  const lines = linesOf(html);
  const heads = lines.map(squeezed);
  let best: string[] = [];
  lines.forEach((_, i) => {
    if (!HEADING.test(heads[i])) return;
    const end = heads.findIndex((l, j) => j > i && lines[j].length < 90 && NEXT.test(l));
    const part = lines.slice(i + 1, end < 0 ? undefined : end);
    // Another item in between means that this heading was only a mention.
    if (end > 0 && part.length > best.length && !heads.slice(i + 1, end).some((l) => BUSINESS.test(l))) best = part;
  });
  // Some files break every line where the page does. Nothing can be compared paragraph by paragraph then.
  if (best.filter((l) => l.length < 80).length > best.length * 0.8) return [];
  const seen = new Map<string, number>();
  for (const l of best) seen.set(l, (seen.get(l) ?? 0) + 1);
  const out: string[] = [];
  for (const raw of best) {
    // Page numbers and running heads, which can fall in the middle of a sentence.
    if (FURNITURE.test(raw) || (raw.length < 80 && seen.get(raw)! >= 3)) continue;
    const line = raw.replace(/^[•●▪◦·–—*-]\s*/, '');
    const last = out.at(-1);
    if (last && /[a-z,;-]$/.test(last) && /^[a-z(]/.test(line) && last.length > 60) out[out.length - 1] = `${last} ${line}`;
    else out.push(line);
  }
  return out;
}

const RUN = 4;
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9%$.]+/g, ' ').replace(/\.(?=\s|$)/g, '').trim().split(' ').filter(Boolean);
function runs(s: string): string[] {
  const w = words(s);
  return w.length < RUN ? [w.join(' ')] : Array.from({ length: w.length - RUN + 1 }, (_, i) => w.slice(i, i + RUN).join(' '));
}
/** The share of a text whose words already stood somewhere else in that order. */
function known(s: string, elsewhere: ReadonlySet<string>): number {
  const all = runs(s);
  return all.filter((r) => elsewhere.has(r)).length / all.length;
}

/** Below this almost nothing of a paragraph stood in the other report. */
const NEW = 0.18;
const MIN_LENGTH = 110;
const MAX_SHOWN = 380;
const cut = (s: string) => shorten(s, MAX_SHOWN);
const LISTED = { added: 5, dropped: 3, reworded: 4 };

/** Paragraphs that the other report does not have. Neighbours are one subject, so they count as one. */
function missing(paragraphs: string[], other: ReadonlySet<string>): string[] {
  const groups: string[][] = [];
  let open = false;
  for (const p of paragraphs) {
    // A short line between two new paragraphs is a heading or an item of a list, and does not end the subject.
    if (p.length < 60) continue;
    const isNew = known(p, other) < NEW;
    if (isNew && open) groups.at(-1)!.push(p);
    else if (isNew) groups.push([p]);
    open = isNew;
  }
  return groups
    .map((g) => g.map((p) => (/[.!?:;"”]$/.test(p) ? p : `${p}.`)).join(' '))
    .filter((g) => g.length >= MIN_LENGTH)
    .sort((a, b) => b.length - a.length);
}

const IRREGULAR: Record<string, string> = { had: 'have', led: 'lead', lost: 'lose', made: 'make', seen: 'see', given: 'give', become: 'become', begun: 'begin' };
/** "caused" and "cause" to the same stem. */
const stem = (verb: string) => (IRREGULAR[verb] ?? verb).replace(/(?:ed|e)$/, '').replace(/([a-z])\1$/, '$1');
const ADVERB = String.raw`(?:(?:in|from|at) (?:the )?(?:future|past|times?)(?: to time)?,? |[a-z]+ly,? |also |further |continue to |then |already |recently |be |and )*`;
const COULD = new RegExp(String.raw`\b(?:may|might|could|can|would),? ${ADVERB}([a-z]{3,})`, 'gi');
const DID = new RegExp(String.raw`(?<!\b(?:may|might|could|can|would|will|to|not) )\b(?:has|have),? ${ADVERB}(?:been )?${ADVERB}([a-z]{3,})`, 'gi');
/** "We have, and may again": the old sentence said it had happened before. */
const ALREADY = /\b(?:has|have),? (?:and|or|also|been|because|from time|in (?:the past|prior|recent)|previously|experienced|had|(?:[a-z]+ly )?(?:[a-z]+ed|made|led|held|seen|lost|taken|given|become|brought|grown)\b)|\b(?:was|were) (?:[a-z]+ly )?[a-z]+ed\b/i;
const NEGATED = /\b(?:no|not|none|neither|nor|never|without|cannot|if)\b[^.;]{0,90}$/i;

/** "Factors could include" and "factors have included" are the same sentence. */
const SAYS_NOTHING = new Set(['includ', 'rang']);

const verbs = (sentence: string, pattern: RegExp) =>
  [...sentence.matchAll(pattern)].flatMap((m) => {
    const verb = m[1].toLowerCase();
    return NEGATED.test(sentence.slice(0, m.index)) || SAYS_NOTHING.has(stem(verb)) ? [] : [stem(verb)];
  });

/** Whether a sentence reports the very thing that the old one said could happen: the same verb, first with "may" and then with "have". */
export function cameTrue(was: string, now: string): boolean {
  if (ALREADY.test(was)) return false;
  const could = new Set(verbs(was, COULD));
  return verbs(now, DID).some((v) => could.has(v));
}

/** Sentences that took the place of another in the same paragraph. */
function rewordings(now: string[], before: string[], inBefore: ReadonlySet<string>, inNow: ReadonlySet<string>): Rewording[] {
  const index = new Map<string, number[]>();
  before.forEach((p, i) => {
    for (const r of new Set(runs(p))) index.set(r, [...(index.get(r) ?? []), i]);
  });
  const out: (Rewording & { size: number })[] = [];
  for (const p of now) {
    if (p.length < 160) continue;
    const share = known(p, inBefore);
    if (share < 0.3 || share > 0.97) continue;
    const votes = new Map<number, number>();
    for (const r of new Set(runs(p))) for (const i of index.get(r) ?? []) votes.set(i, (votes.get(i) ?? 0) + 1);
    const best = [...votes].sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] < 8) continue;
    const fresh = sentences(p).filter((s) => s.length > 60 && known(s, inBefore) < 0.6);
    const gone = sentences(before[best[0]]).filter((s) => s.length > 60 && known(s, inNow) < 0.6);
    for (const s of fresh) {
      const mine = new Set(words(s));
      // The sentence it replaced shares its subject, so it shares its longer words.
      const long = (text: string) => [...new Set(words(text))].filter((w) => w.length > 4);
      const match = gone
        .map((g) => ({ g, same: long(g).filter((w) => mine.has(w)).length / Math.max(6, Math.min(long(g).length, long(s).length)) }))
        .sort((a, b) => b.same - a.same)[0];
      if (!match || match.same < 0.45) continue;
      gone.splice(gone.indexOf(match.g), 1);
      // Judged by what a reader gets to see, or the claim would stand there without its proof.
      const happened = cameTrue(cut(match.g), cut(s));
      out.push({ was: match.g, now: s, ...(happened && { happened: true as const }), size: s.length + (happened ? 1000 : 0) });
    }
  }
  return out.sort((a, b) => b.size - a.size).map(({ was, now: text, happened }) => ({ was, now: text, ...(happened && { happened }) }));
}

/** Null when either report has no section we can find, or when they are too different to be the same document. */
export function compareRisks(now: string[], before: string[]): Omit<RiskChange, 'now' | 'before'> | null {
  const size = (l: string[]) => l.reduce((n, p) => n + p.length, 0);
  if (size(now) < 4000 || size(before) < 4000) return null;
  const inBefore = new Set(before.flatMap(runs));
  const inNow = new Set(now.flatMap(runs));
  const all = now.flatMap(runs);
  const newPct = Math.round((all.filter((r) => !inBefore.has(r)).length / all.length) * 100);
  const added = missing(now, inBefore);
  const dropped = missing(before, inNow);
  const reworded = rewordings(now, before, inBefore, inNow);
  return {
    newPct,
    added: added.slice(0, LISTED.added).map(cut),
    dropped: dropped.slice(0, LISTED.dropped).map(cut),
    reworded: reworded.slice(0, LISTED.reworded).map((r) => ({ ...r, was: cut(r.was), now: cut(r.now) })),
    counts: { added: added.length, dropped: dropped.length, reworded: reworded.length },
  };
}

/** A link that opens the filing at these words. Browsers that cannot do that open it at the top. */
export function linkToWords(url: string, text: string): string {
  // Quotation marks and hyphens differ between the page and our copy of it, so the link uses a stretch without them.
  const stretch = text.split(/["'“”‘’…\-–—()]+/).map((s) => s.trim().split(/\s+/)).find((w) => w.length >= 5);
  return stretch ? `${url}#:~:text=${encodeURIComponent(stretch.slice(0, 9).join(' '))}` : url;
}

/** Compares the last two annual reports of a company. Undefined when the SEC did not answer. */
export async function fetchRisks(cik: string, recent: RecentSubmissions, known?: RiskRecord): Promise<RiskRecord | null | undefined> {
  const reports = (recent.form ?? []).flatMap((form, i) =>
    form === '10-K'
      ? [
          {
            id: String(recent.accessionNumber?.[i]),
            filed: String(recent.filingDate?.[i]),
            url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${String(recent.accessionNumber?.[i]).replace(/-/g, '')}/${recent.primaryDocument?.[i] ?? ''}`,
          },
        ]
      : []
  );
  const [now, before] = reports;
  if (!now || !before) return null;
  if (known?.id === now.id) return known;
  // The year before it, or the comparison means nothing.
  const gap = (Date.parse(now.filed) - Date.parse(before.filed)) / 86_400_000;
  if (gap > 500) return { id: now.id, change: null };
  const [a, b] = await Promise.all(
    [now, before].map(async (r) => {
      const res = await secFetch(r.url).catch(() => null);
      return res?.ok ? riskSection(await res.text().catch(() => '')) : undefined;
    })
  );
  if (!a || !b) return undefined;
  const change = compareRisks(a, b);
  return { id: now.id, change: change && { now: { filed: now.filed, url: now.url }, before: { filed: before.filed, url: before.url }, ...change } };
}
