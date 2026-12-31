import type { CoverageCard, Portfolio } from '@/lib/portfolio';

/** Where a share of the money starts to be worth pointing out. Printed on the page. */
export const BIG_POSITION_PCT = 25;
export const BIG_SECTOR_PCT = 40;
const REPORT_WINDOW_DAYS = 30;

export interface Holding {
  ticker: string;
  name: string;
  slug: string;
  sector: string;
  pct: number;
}

export interface Finding {
  id: string;
  tone: 'negative' | 'neutral' | 'positive';
  title: string;
  detail: string;
  stocks: { ticker: string; slug: string | null }[];
  link?: { href: string; label: string };
}

export interface Checkup {
  /** True when every covered stock has a share count, so weights are money and not a head count. */
  byMoney: boolean;
  holdings: Holding[];
  sectors: { name: string; pct: number }[];
  findings: Finding[];
}

const list = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function runCheckup(portfolio: Portfolio, cards: ReadonlyMap<string, CoverageCard>, asOf: string): Checkup {
  const owned = portfolio.positions.map((position) => ({ position, card: cards.get(position.ticker) ?? null }));
  const covered = owned.flatMap(({ position, card }) => (card ? [{ position, card }] : []));
  // Without a price, what the reader paid is the best guess at what a share is worth.
  const worth = ({ position, card }: (typeof covered)[number]) => (position.shares ?? 0) * (card.currentPrice > 0 ? card.currentPrice : (position.costBasis ?? 0));
  const byMoney = covered.length > 0 && covered.every((o) => worth(o) > 0);
  const weights = covered.map((o) => (byMoney ? worth(o) : 1));
  const total = weights.reduce((s, w) => s + w, 0);
  const holdings = covered
    .map(({ card }, i): Holding & { card: CoverageCard } => ({
      card,
      ticker: card.ticker,
      name: card.name,
      slug: card.slug,
      sector: card.sector,
      pct: (weights[i] / total) * 100,
    }))
    .sort((a, b) => b.pct - a.pct || a.ticker.localeCompare(b.ticker));

  const bySector = new Map<string, number>();
  for (const h of holdings) bySector.set(h.sector, (bySector.get(h.sector) ?? 0) + h.pct);
  const sectors = [...bySector].map(([name, pct]) => ({ name, pct })).sort((a, b) => b.pct - a.pct);

  const findings: Finding[] = [];
  const share = (hit: Holding[]) => Math.round(hit.reduce((s, h) => s + h.pct, 0));
  const links = (hit: Holding[]) => hit.map(({ ticker, slug }) => ({ ticker, slug }));
  const money = (hit: Holding[]) => (byMoney ? `That is ${share(hit)}% of your money.` : `That is ${hit.length} of ${holdings.length}.`);

  const failing = holdings.filter((h) => h.card.calls.some((k) => k.health === 'broken'));
  if (failing.length) {
    findings.push({
      id: 'failing',
      tone: 'negative',
      title: `${list(failing.length, 'stock fails', 'stocks fail')} the checks behind a call`,
      detail: `The latest filings no longer support a case someone made. ${money(failing)}`,
      stocks: links(failing),
    });
  }

  const top = holdings[0];
  if (byMoney && holdings.length > 1 && top.pct >= BIG_POSITION_PCT) {
    findings.push({
      id: 'big-position',
      tone: 'negative',
      title: `${top.name} is ${Math.round(top.pct)}% of your money`,
      detail: `If it fell by half, the whole portfolio would drop about ${Math.round(top.pct / 2)}%.`,
      stocks: links([top]),
    });
  }

  if (holdings.length > 2 && sectors[0].pct >= BIG_SECTOR_PCT) {
    const inSector = holdings.filter((h) => h.sector === sectors[0].name);
    if (inSector.length > 1) {
      findings.push({
        id: 'big-sector',
        tone: 'negative',
        title: `${Math.round(sectors[0].pct)}% sits in ${sectors[0].name.toLowerCase()}`,
        detail: 'Stocks in one sector often fall together.',
        stocks: links(inSector),
      });
    }
  }

  const shorted = holdings.filter((h) => h.card.calls.some((k) => k.direction === 'short'));
  if (shorted.length) {
    findings.push({
      id: 'short',
      tone: 'negative',
      title: `Someone has made the case against ${list(shorted.length, 'stock', 'stocks')} you own`,
      detail: `Worth reading, even if you end up disagreeing. ${money(shorted)}`,
      stocks: links(shorted),
    });
  }

  const strained = holdings.filter((h) => h.card.dividend && (h.card.dividend.status === 'short' || h.card.dividend.cut));
  if (strained.length) {
    const [only] = strained;
    findings.push({
      id: 'dividend',
      tone: 'negative',
      title:
        strained.length > 1
          ? `${strained.length} stocks cut their dividend or paid more than came in`
          : only.card.dividend!.cut
            ? `${only.name} cut its dividend`
            : `${only.name} paid out more than came in`,
      detail: strained.length > 1 ? 'A dividend that is not earned is often the next to be cut.' : `${only.card.dividend!.words} over the latest twelve months.`,
      stocks: links(strained),
      link: { href: '/dividends', label: 'See every dividend we check' },
    });
  }

  const today = asOf.slice(0, 10);
  const until = new Date(Date.parse(today) + REPORT_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const reporting = holdings.filter((h) => h.card.nextReport && h.card.nextReport >= today && h.card.nextReport <= until);
  if (reporting.length) {
    findings.push({
      id: 'reports',
      tone: 'neutral',
      title: `${list(reporting.length, 'stock', 'stocks')} should report in the next ${REPORT_WINDOW_DAYS} days`,
      detail: 'Dates are estimated from earlier filings.',
      stocks: links(reporting),
      link: { href: '/calendar?show=mine', label: 'Open the calendar' },
    });
  }

  const checked = new Set(portfolio.theses.map((t) => t.ticker));
  const unchecked = holdings.filter((h) => !checked.has(h.ticker));
  if (unchecked.length) {
    findings.push({
      id: 'no-rule',
      tone: 'neutral',
      title: `${list(unchecked.length, 'stock has', 'stocks have')} no check of your own`,
      detail: 'Open one and write down the number that would change your mind.',
      stocks: links(unchecked),
    });
  }

  const uncovered = owned.filter((o) => !o.card);
  if (uncovered.length) {
    findings.push({
      id: 'uncovered',
      tone: 'neutral',
      title: `We could not read ${list(uncovered.length, 'stock', 'stocks')} on your list`,
      detail: 'They are not listed in the US, or are still being read. They are left out of the figures here.',
      stocks: uncovered.map((o) => ({ ticker: o.position.ticker, slug: null })),
    });
  }

  const bought = holdings.filter((h) => h.card.insiderBuyers > 0);
  if (bought.length) {
    findings.push({
      id: 'insiders',
      tone: 'positive',
      title: `Insiders bought ${bought.length} of your stocks in the last 180 days`,
      detail: 'Open-market purchases with their own money, from SEC filings.',
      stocks: links(bought),
    });
  }

  return {
    byMoney,
    holdings: holdings.map(({ ticker, name, slug, sector, pct }) => ({ ticker, name, slug, sector, pct })),
    sectors,
    findings,
  };
}
