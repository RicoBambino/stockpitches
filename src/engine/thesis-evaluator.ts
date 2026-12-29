import type {
  ClaimStatus,
  InsiderTrade,
  SecHighlight,
  ThesisClaim,
  ThesisHealth,
} from '@/lib/types';
import { fetchRecentForm4Trades } from '@/engine/form4-ingestor';

export interface XbrlSnapshot {
  latestFilingDate: string | null;
  latestFilingForm: string | null;
  latestFilingUrl: string | null;
  revenueUsdM: number | null;
  revenueGrowthYoyPct: number | null;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  operatingIncomeUsdM: number | null;
  netIncomeUsdM: number | null;
  ebitdaUsdM: number | null;
  fcfUsdM: number | null;
  cashUsdM: number | null;
  totalDebtUsdM: number | null;
  equityUsdM: number | null;
  netDebtEbitda: number | null;
  dilutedShares: number | null;
  sharesChangeYoyPct: number | null;
  recentFilings: SecHighlight[];
  insiderTrades: InsiderTrade[];
}

export interface ComputedValuationRatios {
  marketCapUsdM: number;
  enterpriseValueUsdM: number | null;
  peRatio: number | null;
  priceToBook: number | null;
  evEbitda: number | null;
  fcfYieldPct: number | null;
  roicPct: number | null;
  netDebtEbitda: number | null;
}

const SEC_HEADERS = {
  'User-Agent':
    process.env.SEC_USER_AGENT ||
    'StockPitches.com Research Engine (research@stockpitches.com)',
  Accept: 'application/json',
};

type XbrlFactRow = {
  val: number;
  end: string;
  start?: string;
  form?: string;
  filed?: string;
  frame?: string;
};

type UsGaapMap = Record<string, { units?: Record<string, XbrlFactRow[]> }>;

function latestAnnualOrQuarterlyValues(
  usGaap: UsGaapMap,
  concepts: string[],
  unit: 'USD' | 'shares' = 'USD'
): Array<{ val: number; end: string; filed: string; form: string; days: number }> {
  for (const concept of concepts) {
    const raw = usGaap?.[concept]?.units?.[unit];
    if (!raw?.length) continue;
    const cleaned = raw
      .filter((r) => typeof r.val === 'number' && r.end && (r.form === '10-K' || r.form === '10-Q'))
      .map((r) => {
        const startMs = r.start ? Date.parse(r.start) : Date.parse(r.end);
        const endMs = Date.parse(r.end);
        const days = Math.max(0, Math.round((endMs - startMs) / 86_400_000));
        return {
          val: r.val,
          end: r.end,
          filed: r.filed || r.end,
          form: r.form || '10-Q',
          days,
        };
      })
      .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));

    if (cleaned.length > 0) return cleaned;
  }
  return [];
}

function latestInstantUsdM(usGaap: UsGaapMap, concepts: string[]): number | null {
  for (const concept of concepts) {
    const raw = usGaap?.[concept]?.units?.['USD'];
    if (!raw?.length) continue;
    const cleaned = raw
      .filter((r) => typeof r.val === 'number' && r.end && (r.form === '10-K' || r.form === '10-Q'))
      .sort((a, b) => b.end.localeCompare(a.end) || (b.filed || '').localeCompare(a.filed || ''));
    if (cleaned.length > 0) {
      return Number((cleaned[0].val / 1_000_000).toFixed(1));
    }
  }
  return null;
}

function latestAnnualUsdM(
  rows: Array<{ val: number; end: string; filed: string; form: string; days: number }>
): number | null {
  const annual = rows.find((r) => r.days >= 330);
  if (annual) return Number((annual.val / 1_000_000).toFixed(1));
  // Fallback: annualize 9M YTD or latest quarter if no 10-K period tagged under this concept
  const ytd9m = rows.find((r) => r.days >= 240 && r.days <= 290);
  if (ytd9m) return Number((((ytd9m.val * 4) / 3) / 1_000_000).toFixed(1));
  const q = rows.find((r) => r.days >= 70 && r.days <= 110);
  if (q) return Number(((q.val * 4) / 1_000_000).toFixed(1));
  return null;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Pure, unit-testable valuation multiple calculator from live share price + official SEC XBRL facts.
 * Never produces bogus negative multiples or divides by zero.
 */
export function computeValuationRatios(
  currentPrice: number,
  fallbackMarketCapUsdM: number,
  snap: Pick<
    XbrlSnapshot,
    | 'dilutedShares'
    | 'operatingIncomeUsdM'
    | 'netIncomeUsdM'
    | 'ebitdaUsdM'
    | 'fcfUsdM'
    | 'cashUsdM'
    | 'totalDebtUsdM'
    | 'equityUsdM'
  >
): ComputedValuationRatios {
  const computedMcap =
    currentPrice > 0 && snap.dilutedShares && snap.dilutedShares > 0
      ? round1((currentPrice * snap.dilutedShares) / 1_000_000)
      : fallbackMarketCapUsdM;

  const marketCapUsdM = computedMcap > 1 ? computedMcap : fallbackMarketCapUsdM;
  const cash = snap.cashUsdM ?? 0;
  const debt = snap.totalDebtUsdM ?? 0;
  const hasBalanceSheet = snap.cashUsdM !== null || snap.totalDebtUsdM !== null;
  const enterpriseValueUsdM = hasBalanceSheet
    ? round1(Math.max(marketCapUsdM * 0.25, marketCapUsdM + debt - cash))
    : null;

  const peRatio =
    snap.netIncomeUsdM !== null && snap.netIncomeUsdM > 0
      ? round1(marketCapUsdM / snap.netIncomeUsdM)
      : null;

  const priceToBook =
    snap.equityUsdM !== null && snap.equityUsdM > 0
      ? round2(marketCapUsdM / snap.equityUsdM)
      : null;

  const evEbitda =
    enterpriseValueUsdM !== null && snap.ebitdaUsdM !== null && snap.ebitdaUsdM > 0
      ? round1(enterpriseValueUsdM / snap.ebitdaUsdM)
      : null;

  const fcfYieldPct =
    snap.fcfUsdM !== null && marketCapUsdM > 0
      ? round1((snap.fcfUsdM / marketCapUsdM) * 100)
      : null;

  const netDebt = debt - cash;
  const netDebtEbitda =
    hasBalanceSheet && snap.ebitdaUsdM !== null && snap.ebitdaUsdM > 0
      ? round1(netDebt / snap.ebitdaUsdM)
      : null;

  // NOPAT / Invested Capital (using standard 21% US statutory tax rate)
  let roicPct: number | null = null;
  if (snap.operatingIncomeUsdM !== null && snap.equityUsdM !== null) {
    const investedCapital = debt + snap.equityUsdM - cash;
    if (investedCapital > 10) {
      const nopat = snap.operatingIncomeUsdM * 0.79;
      roicPct = round1((nopat / investedCapital) * 100);
    }
  }

  return {
    marketCapUsdM,
    enterpriseValueUsdM,
    peRatio: peRatio !== null && peRatio <= 250 ? peRatio : null,
    priceToBook: priceToBook !== null && priceToBook <= 50 ? priceToBook : null,
    evEbitda: evEbitda !== null && evEbitda <= 150 ? evEbitda : null,
    fcfYieldPct: fcfYieldPct !== null && Math.abs(fcfYieldPct) <= 100 ? fcfYieldPct : null,
    roicPct: roicPct !== null && Math.abs(roicPct) <= 150 ? roicPct : null,
    netDebtEbitda: netDebtEbitda !== null && Math.abs(netDebtEbitda) <= 30 ? netDebtEbitda : null,
  };
}

/**
 * Fetches official public-domain SEC EDGAR submissions, Form 4 insider trades & XBRL `companyfacts`
 * (free and legally cleared for commercial financial applications).
 */
export async function fetchSecXbrlSnapshot(
  cik: string,
  companyId = ''
): Promise<XbrlSnapshot> {
  const padded = cik.replace(/^0+/, '').padStart(10, '0');
  const empty: XbrlSnapshot = {
    latestFilingDate: null,
    latestFilingForm: null,
    latestFilingUrl: null,
    revenueUsdM: null,
    revenueGrowthYoyPct: null,
    grossMarginPct: null,
    operatingMarginPct: null,
    operatingIncomeUsdM: null,
    netIncomeUsdM: null,
    ebitdaUsdM: null,
    fcfUsdM: null,
    cashUsdM: null,
    totalDebtUsdM: null,
    equityUsdM: null,
    netDebtEbitda: null,
    dilutedShares: null,
    sharesChangeYoyPct: null,
    recentFilings: [],
    insiderTrades: [],
  };

  try {
    const [subRes, factsRes] = await Promise.all([
      fetch(`https://data.sec.gov/submissions/CIK${padded}.json`, {
        headers: SEC_HEADERS,
        cache: 'no-store',
      }),
      fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`, {
        headers: SEC_HEADERS,
        cache: 'no-store',
      }),
    ]);

    const recentFilings: SecHighlight[] = [];
    let recentSubObj:
      | {
          form?: string[];
          filingDate?: string[];
          accessionNumber?: string[];
          primaryDocument?: string[];
        }
      | undefined;

    if (subRes.ok) {
      const sub = await subRes.json();
      const recent = sub?.filings?.recent;
      recentSubObj = recent;
      const keepForms = new Set(['10-K', '10-Q', '8-K', 'SC 13D', 'SC 13D/A']);
      if (recent?.form?.length) {
        for (let i = 0; i < Math.min(40, recent.form.length) && recentFilings.length < 4; i++) {
          const form = String(recent.form[i]);
          if (!keepForms.has(form)) continue;
          const filedAt = String(recent.filingDate[i]);
          const acc = String(recent.accessionNumber[i]).replace(/-/g, '');
          const doc = String(recent.primaryDocument[i] ?? '');
          const desc = String(recent.primaryDocDescription[i] || `Form ${form}`);
          recentFilings.push({
            filingType: `SEC ${form}`,
            filedAt,
            headline: `Official SEC ${form} (${filedAt}): ${desc}`,
            url: `https://www.sec.gov/Archives/edgar/data/${Number(padded)}/${acc}/${doc}`,
          });
        }
      }
    }

    // Fetch verified open-market SEC Form 4 insider buys & sells
    const insiderTrades = companyId
      ? await fetchRecentForm4Trades(padded, companyId, recentSubObj, 6)
      : [];

    if (!factsRes.ok) {
      return {
        ...empty,
        recentFilings,
        insiderTrades,
        latestFilingDate: recentFilings[0]?.filedAt ?? null,
        latestFilingForm: recentFilings[0]?.filingType ?? null,
        latestFilingUrl: recentFilings[0]?.url ?? null,
      };
    }

    const facts = await factsRes.json();
    const usGaap: UsGaapMap = facts?.facts?.['us-gaap'] ?? {};
    const dei: UsGaapMap = facts?.facts?.['dei'] ?? {};

    const revs = latestAnnualOrQuarterlyValues(usGaap, [
      'RevenueFromContractWithCustomerExcludingAssessedTax',
      'Revenues',
      'SalesRevenueNet',
      'InvestmentIncomeInterest',
      'InvestmentIncomeNet',
      'InterestAndDividendIncomeOperating',
      'GrossInvestmentIncomeOperating',
    ]);
    const grossProfits = latestAnnualOrQuarterlyValues(usGaap, ['GrossProfit']);
    const opIncomes = latestAnnualOrQuarterlyValues(usGaap, [
      'OperatingIncomeLoss',
      'NetInvestmentIncome',
      'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
    ]);
    const netIncomes = latestAnnualOrQuarterlyValues(usGaap, [
      'NetIncomeLoss',
      'NetInvestmentIncome',
      'ProfitLoss',
    ]);
    const daRows = latestAnnualOrQuarterlyValues(usGaap, [
      'DepreciationDepletionAndAmortization',
      'DepreciationAndAmortization',
      'Depreciation',
    ]);
    const ocfRows = latestAnnualOrQuarterlyValues(usGaap, [
      'NetCashProvidedByUsedInOperatingActivities',
      'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations',
    ]);
    const capexRows = latestAnnualOrQuarterlyValues(usGaap, [
      'PaymentsToAcquirePropertyPlantAndEquipment',
      'PaymentsToAcquireProductiveAssets',
      'CapitalExpendituresIncurredButNotYetPaid',
    ]);

    let shares = latestAnnualOrQuarterlyValues(
      usGaap,
      ['WeightedAverageNumberOfDilutedSharesOutstanding', 'CommonStockSharesOutstanding'],
      'shares'
    );
    if (!shares.length) {
      shares = latestAnnualOrQuarterlyValues(dei, ['EntityCommonStockSharesOutstanding'], 'shares');
    }

    // Balance sheet instants
    const cashUsdM = latestInstantUsdM(usGaap, [
      'CashAndCashEquivalentsAtCarryingValue',
      'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
      'Cash',
    ]);
    const longDebt = latestInstantUsdM(usGaap, [
      'DebtLongtermAndShorttermCombinedAmount',
      'LongTermDebtAndCapitalLeaseObligations',
      'LongTermDebt',
      'LongTermDebtNoncurrent',
      'DebtInstrumentCarryingAmount',
      'LineOfCredit',
      'NotesPayable',
    ]);
    const shortDebt = latestInstantUsdM(usGaap, [
      'LongTermDebtCurrent',
      'ShortTermBorrowings',
      'DebtCurrent',
    ]);
    const totalDebtUsdM =
      longDebt !== null
        ? round1(longDebt + (shortDebt !== null && longDebt !== shortDebt ? shortDebt : 0))
        : shortDebt;

    const equityUsdM = latestInstantUsdM(usGaap, [
      'StockholdersEquity',
      'AssetsNet',
      'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
    ]);

    // Annual & YoY revenue growth
    const latestAnnualRev = revs.find((r) => r.days >= 330);
    const priorAnnualRev = latestAnnualRev
      ? revs.find((r) => r.days >= 330 && r.end < latestAnnualRev.end)
      : undefined;

    const latestQRev = revs.find((r) => r.days >= 70 && r.days <= 110);
    const priorYearQRev = latestQRev
      ? revs.find(
          (r) =>
            r.days >= 70 &&
            r.days <= 110 &&
            Math.abs(Date.parse(latestQRev.end) - Date.parse(r.end) - 365 * 86_400_000) <
              45 * 86_400_000
        )
      : undefined;

    let revenueGrowthYoyPct: number | null = null;
    if (latestQRev && priorYearQRev && priorYearQRev.val > 0) {
      revenueGrowthYoyPct = round1(((latestQRev.val - priorYearQRev.val) / priorYearQRev.val) * 100);
    } else if (latestAnnualRev && priorAnnualRev && priorAnnualRev.val > 0) {
      revenueGrowthYoyPct = round1(
        ((latestAnnualRev.val - priorAnnualRev.val) / priorAnnualRev.val) * 100
      );
    }

    const revRef = latestAnnualRev ?? latestQRev;
    const gpRef = revRef
      ? grossProfits.find((g) => g.end === revRef.end && Math.abs(g.days - revRef.days) < 20)
      : undefined;
    const opRef = revRef
      ? opIncomes.find((o) => o.end === revRef.end && Math.abs(o.days - revRef.days) < 20)
      : undefined;

    const grossMarginPct =
      revRef && gpRef && revRef.val > 0 ? round1((gpRef.val / revRef.val) * 100) : null;
    const operatingMarginPct =
      revRef && opRef && revRef.val > 0 ? round1((opRef.val / revRef.val) * 100) : null;

    const revenueUsdM = latestAnnualUsdM(revs);
    const operatingIncomeUsdM = latestAnnualUsdM(opIncomes);
    const netIncomeUsdM = latestAnnualUsdM(netIncomes);
    const daUsdM = latestAnnualUsdM(daRows);
    const ebitdaUsdM =
      operatingIncomeUsdM !== null
        ? round1(operatingIncomeUsdM + (daUsdM !== null && daUsdM > 0 ? daUsdM : 0))
        : null;

    const ocfUsdM = latestAnnualUsdM(ocfRows);
    const capexUsdM = latestAnnualUsdM(capexRows);
    const fcfUsdM =
      ocfUsdM !== null
        ? round1(ocfUsdM - (capexUsdM !== null ? Math.abs(capexUsdM) : 0))
        : null;

    const netDebtEbitda =
      totalDebtUsdM !== null && ebitdaUsdM !== null && ebitdaUsdM > 0
        ? round1((totalDebtUsdM - (cashUsdM ?? 0)) / ebitdaUsdM)
        : null;

    const latestShares = shares[0];
    const priorYearShares = latestShares
      ? shares.find(
          (s) =>
            Math.abs(Date.parse(latestShares.end) - Date.parse(s.end) - 365 * 86_400_000) <
            60 * 86_400_000
        )
      : undefined;
    const sharesChangeYoyPct =
      latestShares && priorYearShares && priorYearShares.val > 0
        ? round2(((latestShares.val - priorYearShares.val) / priorYearShares.val) * 100)
        : null;

    return {
      latestFilingDate: recentFilings[0]?.filedAt ?? revRef?.filed ?? null,
      latestFilingForm: recentFilings[0]?.filingType ?? revRef?.form ?? null,
      latestFilingUrl: recentFilings[0]?.url ?? null,
      revenueUsdM,
      revenueGrowthYoyPct,
      grossMarginPct,
      operatingMarginPct,
      operatingIncomeUsdM,
      netIncomeUsdM,
      ebitdaUsdM,
      fcfUsdM,
      cashUsdM,
      totalDebtUsdM,
      equityUsdM,
      netDebtEbitda,
      dilutedShares: latestShares ? latestShares.val : null,
      sharesChangeYoyPct,
      recentFilings,
      insiderTrades,
    };
  } catch {
    return empty;
  }
}

/**
 * Pure, unit-testable claim evaluator: compares a falsifiable ThesisClaim against
 * observed SEC XBRL metrics to assign `on_track`, `watch`, `broken`, or `unresolved`.
 */
export function evaluateThesisClaim(
  claim: ThesisClaim,
  observedMetrics: Record<string, number | null>,
  filingUrl: string | null,
  filingDate: string | null
): ThesisClaim {
  if (!claim.metricKey || !claim.operator || claim.operator === 'event' || claim.targetValue === null) {
    return claim;
  }

  const observed = observedMetrics[claim.metricKey];
  if (observed === null || observed === undefined || Number.isNaN(observed)) {
    return claim;
  }

  let status: ClaimStatus = 'unresolved';
  const target = claim.targetValue;
  const margin = Math.max(1.5, Math.abs(target) * 0.15);

  if (claim.operator === '>=' || claim.operator === '>') {
    const passed = claim.operator === '>=' ? observed >= target : observed > target;
    if (passed) status = 'on_track';
    else if (observed >= target - margin) status = 'watch';
    else status = 'broken';
  } else if (claim.operator === '<=' || claim.operator === '<') {
    const passed = claim.operator === '<=' ? observed <= target : observed < target;
    if (passed) status = 'on_track';
    else if (observed <= target + margin) status = 'watch';
    else status = 'broken';
  }

  return {
    ...claim,
    status,
    latestObservedValue: observed,
    latestEvidenceSummary: `Latest SEC XBRL reports ${claim.metricKey} = ${observed} (threshold ${claim.operator} ${target}).`,
    latestFilingUrl: filingUrl ?? claim.latestFilingUrl,
    latestFilingDate: filingDate ?? claim.latestFilingDate,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Rolls claim statuses up into one pitch-level health.
 * One failed claim breaks a pitch when that claim was written for the pitch. The standard
 * guardrails are generic, so a single failure is only pressure; it takes two to call it broken.
 */
export function computeThesisHealth(claims: ThesisClaim[]): ThesisHealth {
  if (!claims.length) return 'pending_filings';
  const count = (status: ClaimStatus) => claims.filter((c) => c.status === status).length;
  const achieved = count('achieved');
  const breaksAt = claims.some((c) => c.origin !== 'standard') ? 1 : 2;

  if (count('broken') >= breaksAt) return 'broken';
  if (achieved === claims.length) return 'played_out';
  if (count('broken') + count('watch') >= 1) return 'under_pressure';
  if (count('on_track') + achieved >= 1) return 'intact';
  return 'pending_filings';
}
