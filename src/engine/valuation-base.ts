import type { FinancialHistory } from '@/engine/financial-history';
import { isFinancialCompany } from '@/engine/plausibility';
import { changePct, standingAt, trailing, yearEarlier } from '@/lib/progress';
import type { Company } from '@/lib/types';
import { RANGES, round1, type ValuationBase } from '@/lib/valuation';

/** Where a company that loses money starts, because its own margin gives no answer. */
const START_MARGIN = 10;
/** Net profit above operating profit is a one-off gain, a tax credit or the like. */
const ONE_OFF_POINTS = 1;
const US_TAX = 0.21;

/** Null when the filings lack revenue or a share count, without which there is nothing to project. */
export function valuationBase(company: Company, history: FinancialHistory | null): ValuationBase | null {
  const revenue = company.ttmRevenueUsdM;
  if (company.currentPrice <= 0 || company.marketCapUsdM <= 1 || !revenue || revenue <= 0) return null;
  const last = history ? history.periods.length - 1 : -1;
  const profit = history ? trailing(history, last, 'netIncomeUsdM') : null;
  const now = history && standingAt(history, last);
  const netMarginPct = profit === null ? null : round1((profit / revenue) * 100);
  const operating = company.operatingMarginPct;
  const oneOff = netMarginPct !== null && operating !== null && netMarginPct > operating + ONE_OFF_POINTS;
  const start: Pick<ValuationBase, 'startMarginPct' | 'marginFrom'> =
    oneOff && operating > 2
      ? { startMarginPct: round1(operating * (1 - US_TAX)), marginFrom: 'operating' }
      : !oneOff && netMarginPct !== null && netMarginPct >= RANGES.margin.min && netMarginPct <= RANGES.margin.max
        ? { startMarginPct: netMarginPct, marginFrom: 'filed' }
        : { startMarginPct: START_MARGIN, marginFrom: 'assumed' };
  return {
    ticker: company.ticker,
    slug: company.slug,
    name: company.name,
    price: company.currentPrice,
    marketCapUsdM: company.marketCapUsdM,
    revenueUsdM: revenue,
    growthPct: company.revenueGrowthYoyPct,
    netMarginPct,
    ...start,
    financial: isFinancialCompany(company),
    shareChangePct: history && now ? changePct(now.sharesM, yearEarlier(history, last)?.dilutedSharesM) : null,
    peRatio: company.peRatio,
  };
}

