import type {
  ClaimStatus,
  InsiderTrade,
  SecHighlight,
  ThesisClaim,
  ThesisHealth,
} from '@/lib/types';
import { COUNTRY_CODES, sectorFromSic, type SectorName } from '@/data/company-profiles';
import { fetchFilingNotes, type FilingNotes } from '@/engine/filing-notes';
import { fetchRecentForm4Trades, type RecentSubmissions } from '@/engine/form4-ingestor';
import { secFetch } from '@/engine/sec-universe';

/** Amounts are in millions of `currency`, whatever the field is called. Null means the filings do not support a figure. */
export interface XbrlFundamentals {
  /** Left out for US dollars. */
  currency?: string;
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
  dilutedShares: number | null;
  sharesChangeYoyPct: number | null;
}

export interface IssuerProfile {
  sector: SectorName | null;
  industry: string | null;
  country: { name: string; code: string } | null;
}

/** A null part could not be fetched, so the caller must keep what it already has. */
export interface SecSnapshot {
  /** The file the figures came from, for readers that need more than the latest ones. */
  facts: CompanyFacts | null;
  fundamentals: XbrlFundamentals | null;
  filings: { recent: SecHighlight[]; periodic: SecHighlight | null; reports: { form: string; filedAt: string }[] } | null;
  issuer: IssuerProfile | null;
  insiderTrades: InsiderTrade[] | null;
  notes: FilingNotes | null;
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

type XbrlFactRow = {
  val: number;
  end: string;
  start?: string;
  form?: string;
  filed?: string;
};

type ConceptMap = Record<string, { units?: Record<string, XbrlFactRow[]> }>;

export interface CompanyFacts {
  facts?: { 'us-gaap'?: ConceptMap; 'ifrs-full'?: ConceptMap; dei?: ConceptMap };
}

export interface Period {
  /** As most recently filed. */
  val: number;
  /** As first filed, on the same basis as the reports of its time. */
  firstVal: number;
  /** Equal to `end` for balance-sheet figures. */
  start: string;
  end: string;
  days: number;
  form: string;
  /** The day the figure first became public. */
  filed: string;
  /** A later filing changed this figure materially, usually because a division was sold. */
  restated: boolean;
}

/** Other forms can carry pro forma or partial figures. */
const PERIODIC_FORM = /^(10-KT?|10-QT?|20-F|40-F|6-K)(\/A)?$/;
const ANNUAL_FORM = /^(10-KT?|20-F|40-F)/;
const FOREIGN_FORM = /^(20-F|40-F|6-K)/;
export const DAY_MS = 86_400_000;
export const MAX_FACT_AGE_DAYS = 550; // about 18 months

export const shiftDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
/** Fiscal calendars of 52 and 53 weeks end on slightly different dates each year. */
const near = (a: string, b: string, tolerance = 10) => Math.abs(daysBetween(a, b)) <= tolerance;
const differs = (a: number, b: number, share: number) => Math.abs(a - b) > Math.abs(b) * share;
export const isYear = (p: Period) => p.days >= 350 && p.days <= 380;
const isQuarter = (p: Period) => p.days >= 75 && p.days <= 115;
export const toUsdM = (v: number) => round1(v / 1_000_000);

/** Every period reported under one tag. Newest and longest first. */
function readConcept(map: ConceptMap, concept: string, unit: string): Period[] {
  const rows = (map[concept]?.units?.[unit] ?? [])
    .filter((r) => typeof r.val === 'number' && r.end && PERIODIC_FORM.test(r.form ?? ''))
    .sort((a, b) => (a.filed ?? '').localeCompare(b.filed ?? ''));
  const byPeriod = new Map<string, Period>();
  for (const r of rows) {
    const start = r.start ?? r.end;
    const earlier = byPeriod.get(`${start}:${r.end}`);
    byPeriod.set(`${start}:${r.end}`, {
      val: r.val,
      firstVal: earlier?.firstVal ?? r.val,
      start,
      end: r.end,
      days: daysBetween(start, r.end),
      form: r.form!,
      filed: earlier?.filed ?? r.filed ?? r.end,
      restated: !!earlier && (earlier.restated || differs(r.val, earlier.val, 0.02)),
    });
  }
  return withYearsNamed([...byPeriod.values()]).sort((a, b) => b.end.localeCompare(a.end) || b.days - a.days);
}

/**
 * Some annual reports file the year's total with the dates of the last quarter, which makes that quarter look four times
 * as large. It is the year when the year itself holds the same figure, or else when it is about four thirds of the nine
 * months before.
 */
function withYearsNamed(rows: Period[]): Period[] {
  return rows.flatMap((p) => {
    if (!isQuarter(p) || !ANNUAL_FORM.test(p.form)) return [p];
    const soFar = rows.find((r) => r.end === shiftDays(p.start, -1) && r.days > 240 && r.days < 300);
    if (!soFar?.val) return [p];
    const year = rows.find((r) => r.end === p.end && isYear(r));
    if (year) return Math.abs(year.val - p.val) <= Math.abs(year.val) * 0.001 ? [] : [p];
    const share = p.val / soFar.val;
    return share > 1.25 && share < 1.42 ? [{ ...p, start: soFar.start, days: daysBetween(soFar.start, p.end) }] : [p];
  });
}

const samePeriod = (a: Period, b: Period) => a.start === b.start && a.end === b.end;

/**
 * Filers abandon tags, so the first listed tag with any rows may have stopped years ago. This takes
 * the tag with the most recent period (ties go to the order listed) and ignores anything older than
 * `cutoff`. Some filers use one tag in the 10-K and another in the 10-Q; periods the chosen tag
 * lacks are filled from another tag only when the two agree on every period both report.
 */
function selectConcept(
  map: ConceptMap,
  concepts: string[],
  cutoff: string,
  unit = 'USD'
): Period[] {
  const series = concepts.map((c) => readConcept(map, c, unit)).filter((rows) => rows.length > 0);
  const best = series.reduce<Period[] | null>((a, b) => (a && a[0].end >= b[0].end ? a : b), null);
  if (!best || best[0].end < cutoff) return [];

  const merged = [...best];
  for (const other of series) {
    const shared = other.flatMap((o) => best.filter((b) => samePeriod(b, o)).map((b) => [o.val, b.val]));
    if (!shared.length || shared.some(([o, b]) => differs(o, b, 0.01))) continue;
    merged.push(...other.filter((o) => !merged.some((m) => samePeriod(m, o))));
  }
  return merged.sort((a, b) => b.end.localeCompare(a.end) || b.days - a.days);
}

/** Adds two figures where both cover the same period. */
function addPeriods(a: Period[], b: Period[]): Period[] {
  return a.flatMap((x) => {
    const y = b.find((p) => samePeriod(p, x));
    if (!y) return [];
    return [{ ...x, val: x.val + y.val, firstVal: x.firstVal + y.firstVal, restated: x.restated || y.restated }];
  });
}

/**
 * The twelve months ending on `end`: a reported fiscal year, or the last fiscal year plus this year
 * to date minus the same stretch a year earlier. That stretch must be on the basis of the fiscal year
 * it is part of. A division sold this year is still in both as first filed. One sold before the
 * annual report is only in the stretch, which shows in the year before being restated as well; then
 * there is no answer, unless the restatement was too small to matter.
 */
function twelveMonths(rows: Period[], end: string): number | null {
  const atEnd = rows.filter((r) => r.end === end);
  const year = atEnd.find(isYear);
  if (year) return year.val;
  const toDate = atEnd[0];
  if (!toDate || toDate.days < 75 || toDate.restated) return null;
  const lastYear = rows.find((r) => isYear(r) && near(r.end, shiftDays(toDate.start, -1), 4));
  const before = rows.find(
    (r) => near(r.start, shiftDays(toDate.start, -365)) && near(r.end, shiftDays(end, -365)) && !isYear(r)
  );
  if (!lastYear || !before) return null;
  let subtract = before.val;
  if (before.restated && !lastYear.restated) {
    const yearBefore = rows.find((r) => isYear(r) && near(r.end, shiftDays(lastYear.end, -365)));
    if (yearBefore?.restated && differs(before.val, before.firstVal, 0.1)) return null;
    subtract = before.firstVal;
  }
  return lastYear.val + toDate.val - subtract;
}

/** Twelve-month values of several figures at the latest period end where all of them exist. */
function twelveMonthsTogether(cutoff: string, ...series: Period[][]): number[] | null {
  for (const end of new Set(series[0].map((r) => r.end))) {
    if (end < cutoff) return null;
    const values = series.map((rows) => twelveMonths(rows, end));
    if (values.every((v): v is number => v !== null)) return values;
  }
  return null;
}

/** Share of revenue. A new listing without a full year uses the longest stretch both figures cover. */
function marginPct(cutoff: string, numerator: Period[], revenue: Period[]): number | null {
  let pair = twelveMonthsTogether(cutoff, numerator, revenue);
  if (!pair) {
    const den = revenue.find((r) => r.end >= cutoff && numerator.some((n) => samePeriod(n, r)));
    pair = den ? [numerator.find((n) => samePeriod(n, den))!.val, den.val] : null;
  }
  return pair && pair[1] > 0 ? round1((pair[0] / pair[1]) * 100) : null;
}

/**
 * The quarter ending on `end`. Annual reports omit the fourth, and cash flow statements only give the
 * year to date, so a missing quarter is the longer stretch minus the one that stops a quarter earlier.
 */
export function quarter(rows: Period[], end: string): Period | null {
  const atEnd = rows.filter((r) => r.end === end);
  const direct = atEnd.find(isQuarter);
  if (direct) return direct;
  for (const longer of atEnd.filter((r) => r.days > 115 && r.days <= 380)) {
    const before = rows.find((r) => r.start === longer.start && isQuarter({ ...r, days: longer.days - r.days }));
    if (!before || longer.restated || before.restated) continue;
    const val = longer.val - before.val;
    return { ...longer, start: shiftDays(before.end, 1), days: longer.days - before.days, val, firstVal: val };
  }
  return null;
}

/**
 * Latest quarter against the same quarter a year earlier, or full years when quarters are missing or
 * one of them has an extra week, which alone adds about 8% to a quarter.
 */
function growthYoyPct(rows: Period[]): number | null {
  const end = rows[0]?.end;
  const priorEnd = end && rows.find((r) => near(r.end, shiftDays(end, -365)))?.end;
  if (!end || !priorEnd) return null;
  const change = (now?: Period | null, then?: Period | null) =>
    now && then && then.val > 0 ? round1(((now.val - then.val) / then.val) * 100) : null;
  const now = quarter(rows, end);
  const then = quarter(rows, priorEnd);
  const sameLength = now && then && Math.abs(now.days - then.days) <= 4;
  return (
    (sameLength ? change(now, then) : null) ??
    change(
      rows.find((r) => r.end === end && isYear(r)),
      rows.find((r) => r.end === priorEnd && isYear(r))
    )
  );
}

/** Latest balance-sheet figure, in raw dollars. */
const latest = (rows: Period[]): Period | null => rows[0] ?? null;

function totalDebt({ map, currency }: Accounts, cutoff: string): number | null {
  const pick = (...concepts: string[]) => selectConcept(map, concepts, cutoff, currency);
  const everything = latest(pick('DebtLongtermAndShorttermCombinedAmount', 'DebtAndCapitalLeaseObligations', 'Borrowings'));
  // These two already include the current portion, so it must not be added again.
  const longTerm = latest(pick('LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities', 'LongTermDebt'));
  const noncurrent = latest(
    pick(
      'LongTermDebtNoncurrent',
      'LongTermDebtAndCapitalLeaseObligations',
      'ConvertibleDebtNoncurrent',
      'LongTermNotesPayable',
      'LongtermBorrowings',
      'NoncurrentPortionOfNoncurrentBorrowings'
    )
  );
  const end = [everything, longTerm, noncurrent].map((p) => p?.end ?? '').sort().pop();
  const at = (rows: Period[]) => rows.find((r) => r.end === (end || rows[0].end))?.val ?? 0;
  if (end && everything?.end === end) return everything.val;

  const current = at(pick('LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent', 'ConvertibleDebtCurrent', 'CurrentPortionOfLongtermBorrowings'));
  const borrowings = at(pick('ShortTermBorrowings', 'ShorttermBorrowings'));
  const dueWithinYear = Math.max(at(pick('DebtCurrent', 'CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings')), current + borrowings);
  if (end) {
    return Math.max(
      longTerm?.end === end ? longTerm.val + borrowings : 0,
      noncurrent?.end === end ? noncurrent.val + dueWithinYear : 0
    );
  }
  return dueWithinYear || (latest(pick('DebtInstrumentCarryingAmount', 'NotesPayable', 'LineOfCredit'))?.val ?? null);
}

interface Accounts {
  map: ConceptMap;
  currency: string;
}

/** Tags that nearly every company files, to tell which accounts and which money it reports in. */
const TELLTALE = [
  'Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'NetIncomeLoss', 'NetCashProvidedByUsedInOperatingActivities',
  'Revenue', 'RevenueFromContractsWithCustomers', 'ProfitLoss', 'ProfitLossAttributableToOwnersOfParent', 'CashFlowsFromUsedInOperatingActivities',
];

/**
 * Foreign companies report under international standards, in their own money, or both. Some add a dollar
 * translation of the last year only, at that day's rate, which would make a falling currency look like
 * falling sales. So the money with the most recent figures counts, and dollars only win a tie.
 */
export function chooseAccounts(file: CompanyFacts, cutoff: string): Accounts {
  const maps = [file.facts?.['us-gaap'], file.facts?.['ifrs-full']].filter((m): m is ConceptMap => !!m);
  let best: (Accounts & { rows: number }) | null = null;
  for (const map of maps) {
    const rows = new Map<string, number>();
    for (const concept of TELLTALE) {
      for (const unit of Object.keys(map[concept]?.units ?? {})) {
        if (!/^[A-Z]{3}$/.test(unit)) continue;
        const ends = map[concept].units![unit].filter((r) => PERIODIC_FORM.test(r.form ?? '')).map((r) => r.end);
        if (!ends.some((end) => end >= cutoff)) continue;
        // Counted as often as it was filed: each report repeats the past years, but translates only the last.
        rows.set(unit, (rows.get(unit) ?? 0) + ends.filter((end) => end >= shiftDays(cutoff, -400)).length);
      }
    }
    for (const [currency, count] of rows) {
      if (!best || count > best.rows || (count === best.rows && currency === 'USD')) best = { map, currency, rows: count };
    }
  }
  return best ?? { map: maps[0] ?? {}, currency: 'USD' };
}

/** Every reported period of each figure we use, under the tag the company files today. */
export function readSeries(file: CompanyFacts, cutoff: string, accounts = chooseAccounts(file, cutoff)) {
  const { map: usGaap, currency } = accounts;
  const pick = (...concepts: string[]) => selectConcept(usGaap, concepts, cutoff, currency);

  // `Revenues` comes first because it is the total; the contract tags leave out lease, interest and
  // premium income. Interest earned on idle cash is not revenue, so those tags are not listed.
  const revenue = pick(
    'Revenues',
    'RevenuesNetOfInterestExpense',
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
    'SalesRevenueNet',
    'GrossInvestmentIncomeOperating',
    'InterestAndDividendIncomeOperating',
    'Revenue',
    'RevenueFromContractsWithCustomers'
  );
  let operatingIncome = pick('OperatingIncomeLoss', 'NetInvestmentIncome', 'ProfitLossFromOperatingActivities');
  if (!operatingIncome.length) {
    // Some filers report no operating line. Pretax income alone would count interest as a cost.
    operatingIncome = addPeriods(
      pick(
        'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
        'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments'
      ),
      pick('InterestExpense', 'InterestAndDebtExpense', 'InterestExpenseNonoperating')
    );
    // Above this it is mostly property gains or, for a lender, the cost of its funding.
    if ((marginPct(cutoff, operatingIncome, revenue) ?? 0) > 60) operatingIncome = [];
  }
  let depreciation = pick(
    'DepreciationDepletionAndAmortization',
    'DepreciationAndAmortization',
    'DepreciationAmortizationAndAccretionNet',
    'AdjustmentsForDepreciationAndAmortisationExpense',
    'DepreciationAndAmortisationExpense'
  );
  if (!depreciation.length) {
    const amortization = pick('AmortizationOfIntangibleAssets');
    depreciation = pick('Depreciation');
    if (amortization.length) depreciation = addPeriods(depreciation, amortization);
  }
  const operatingCash = pick(
    'NetCashProvidedByUsedInOperatingActivities',
    'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations',
    'CashFlowsFromUsedInOperatingActivities'
  );
  const capex = pick(
    'PaymentsToAcquirePropertyPlantAndEquipment',
    'PaymentsToAcquireProductiveAssets',
    'PaymentsToAcquireOtherPropertyPlantAndEquipment',
    'PaymentsForCapitalImprovements',
    'PaymentsToAcquireOtherProductiveAssets',
    'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities',
    'PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets'
  );

  let shares = selectConcept(
    usGaap,
    [
      'WeightedAverageNumberOfDilutedSharesOutstanding',
      'WeightedAverageNumberOfShareOutstandingBasicAndDiluted',
      'CommonStockSharesOutstanding',
      'AdjustedWeightedAverageShares',
      'WeightedAverageShares',
    ],
    cutoff,
    'shares'
  );
  if (!shares.length) {
    shares = selectConcept(file.facts?.dei ?? {}, ['EntityCommonStockSharesOutstanding'], cutoff, 'shares');
  }
  return {
    revenue,
    operatingIncome,
    depreciation,
    operatingCash,
    capex,
    grossProfit: pick('GrossProfit'),
    netIncome: pick('NetIncomeLoss', 'NetInvestmentIncome', 'ProfitLossAttributableToOwnersOfParent', 'ProfitLoss'),
    cash: pick(
      'CashAndCashEquivalentsAtCarryingValue',
      'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
      'Cash',
      'CashAndCashEquivalents'
    ),
    equity: pick(
      'StockholdersEquity',
      'AssetsNet',
      'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
      'EquityAttributableToOwnersOfParent',
      'Equity'
    ),
    shares,
    dividends: pick(
      'PaymentsOfDividendsCommonStock',
      'PaymentsOfOrdinaryDividends',
      'PaymentsOfDividends',
      'PaymentsOfDividendsAndDividendEquivalentsOnCommonStockAndRestrictedStockUnits',
      'PaymentsOfCapitalDistribution',
      'DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities',
      'DividendsPaidClassifiedAsFinancingActivities',
      'DividendsPaidOrdinaryShares'
    ),
    dividendPerShare: selectConcept(
      usGaap,
      ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid', 'DividendsPaidOrdinarySharesPerShare'],
      cutoff,
      `${currency}/shares`
    ),
  };
}

/** Pure reader of an EDGAR `companyfacts` file. `asOf` is the date the figures are judged from. */
export function readFundamentals(file: CompanyFacts, asOf: string): XbrlFundamentals {
  const cutoff = shiftDays(asOf.slice(0, 10), -MAX_FACT_AGE_DAYS);
  const accounts = chooseAccounts(file, cutoff);
  const { revenue, operatingIncome, depreciation, operatingCash, capex, grossProfit, netIncome, shares, ...balance } =
    readSeries(file, cutoff, accounts);
  const isDollars = accounts.currency === 'USD';

  const single = (rows: Period[]) => twelveMonthsTogether(cutoff, rows)?.[0] ?? null;
  // A shell that merged with a business reports zero for its last year as a shell.
  let revenueUsd = single(revenue);
  if (revenueUsd === 0 && revenue[0].val !== 0) revenueUsd = null;
  const operatingIncomeUsd = single(operatingIncome);
  const netIncomeUsd = single(netIncome);
  const ebitdaParts = twelveMonthsTogether(cutoff, operatingIncome, depreciation);
  const fcfParts = twelveMonthsTogether(cutoff, operatingCash, capex);
  const ebitdaUsdM = ebitdaParts ? toUsdM(ebitdaParts[0] + ebitdaParts[1]) : null;

  const cash = latest(balance.cash);
  const equity = latest(balance.equity);
  const debt = totalDebt(accounts, cutoff);
  // The shortest period is the latest quarter; the year-to-date average lags it.
  const latestShares = shares.filter((s) => s.end === shares[0].end).pop() ?? null;
  const priorShares =
    latestShares &&
    shares.find((s) => near(s.end, shiftDays(latestShares.end, -365)) && Math.abs(s.days - latestShares.days) <= 10);

  return {
    ...(!isDollars && { currency: accounts.currency }),
    revenueUsdM: revenueUsd === null ? null : toUsdM(revenueUsd),
    revenueGrowthYoyPct: growthYoyPct(revenue),
    grossMarginPct: marginPct(cutoff, grossProfit, revenue),
    operatingMarginPct: marginPct(cutoff, operatingIncome, revenue),
    operatingIncomeUsdM: operatingIncomeUsd === null ? null : toUsdM(operatingIncomeUsd),
    netIncomeUsdM: netIncomeUsd === null ? null : toUsdM(netIncomeUsd),
    ebitdaUsdM,
    fcfUsdM: fcfParts ? toUsdM(fcfParts[0] - Math.abs(fcfParts[1])) : null,
    cashUsdM: cash && toUsdM(cash.val),
    totalDebtUsdM: debt === null ? null : toUsdM(debt),
    equityUsdM: equity && toUsdM(equity.val),
    // Foreign filers count ordinary shares while the US price is per ADS, so the two do not multiply.
    // Nor can a dollar price be set against profits in another currency.
    dilutedShares: latestShares && isDollars && !FOREIGN_FORM.test(latestShares.form) ? latestShares.val : null,
    sharesChangeYoyPct:
      // A tenfold change is a merger or a change of unit, not dilution.
      latestShares && priorShares && latestShares.val < priorShares.val * 10 && priorShares.val < latestShares.val * 10
        ? round2(((latestShares.val - priorShares.val) / priorShares.val) * 100)
        : null,
  };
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
    XbrlFundamentals,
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
  const hasMarketCap = marketCapUsdM > 1;
  const cash = snap.cashUsdM ?? 0;
  const debt = snap.totalDebtUsdM ?? 0;
  const hasBalanceSheet = snap.cashUsdM !== null || snap.totalDebtUsdM !== null;
  const enterpriseValueUsdM = hasBalanceSheet && hasMarketCap
    ? round1(marketCapUsdM + debt - cash)
    : null;

  const peRatio =
    hasMarketCap && snap.netIncomeUsdM !== null && snap.netIncomeUsdM > 0
      ? round1(marketCapUsdM / snap.netIncomeUsdM)
      : null;

  const priceToBook =
    hasMarketCap && snap.equityUsdM !== null && snap.equityUsdM > 0
      ? round2(marketCapUsdM / snap.equityUsdM)
      : null;

  const evEbitda =
    enterpriseValueUsdM !== null && enterpriseValueUsdM > 0 && snap.ebitdaUsdM !== null && snap.ebitdaUsdM > 0
      ? round1(enterpriseValueUsdM / snap.ebitdaUsdM)
      : null;

  const fcfYieldPct =
    hasMarketCap && snap.fcfUsdM !== null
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

const HIGHLIGHT_FORM = /^(10-K|10-Q|20-F|40-F|6-K|8-K|SC 13D(\/A)?|SCHEDULE 13D(\/A)?)$/;

/**
 * The four latest filings worth showing, always including the report the reported metrics come from.
 * A 6-K only counts as that report when it carries XBRL; most are press releases.
 */
export function readFilings(cik: string, recent: RecentSubmissions) {
  const all = (recent.form ?? []).map((form, i) => {
    const filedAt = String(recent.filingDate?.[i] ?? '');
    const accession = String(recent.accessionNumber?.[i] ?? '').replace(/-/g, '');
    const highlight: SecHighlight = {
      filingType: `SEC ${form}`,
      filedAt,
      headline: `Official SEC ${form} (${filedAt}): ${recent.primaryDocDescription?.[i] || `Form ${form}`}`,
      url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession}/${recent.primaryDocument?.[i] ?? ''}`,
    };
    return { form, isPeriodic: /^(10-[KQ]|20-F|40-F)$/.test(form) || (form === '6-K' && recent.isXBRL?.[i] === 1), highlight };
  });
  const periodic = all.find((f) => f.isPeriodic)?.highlight ?? null;
  const highlights = all.filter((f) => HIGHLIGHT_FORM.test(f.form)).slice(0, 4).map((f) => f.highlight);
  if (periodic && !highlights.includes(periodic)) highlights.splice(3, 1, periodic);
  // Six quarters reach back past the same report a year ago, which is the best guide to the next one.
  const reports = all.filter((f) => f.isPeriodic).slice(0, 6).map((f) => ({ form: f.form, filedAt: f.highlight.filedAt }));
  return { recent: highlights, periodic, reports };
}

/** Country names as EDGAR spells them, where that differs from common usage. */
const EDGAR_COUNTRY_NAMES: Record<string, string> = {
  'Korea, Republic of': 'South Korea',
  'Virgin Islands, British': 'British Virgin Islands',
  'Viet Nam': 'Vietnam',
  'Czech Republic': 'Czechia',
};
const COUNTRY_CODE_BY_NAME = new Map(Object.entries({ ...COUNTRY_CODES, 'Hong Kong': 'HK', Turkey: 'TR' }));
const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
for (let i = 0; i < 26 * 26; i += 1) {
  const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26));
  const name = regionNames.of(code);
  if (name && !COUNTRY_CODE_BY_NAME.has(name)) COUNTRY_CODE_BY_NAME.set(name, code);
}

/** EDGAR writes "CA" for a US state, and "Ontario, Canada" or "Ireland" for an address abroad. */
function readCountry(description: string | null | undefined): IssuerProfile['country'] {
  if (!description) return null;
  if (/^[A-Z]{2}$/.test(description)) return { name: 'United States', code: 'US' };
  const name = EDGAR_COUNTRY_NAMES[description] ?? description.split(',').pop()!.trim();
  return { name, code: COUNTRY_CODE_BY_NAME.get(name) ?? '' };
}

export function readIssuer(submissions: {
  sic?: string;
  sicDescription?: string;
  addresses?: { business?: { stateOrCountryDescription?: string | null; country?: string | null } };
}): IssuerProfile {
  const address = submissions.addresses?.business;
  return {
    sector: sectorFromSic(submissions.sic),
    industry: submissions.sicDescription?.replace(/\s+/g, ' ').trim() || null,
    country: readCountry(address?.stateOrCountryDescription || address?.country),
  };
}

/**
 * Fetches official public-domain SEC EDGAR submissions, Form 4 insider trades & XBRL `companyfacts`
 * (free and legally cleared for commercial financial applications).
 */
export async function fetchSecSnapshot(
  cik: string,
  companyId: string,
  known: {
    trades?: InsiderTrade[];
    /** Insider filings from before this day were read already. */
    tradesSince?: string;
    notes?: FilingNotes;
    /** The day of the newest report already read. Its figures are not downloaded again. */
    reportedOn?: string;
    /** The most filings to open in one go, for a page that somebody is waiting for. */
    limit?: number;
    onFail?: () => void;
  } = {}
): Promise<SecSnapshot> {
  const padded = cik.replace(/^0+/, '').padStart(10, '0');
  const snapshot: SecSnapshot = { facts: null, fundamentals: null, filings: null, issuer: null, insiderTrades: null, notes: null };

  const readFacts = async () => {
    const res = await secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`);
    // 404 is an answer: the company has never filed XBRL. Anything else is an outage.
    if (!res.ok && res.status !== 404) return known.onFail?.();
    snapshot.facts = res.ok ? ((await res.json()) as CompanyFacts) : {};
    snapshot.fundamentals = readFundamentals(snapshot.facts, new Date().toISOString());
  };
  const readSubmissions = async () => {
    const res = await secFetch(`https://data.sec.gov/submissions/CIK${padded}.json`);
    if (!res.ok) return known.onFail?.();
    const submissions = await res.json();
    const recent: RecentSubmissions = submissions?.filings?.recent ?? {};
    snapshot.filings = readFilings(padded, recent);
    snapshot.issuer = readIssuer(submissions);
    [snapshot.insiderTrades, snapshot.notes] = await Promise.all([
      fetchRecentForm4Trades(padded, companyId, recent, known.trades, known.limit, known.tradesSince, known.onFail),
      fetchFilingNotes(padded, recent, new Date().toISOString(), known.notes, known.limit, known.onFail),
    ]);
  };
  const settle = async (...reads: Promise<void>[]) => {
    for (const r of await Promise.allSettled(reads)) if (r.status === 'rejected') known.onFail?.();
  };
  if (known.reportedOn) {
    await settle(readSubmissions());
    if (snapshot.filings?.reports[0]?.filedAt === known.reportedOn) return snapshot;
    await settle(readFacts());
  } else {
    await settle(readFacts(), readSubmissions());
  }
  return snapshot;
}

/**
 * Pure, unit-testable claim evaluator: compares a falsifiable ThesisClaim against
 * observed SEC XBRL metrics to assign `on_track`, `watch`, `broken`, or `unresolved`.
 * A metric that is null has no usable value in the filings, so an earlier grade is withdrawn.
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
  if (observed === undefined) return claim;
  if (observed === null || Number.isNaN(observed)) {
    return {
      ...claim,
      status: 'unresolved',
      latestObservedValue: null,
      latestEvidenceSummary: null,
      latestFilingUrl: null,
      latestFilingDate: null,
      updatedAt: new Date().toISOString(),
    };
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
    latestFilingUrl: filingUrl,
    latestFilingDate: filingDate,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Rolls claim statuses up into one pitch-level health.
 * One failed claim breaks a pitch when it is about this pitch: said by the author, or picked for it.
 * The standard guardrails are generic, so a single failure is only pressure; it takes two to break it.
 */
export function computeThesisHealth(claims: ThesisClaim[]): ThesisHealth {
  if (!claims.length) return 'pending_filings';
  const count = (status: ClaimStatus) => claims.filter((c) => c.status === status).length;
  const achieved = count('achieved');
  const isOwnBroken = claims.some((c) => c.origin !== 'standard' && c.status === 'broken');

  if (isOwnBroken || count('broken') >= 2) return 'broken';
  if (achieved === claims.length) return 'played_out';
  if (count('broken') + count('watch') >= 1) return 'under_pressure';
  if (count('on_track') + achieved >= 1) return 'intact';
  return 'pending_filings';
}
