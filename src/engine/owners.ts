import { shorten, sentences } from '@/engine/filing-notes';
import { titled } from '@/engine/market-scan';
import type { RecentSubmissions } from '@/engine/form4-ingestor';
import { secFetch } from '@/engine/sec-universe';
import { stripHtml } from '@/lib/html';

/**
 * Anyone who holds more than 5% of a company has to say so, and again when that changes. Those who want a
 * say in how it is run file a Schedule 13D, everyone else a 13G. Since December 2024 both are structured.
 */
export interface Stake {
  /** Accession number. */
  id: string;
  /** The SEC's number of whoever filed, which stays the same when a name is spelled differently. */
  holder: string;
  who: string;
  /** A 13D: may push for change. */
  active: boolean;
  pct: number;
  /** Not an amendment, so this holder has just crossed the line. */
  first?: true;
  /** The day the stake changed. */
  on: string;
  filed: string;
  url: string;
  /** What the holder says it did or asked for, in its own words. Only on a 13D, and only when it says something. */
  asks?: string;
}

export interface StakeFile {
  stakes: Stake[];
  read: string[];
  unread?: number;
}

export interface BigOwner {
  who: string;
  active: boolean;
  /** Holds the stock because it is in an index, not because of an opinion on it. */
  index: boolean;
  pct: number;
  /** From the filing before this one. Null when we have seen only one. */
  before: number | null;
  since: string;
  filed: string;
  url: string;
  asks: string | null;
}

export const STAKE_DAYS = 730;
const FORM = /^SCHEDULE 13[DG](\/A)?$/;
export const INDEX_FUNDS = /^(?:the )?(?:vanguard|blackrock|state street|geode)\b/i;

const all = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'gi'))].map((m) => stripHtml(m[1]));
const isoDay = (us: string) => us.replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, (_, m: string, d: string, y: string) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);

const ACTED =
  /\b(?:nominat(?:ed|es|ion)|deliver(?:ed|s) (?:a|to)|sent (?:a )?(?:letter|notice)|(?:open|public) letter|issued (?:a|an) (?:letter|press release|presentation)|submitted (?:a|an) (?:proposal|offer|non-binding|notice)|non-binding (?:proposal|offer)|entered into (?:a|an) (?:cooperation|settlement|support|standstill|merger|voting)[^.]*agreement|appointed to the (?:board|issuer)|requisition|consent solicitation|strategic alternatives|undervalued|urg(?:ed|es|ing)|called (?:on|for))\b/i;
const MAYBE = /\b(?:may|might|could|reserves? the right|from time to time|no present (?:plan|intention)|do(?:es)? not (?:currently )?have|intends? to review|depending (?:up)?on)\b/i;

/** What they have done, not the page of things that lawyers say they might do. */
export function readAsks(purpose: string): string | undefined {
  const said = sentences(purpose.replace(/\s*\((?:the|each|collectively|together)[^)]{0,80}["“][^)]{0,80}\)/gi, '')).find((s) => ACTED.test(s) && !MAYBE.test(s) && s.length > 40);
  return said && shorten(said.replace(/^(?:item 4[^:]*:|as previously disclosed,?)\s*/i, ''), 280);
}

/** Pure reader of one schedule. Null when it is about another company or has no usable figure. */
export function readStake(xml: string, issuerCik: string, row: { id: string; filed: string; url: string; form: string }): Stake | null {
  const about = xml.match(/<(?:\w+:)?issuerCik>\s*0*(\d+)/i)?.[1];
  if (about !== String(Number(issuerCik))) return null;
  const names = all(xml, 'reportingPersonName');
  const shares = [...all(xml, 'percentOfClass'), ...all(xml, 'classPercent')].map((s) => Number(s.replace('%', '')));
  if (!names.length || !shares.length || shares.some((s) => !(s >= 0 && s <= 100))) return null;
  // A group lists each fund and then who runs it. The largest figure covers all of them.
  const pct = Math.max(...shares);
  const at = names.length === shares.length ? shares.indexOf(pct) : 0;
  const active = row.form.includes('13D');
  const asks = active ? readAsks(all(xml, 'transactionPurpose').join(' ')) : undefined;
  return {
    id: row.id,
    holder: all(xml, 'cik')[0]?.replace(/^0+/, '') || plainName(names[at]),
    who: titled(names[at].replace(/["“”]/g, '').replace(/, (?:an? |on behalf|in (?:its|his|her) )[\s\S]*$/i, '').trim()),
    active,
    ...(!row.form.endsWith('/A') && { first: true as const }),
    pct: Math.round(pct * 10) / 10,
    on: isoDay(all(xml, 'dateOfEvent')[0] ?? all(xml, 'eventDateRequiresFilingThisStatement')[0] ?? '') || row.filed,
    filed: row.filed,
    url: row.url,
    ...(asks && { asks }),
  };
}

const plainName = (who: string) => who.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\b(?:llc|lp|inc|ltd|plc|the|co|corp)\b/g, '').replace(/\s+/g, ' ').trim();
export const sameHolder = (a: Stake, b: Stake) => a.holder === b.holder || plainName(a.who) === plainName(b.who);

export async function fetchStakes(
  cik: string,
  recent: RecentSubmissions,
  known: StakeFile = { stakes: [], read: [] },
  limit = Infinity,
  onFail?: () => void
): Promise<StakeFile> {
  const since = new Date(Date.now() - STAKE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const done = new Set(known.read);
  const rows = (recent.form ?? []).flatMap((form, i) => {
    const filed = String(recent.filingDate?.[i] ?? '');
    const id = String(recent.accessionNumber?.[i] ?? '');
    if (!FORM.test(form) || filed < since) return [];
    return [{ form, filed, id, url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${id.replace(/-/g, '')}/${recent.primaryDocument?.[i] ?? ''}` }];
  });
  const fresh: Stake[] = [];
  const read: string[] = [];
  await Promise.all(
    rows
      .filter((r) => !done.has(r.id))
      .slice(0, limit)
      .map(async (row) => {
        const res = await secFetch(row.url.replace(/\/xsl[^/]+\//, '/')).catch(() => null);
        if (!res?.ok) return res?.status === 404 ? undefined : onFail?.();
        const stake = readStake(await res.text(), cik, row);
        if (stake) fresh.push(stake);
        read.push(row.id);
      })
  );
  const listed = new Set(rows.map((r) => r.id));
  const unread = rows.filter((r) => !done.has(r.id)).length - read.length;
  return {
    ...(unread > 0 && { unread }),
    stakes: [...fresh, ...known.stakes.filter((s) => s.filed >= since)].sort((a, b) => b.filed.localeCompare(a.filed) || b.id.localeCompare(a.id)),
    read: [...read, ...known.read.filter((id) => listed.has(id))],
  };
}

/** Every holder once, with the filing before it, largest first. */
export function bigOwners(file: StakeFile | undefined): BigOwner[] {
  const groups: Stake[][] = [];
  for (const s of file?.stakes ?? []) {
    const own = groups.find((g) => g.some((x) => sameHolder(x, s)));
    if (own) own.push(s);
    else groups.push([s]);
  }
  return groups
    // In 2026 Vanguard split its funds between two companies. The old one reports nothing left, and nothing was sold.
    .filter(([now]) => !(/^the vanguard group/i.test(now.who) && now.pct < 5))
    .map(([now, ...older]): BigOwner => ({
      who: now.who,
      active: now.active,
      index: INDEX_FUNDS.test(now.who),
      pct: now.pct,
      before: older[0]?.pct ?? null,
      since: now.on,
      filed: now.filed,
      url: now.url,
      asks: now.asks ?? (now.active ? (older.find((s) => s.active && s.asks)?.asks ?? null) : null),
    }))
    .sort((a, b) => b.pct - a.pct || b.filed.localeCompare(a.filed));
}
