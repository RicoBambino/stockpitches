import { blankCompany } from '@/engine/blank-company';
import type { FilingNotes } from '@/engine/filing-notes';
import { readHistory } from '@/engine/financial-history';
import { withholdImplausibleFundamentals } from '@/engine/plausibility';
import { withReported, type ReportedFigures } from '@/engine/reported';
import type { SecIssuer } from '@/engine/sec-universe';
import { fetchSecSnapshot } from '@/engine/thesis-evaluator';
import type { Company, InsiderTrade } from '@/lib/types';

/**
 * Companies nobody we follow has written about. Filings are public, so a reader who owns one still
 * gets its figures, warnings and insider trades. Prices are not: those need a license, so these
 * records have none and nothing on the site may pretend otherwise.
 */
export interface WiderRecord {
  ticker: string;
  name: string;
  cik: string;
  reported: ReportedFigures | null;
  trades: InsiderTrade[];
  notes: FilingNotes;
  readAt: string;
}

/** By ticker. */
export type Wider = Record<string, WiderRecord>;

/** How many of the largest companies are read ahead of time, so their pages open at once. */
export const WIDER_SIZE = 500;

/** Smaller companies that many private investors own. */
export const WIDELY_HELD = [
  'SOFI', 'SNAP', 'GME', 'AMC', 'LCID', 'NIO', 'RIVN', 'PLUG', 'TSM', 'ROKU', 'PINS', 'DKNG', 'CHWY', 'ETSY', 'LYFT', 'AAL',
  'CCL', 'NCLH', 'UAL', 'JOBY', 'ACHR', 'RKLB', 'ASTS', 'IONQ', 'RGTI', 'QBTS', 'SOUN', 'BBAI', 'UPST', 'AFRM', 'HIMS', 'CELH',
  'ELF', 'CROX', 'WBA', 'INTC', 'F', 'NKE', 'SBUX', 'TGT', 'CVS', 'MARA', 'RIOT', 'CLSK', 'PTON', 'BYND', 'TLRY', 'CGC', 'FUBO', 'OPEN',
];

/** The figures of a report can reach the SEC's data service later than the report itself. Until they do, keep asking. */
function figuresAreIn(known?: WiderRecord): boolean {
  const filed = known?.reported?.filings.reports[0]?.filedAt;
  return Boolean(filed && known?.reported?.history?.periods.some((p) => p.filed && p.filed >= filed));
}

/** Reads one company. Whatever cannot be fetched keeps its last reading. */
export async function readWider(
  issuer: SecIssuer,
  known?: WiderRecord,
  limit?: number,
  /** Told about every request that got no answer, for a caller that wants all or nothing. */
  onFail?: () => void
): Promise<WiderRecord | null> {
  const now = new Date().toISOString();
  const sec = await fetchSecSnapshot(issuer.cik, blankCompany(issuer, now).id, {
    trades: known?.trades,
    tradesSince: known && new Date(Date.parse(known.readAt) - 3 * 86_400_000).toISOString().slice(0, 10),
    notes: known?.notes,
    reportedOn: figuresAreIn(known) ? known!.reported!.filings.reports[0]?.filedAt : undefined,
    limit,
    onFail,
  });
  if (!sec.filings) return known ?? null;
  const figures = sec.fundamentals ?? known?.reported?.figures ?? null;
  return {
    ticker: issuer.ticker,
    name: issuer.name,
    cik: issuer.cik,
    reported: figures && {
      issuer: sec.issuer ?? known?.reported?.issuer ?? null,
      figures,
      filings: { secHighlights: sec.filings.recent, reports: sec.filings.reports },
      history: sec.facts ? readHistory(sec.facts, now) : (known?.reported?.history ?? null),
    },
    trades: sec.insiderTrades ?? known?.trades ?? [],
    notes: sec.notes ?? known?.notes ?? { notes: [], read: [] },
    readAt: now,
  };
}

/** The same shape as every other company on the site, without a price or anything that needs one. */
export function widerCompany(record: WiderRecord): Company {
  const company = { ...blankCompany(record, record.readAt), insiderTrades: record.trades };
  const filled = withReported(company, record.reported ?? undefined);
  return withholdImplausibleFundamentals({ ...filled, marketCapUsdM: 0, enterpriseValueUsdM: null });
}

/** The largest listed companies first, as EDGAR orders them, one ticker each. */
export function chooseWider(universe: SecIssuer[], covered: ReadonlySet<string>, asked: string[] = []): SecIssuer[] {
  const seen = new Set<string>();
  const primary = universe.filter((i) => !seen.has(i.cik) && seen.add(i.cik));
  const byTicker = new Map(universe.map((i) => [i.ticker, i]));
  const picked = [...primary.slice(0, WIDER_SIZE), ...[...WIDELY_HELD, ...asked].flatMap((t) => byTicker.get(t) ?? [])];
  return [...new Map(picked.map((i) => [i.ticker, i])).values()].filter((i) => !covered.has(i.ticker));
}
