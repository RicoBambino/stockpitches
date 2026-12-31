import type { FinancialHistory } from '@/engine/financial-history';
import { computeValuationRatios, type IssuerProfile, type XbrlFundamentals } from '@/engine/thesis-evaluator';
import { slugify } from '@/lib/format';
import type { Company } from '@/lib/types';

/** What the harvester files a new company under until its SEC record has been read. */
export const UNCLASSIFIED_SECTOR = 'Equities';

/** What one company's SEC filings said when the engine last read them. */
export interface ReportedFigures {
  issuer: IssuerProfile | null;
  figures: XbrlFundamentals;
  filings: Pick<Company, 'secHighlights'> & { reports: NonNullable<Company['reports']> };
  history: FinancialHistory | null;
}

/** By ticker. */
export type Reported = Record<string, ReportedFigures>;

/** Replaces the harvester's placeholders with what the issuer's own SEC record says. */
export function applyIssuerProfile(company: Company, issuer: IssuerProfile | null): Company {
  if (!issuer || company.sector !== UNCLASSIFIED_SECTOR) return company;
  const sector = issuer.sector ?? company.sector;
  const country = issuer.country ?? { name: company.country, code: company.countryCode };
  const industry = issuer.industry ?? company.industry;
  return {
    ...company,
    sector,
    sectorSlug: slugify(sector),
    industry,
    country: country.name,
    countrySlug: slugify(country.name),
    countryCode: country.code,
    description: `Files with the SEC under ${industry.toLowerCase()}.`,
  };
}

/**
 * Puts the filed figures on a company, with every ratio worked out from its current price. The engine
 * uses this to write a snapshot and the site uses it to read one, so a page can never show a ratio
 * that disagrees with the filing next to it. A figure the filings no longer support becomes null.
 */
export function withReported(raw: Company, reported: ReportedFigures | undefined): Company {
  if (!reported) return raw;
  const company = applyIssuerProfile(raw, reported.issuer);
  const { figures, filings } = reported;
  const ratios = computeValuationRatios(company.currentPrice, 0, figures);
  return {
    ...company,
    secHighlights: filings.secHighlights.length ? filings.secHighlights : company.secHighlights,
    reports: filings.reports.length ? filings.reports : company.reports,
    ...(figures.currency && { reportsIn: figures.currency }),
    marketCapUsdM: ratios.marketCapUsdM,
    enterpriseValueUsdM: ratios.enterpriseValueUsdM,
    cashUsdM: figures.cashUsdM,
    totalDebtUsdM: figures.totalDebtUsdM,
    priceToBook: ratios.priceToBook,
    peRatio: ratios.peRatio,
    evEbitda: ratios.evEbitda,
    fcfYieldPct: ratios.fcfYieldPct,
    roicPct: ratios.roicPct,
    netDebtEbitda: ratios.netDebtEbitda,
    ttmRevenueUsdM: figures.revenueUsdM,
    ttmEbitdaUsdM: figures.ebitdaUsdM,
    ttmFcfUsdM: figures.fcfUsdM,
    revenueGrowthYoyPct: figures.revenueGrowthYoyPct,
    operatingMarginPct: figures.operatingMarginPct,
    grossMarginPct: figures.grossMarginPct,
    sharesChangeYoyPct: figures.sharesChangeYoyPct,
    dilutedShares: figures.dilutedShares,
  };
}
