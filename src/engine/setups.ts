import type { Call, Company, ThesisClaim } from '@/lib/types';
import { summarizeInsiders } from '@/engine/signal-score';

export type SetupId =
  | 'cheaper-than-the-pitch'
  | 'insiders-agree'
  | 'more-than-one-author'
  | 'battlegrounds'
  | 'thesis-in-trouble'
  | 'working';

export interface SetupRow {
  ticker: string;
  companySlug: string;
  companyName: string;
  sector: string;
  direction: Call['direction'] | 'mixed';
  authors: { slug: string; firm: string }[];
  entryDate: string | null;
  entryPrice: number | null;
  lastPrice: number | null;
  priceVsEntryPct: number | null;
  alphaPct: number | null;
  signal: number | null;
  health: Call['health'];
  why: string;
}

export interface Setup {
  id: SetupId;
  title: string;
  question: string;
  description: string;
  rows: SetupRow[];
}

const usd = (v: number) =>
  v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `$${Math.round(v / 1_000)}K` : `$${Math.round(v)}`;

function toRow(call: Call, company: Company, why: string, extra: Partial<SetupRow> = {}): SetupRow {
  return {
    ticker: call.ticker,
    companySlug: call.companySlug,
    companyName: call.companyName,
    sector: call.sector,
    direction: call.direction,
    authors: [{ slug: call.authorSlug, firm: call.authorFirm }],
    entryDate: call.entryDate,
    entryPrice: call.entryPrice,
    lastPrice: call.lastPrice,
    priceVsEntryPct: call.priceVsEntryPct,
    alphaPct: call.alphaPct,
    signal: company.signal?.score ?? null,
    health: call.health,
    why,
    ...extra,
  };
}

function uniqueAuthors(calls: Call[]) {
  return [...new Map(calls.map((c) => [c.authorSlug, { slug: c.authorSlug, firm: c.authorFirm }])).values()];
}

/** Factual screens over the call ledger. They describe conditions; none is a recommendation. */
export function buildSetups(
  calls: Call[],
  companies: Map<string, Company>,
  claimsByPitch: Map<string, ThesisClaim[]>,
  asOf: string
): Setup[] {
  const graded = (c: Call) =>
    c.pitchIds.flatMap((id) => claimsByPitch.get(id) ?? []).filter((cl) => cl.status !== 'unresolved');
  // One passing check is too thin to say that the business still looks sound.
  const sound = (c: Call) =>
    (c.health === 'intact' || c.health === 'played_out') && new Set(graded(c).map((cl) => cl.metricKey)).size >= 2;
  const verified = calls.filter((c) => c.entryPrice !== null && companies.has(c.companyId));
  const byCompany = new Map<string, Call[]>();
  for (const c of verified) byCompany.set(c.companyId, [...(byCompany.get(c.companyId) ?? []), c]);
  const co = (c: Call) => companies.get(c.companyId)!;

  const cheaper = verified
    .filter(
      (c) =>
        c.direction === 'long' &&
        c.priceVsEntryPct! <= -8 &&
        // After a halving, trailing filings are the wrong place to look for comfort.
        c.priceVsEntryPct! >= -50 &&
        sound(c)
    )
    .sort((a, b) => a.priceVsEntryPct! - b.priceVsEntryPct!)
    .map((c) => toRow(c, co(c), `${Math.abs(c.priceVsEntryPct!).toFixed(0)}% below the author’s entry with every graded check passing`));

  const insiders = verified
    .filter((c) => c.direction === 'long')
    .map((c) => {
      const since = (co(c).insiderTrades ?? []).filter(
        (t) => t.transactionType === 'buy' && t.transactionDate >= c.publishedAt.slice(0, 10)
      );
      return { c, since, usd: since.reduce((s, t) => s + t.valueUsd, 0) };
    })
    .filter((x) => x.usd >= 25_000)
    .sort((a, b) => b.usd - a.usd)
    .map(({ c, since, usd: total }) => {
      const people = new Set(since.map((t) => t.insiderName)).size;
      return toRow(c, co(c), `${people} ${people === 1 ? 'insider' : 'insiders'} bought ${usd(total)} after the pitch`);
    });

  const crowded: SetupRow[] = [];
  const battlegrounds: SetupRow[] = [];
  for (const [id, list] of byCompany) {
    const company = companies.get(id)!;
    const longs = uniqueAuthors(list.filter((c) => c.direction === 'long'));
    const shorts = uniqueAuthors(list.filter((c) => c.direction === 'short'));
    if (longs.length && shorts.length) {
      battlegrounds.push(
        toRow(list[0], company, `${longs.length} long versus ${shorts.length} short`, {
          direction: 'mixed',
          authors: uniqueAuthors(list),
        })
      );
    } else if (Math.max(longs.length, shorts.length) >= 2) {
      const lead = [...list].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))[0];
      crowded.push(
        toRow(lead, company, `${Math.max(longs.length, shorts.length)} independent authors reached the same side`, {
          authors: uniqueAuthors(list),
        })
      );
    }
  }
  crowded.sort((a, b) => b.authors.length - a.authors.length || (b.signal ?? 0) - (a.signal ?? 0));

  const trouble = verified
    .filter((c) => c.health === 'broken')
    .sort((a, b) => (b.priceVsEntryPct ?? 0) * (b.direction === 'short' ? -1 : 1) - (a.priceVsEntryPct ?? 0) * (a.direction === 'short' ? -1 : 1))
    .map((c) => {
      const failed = [...new Set(graded(c).filter((cl) => cl.status === 'broken').map((cl) => cl.latestEvidenceSummary))];
      return toRow(c, co(c), failed.slice(0, 2).join(' '));
    });

  const working = verified
    .filter((c) => c.status === 'scored' && c.alphaPct! >= 10 && sound(c))
    .sort((a, b) => b.alphaPct! - a.alphaPct!)
    .map((c) => {
      const ins = summarizeInsiders(co(c).insiderTrades ?? [], asOf);
      return toRow(
        c,
        co(c),
        `Ahead of ${c.benchmarkTicker} by ${c.alphaPct!.toFixed(0)} points with checks passing${ins.buyers && c.direction === 'long' ? ', and insiders buying' : ''}`
      );
    });

  return [
    {
      id: 'cheaper-than-the-pitch',
      title: 'Cheaper than the pitch',
      question: 'Which ideas can I now buy for less than the author paid?',
      description: 'Long calls trading 8% to 50% below the author’s entry, with at least two checks passing and none failing.',
      rows: cheaper,
    },
    {
      id: 'insiders-agree',
      title: 'Insiders agree',
      question: 'Where did executives buy after the pitch came out?',
      description: 'Long calls where officers or directors bought at least $25K on the open market after publication.',
      rows: insiders,
    },
    {
      id: 'more-than-one-author',
      title: 'More than one author',
      question: 'Which ideas did separate authors reach on their own?',
      description: 'Stocks with two or more independent publications on the same side.',
      rows: crowded,
    },
    {
      id: 'battlegrounds',
      title: 'Battlegrounds',
      question: 'Where do smart people disagree?',
      description: 'Stocks with both a long call and a short call on record.',
      rows: battlegrounds,
    },
    {
      id: 'thesis-in-trouble',
      title: 'Thesis in trouble',
      question: 'Which ideas are the filings arguing against?',
      description: 'Calls that fail a check the author set, or at least two of our standard checks.',
      rows: trouble,
    },
    {
      id: 'working',
      title: 'Working as pitched',
      question: 'Which ideas are ahead and still sound?',
      description: 'Scored calls at least 10 points ahead of their benchmark, with at least two checks passing and none failing.',
      rows: working,
    },
  ];
}
