import { dividendChange, paidPct, readDividend, type CoverBasis, type CoverStatus } from '@/engine/dividend';
import { getOutside, getWiderRecords } from '@/lib/outside';
import { getHistory, getLiveStore } from '@/lib/repository';

export interface DividendRow {
  ticker: string;
  name: string;
  slug: string;
  status: CoverStatus;
  basis: CoverBasis;
  /** Null when there was nothing to pay it from. */
  paidPct: number | null;
  /** The latest payment for one share against a year earlier. Null when the filings do not show both. */
  raisedPct: number | null;
  change: ReturnType<typeof dividendChange>;
  end: string;
}

/** Figures older than this say nothing about the dividend a reader gets today. */
const FRESH_DAYS = 400;

let rows: DividendRow[] | null = null;

/** Every dividend we can check, the least covered first. */
export function getDividendRows(): DividendRow[] {
  if (rows) return rows;
  const store = getLiveStore();
  const oldest = new Date(Date.parse(store.lastUpdatedAt) - FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
  const all = [
    ...store.companies.map((company) => ({ company, history: getHistory(company.ticker) })),
    ...getWiderRecords().flatMap((r) => getOutside(r.ticker) ?? []),
  ];
  rows = all
    .flatMap(({ company, history }): DividendRow[] => {
      const view = readDividend(company, history);
      // Under half a percent it is a preferred share or a leftover, not a dividend on the stock.
      if (!view || view.now.end < oldest || (paidPct(view.now) === 0 && !view.perShare)) return [];
      const { now, yearAgo } = view.perShare ?? { now: 0, yearAgo: null };
      return [
        {
          ticker: company.ticker,
          name: company.name,
          slug: company.slug,
          status: view.now.status,
          basis: view.basis,
          paidPct: paidPct(view.now),
          raisedPct: yearAgo ? Math.round((now / yearAgo - 1) * 1000) / 10 : null,
          change: dividendChange(view),
          end: view.now.end,
        },
      ];
    })
    .sort((a, b) => (b.paidPct ?? Infinity) - (a.paidPct ?? Infinity) || a.name.localeCompare(b.name));
  return rows;
}
