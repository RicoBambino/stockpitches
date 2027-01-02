import { STALE_FUNDAMENTALS } from '@/data/editorial-overrides';
import type { Company } from '@/lib/types';

const FINANCIAL_SECTORS = new Set(['financials', 'real-estate']);

export function isFinancialCompany(company: Pick<Company, 'sectorSlug' | 'industry'>): boolean {
  return FINANCIAL_SECTORS.has(company.sectorSlug) || /\b(BDC|bank|insur|REIT)\b/i.test(company.industry);
}

type RatioKey =
  | 'peRatio'
  | 'evEbitda'
  | 'fcfYieldPct'
  | 'revenueGrowthYoyPct'
  | 'operatingMarginPct'
  | 'roicPct'
  | 'netDebtEbitda'
  | 'priceToBook';

/**
 * Withholds ratios that cannot be right instead of publishing them. SEC XBRL tags are inconsistent
 * (a filer can switch revenue tags mid-history), which produces values like a 38,630% margin.
 */
export function withholdImplausibleFundamentals(company: Company): Company {
  const next: Company = { ...company };
  const notes = new Set<string>();
  const withhold = (keys: RatioKey[], note: string) => {
    let removed = false;
    for (const key of keys) {
      if (next[key] !== null && next[key] !== undefined) {
        next[key] = null;
        removed = true;
      }
    }
    if (removed) notes.add(note);
  };

  const stale = STALE_FUNDAMENTALS[company.ticker];
  if (stale) {
    withhold(['peRatio', 'evEbitda', 'fcfYieldPct', 'revenueGrowthYoyPct', 'operatingMarginPct', 'roicPct', 'netDebtEbitda'], stale);
  }

  const revenue = next.ttmRevenueUsdM;
  const ebitda = next.ttmEbitdaUsdM;
  const financial = isFinancialCompany(next);

  if (revenue !== null && ebitda !== null && !financial && ebitda > Math.max(revenue, 0) * 0.95) {
    withhold(
      ['evEbitda', 'operatingMarginPct', 'revenueGrowthYoyPct', 'netDebtEbitda'],
      'Revenue and EBITDA in the SEC data do not reconcile, so metrics that depend on them are withheld.'
    );
    next.ttmRevenueUsdM = null;
    next.ttmEbitdaUsdM = null;
  }

  const margin = next.operatingMarginPct;
  if (margin !== null && (margin > 85 || margin < -300)) {
    withhold(['operatingMarginPct'], 'The operating margin implied by the SEC data is outside a believable range, so it is withheld.');
  }
  if (next.revenueGrowthYoyPct !== null && (next.revenueGrowthYoyPct < -95 || next.revenueGrowthYoyPct > 400)) {
    withhold(['revenueGrowthYoyPct'], 'Reported revenue growth is outside a believable range, so it is withheld.');
  }
  if (next.peRatio !== null && next.peRatio < 2) {
    withhold(['peRatio'], 'The P/E is distorted by one-off gains, so it is withheld.');
  }
  if (next.peRatio !== null && next.marketCapUsdM > 0) {
    const profit = next.marketCapUsdM / next.peRatio;
    // Selling a building or revaluing a warrant can report a profit the business did not earn.
    if ((revenue !== null && profit > revenue) || (next.operatingMarginPct !== null && next.operatingMarginPct < 0)) {
      withhold(['peRatio'], 'Last year’s profit did not come from running the business, so the P/E is withheld.');
    }
  }
  if (next.evEbitda !== null && next.evEbitda < 2) {
    withhold(['evEbitda'], 'EV/EBITDA is distorted by the filing data, so it is withheld.');
  }
  if (next.fcfYieldPct !== null && Math.abs(next.fcfYieldPct) > 40) {
    withhold(['fcfYieldPct'], 'Free cash flow yield is outside a believable range, so it is withheld.');
  }
  if (financial) {
    // Leverage and operating margin do not mean the same thing for lenders and REITs.
    next.netDebtEbitda = null;
    next.evEbitda = null;
    next.operatingMarginPct = null;
    next.fcfYieldPct = null;
  }

  if (next.reportsIn) {
    // Everything here is labelled in dollars. The filing history shows these amounts in their own money.
    next.ttmRevenueUsdM = null;
    next.ttmEbitdaUsdM = null;
    next.ttmFcfUsdM = null;
    next.cashUsdM = null;
    next.totalDebtUsdM = null;
    next.enterpriseValueUsdM = null;
  }

  next.dataNotes = [...notes];
  return next;
}
