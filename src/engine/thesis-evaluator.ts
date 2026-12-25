import type { ClaimStatus, SecHighlight, ThesisClaim, ThesisHealth } from '@/lib/types';

export interface XbrlSnapshot {
  latestFilingDate: string | null;
  latestFilingForm: string | null;
  latestFilingUrl: string | null;
  revenueUsdM: number | null;
  revenueGrowthYoyPct: number | null;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  netDebtEbitda: number | null;
  dilutedShares: number | null;
  sharesChangeYoyPct: number | null;
  recentFilings: SecHighlight[];
}

const SEC_HEADERS = {
  'User-Agent':
    process.env.SEC_USER_AGENT ||
    'StockPitches.com Research Engine (research@stockpitches.com)',
  Accept: 'application/json',
};

function latestAnnualOrQuarterlyValues(
  usGaap: Record<string, { units?: Record<string, Array<{ val: number; end: string; start?: string; form?: string; filed?: string; frame?: string }>> }>,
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

/**
 * Fetches official public-domain SEC EDGAR submissions & XBRL `companyfacts`
 * (free and legally cleared for commercial financial applications).
 */
export async function fetchSecXbrlSnapshot(cik: string): Promise<XbrlSnapshot> {
  const padded = cik.replace(/^0+/, '').padStart(10, '0');
  const empty: XbrlSnapshot = {
    latestFilingDate: null,
    latestFilingForm: null,
    latestFilingUrl: null,
    revenueUsdM: null,
    revenueGrowthYoyPct: null,
    grossMarginPct: null,
    operatingMarginPct: null,
    netDebtEbitda: null,
    dilutedShares: null,
    sharesChangeYoyPct: null,
    recentFilings: [],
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
    if (subRes.ok) {
      const sub = await subRes.json();
      const recent = sub?.filings?.recent;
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

    if (!factsRes.ok) {
      return {
        ...empty,
        recentFilings,
        latestFilingDate: recentFilings[0]?.filedAt ?? null,
        latestFilingForm: recentFilings[0]?.filingType ?? null,
        latestFilingUrl: recentFilings[0]?.url ?? null,
      };
    }

    const facts = await factsRes.json();
    const usGaap = facts?.facts?.['us-gaap'] ?? {};

    const revs = latestAnnualOrQuarterlyValues(usGaap, [
      'RevenueFromContractWithCustomerExcludingAssessedTax',
      'Revenues',
      'SalesRevenueNet',
      'InterestAndDividendIncomeOperating',
    ]);
    const grossProfits = latestAnnualOrQuarterlyValues(usGaap, ['GrossProfit']);
    const opIncomes = latestAnnualOrQuarterlyValues(usGaap, [
      'OperatingIncomeLoss',
      'NetInvestmentIncome',
    ]);
    const shares = latestAnnualOrQuarterlyValues(
      usGaap,
      ['WeightedAverageNumberOfDilutedSharesOutstanding', 'CommonStockSharesOutstanding'],
      'shares'
    );

    // Quarterly (~90d) or Annual (~360d) comparisons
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
      revenueGrowthYoyPct = Number(
        (((latestQRev.val - priorYearQRev.val) / priorYearQRev.val) * 100).toFixed(1)
      );
    } else if (latestAnnualRev && priorAnnualRev && priorAnnualRev.val > 0) {
      revenueGrowthYoyPct = Number(
        (((latestAnnualRev.val - priorAnnualRev.val) / priorAnnualRev.val) * 100).toFixed(1)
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
      revRef && gpRef && revRef.val > 0
        ? Number(((gpRef.val / revRef.val) * 100).toFixed(1))
        : null;
    const operatingMarginPct =
      revRef && opRef && revRef.val > 0
        ? Number(((opRef.val / revRef.val) * 100).toFixed(1))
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
        ? Number(
            (((latestShares.val - priorYearShares.val) / priorYearShares.val) * 100).toFixed(2)
          )
        : null;

    return {
      latestFilingDate: recentFilings[0]?.filedAt ?? revRef?.filed ?? null,
      latestFilingForm: recentFilings[0]?.filingType ?? revRef?.form ?? null,
      latestFilingUrl: recentFilings[0]?.url ?? null,
      revenueUsdM: latestAnnualRev ? Number((latestAnnualRev.val / 1_000_000).toFixed(1)) : null,
      revenueGrowthYoyPct,
      grossMarginPct,
      operatingMarginPct,
      netDebtEbitda: null,
      dilutedShares: latestShares ? latestShares.val : null,
      sharesChangeYoyPct,
      recentFilings,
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
 * Transparently rolls up individual claim statuses into an overall Pitch ThesisHealth.
 */
export function computeThesisHealth(claims: ThesisClaim[]): ThesisHealth {
  if (!claims.length) return 'pending_filings';
  const broken = claims.filter((c) => c.status === 'broken').length;
  const watch = claims.filter((c) => c.status === 'watch').length;
  const achieved = claims.filter((c) => c.status === 'achieved').length;
  const onTrack = claims.filter((c) => c.status === 'on_track').length;

  if (broken >= 1) return 'broken';
  if (achieved === claims.length) return 'played_out';
  if (watch >= 1) return 'under_pressure';
  if (onTrack + achieved >= 1) return 'intact';
  return 'pending_filings';
}
