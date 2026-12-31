import { COMPANY_PROFILES, COUNTRY_CODES } from '@/data/company-profiles';
import { EDITORIAL_OVERRIDES, REVIEWED_POSTS, STALE_FUNDAMENTALS } from '@/data/editorial-overrides';
import { VERIFIED_THESIS_CLAIMS } from '@/data/verified-seed';
import { buildCalls } from '@/engine/calls';
import { classifyPost, COMMENTARY_FIRST_AUTHOR_IDS } from '@/engine/call-classifier';
import { dropRepeats } from '@/engine/filing-notes';
import { buildEvents, type FeedEvent } from '@/engine/events';
import { isFinancialCompany, withholdImplausibleFundamentals } from '@/engine/plausibility';
import { buildSetups, type Setup } from '@/engine/setups';
import { withReported } from '@/engine/reported';
import { computeSignal } from '@/engine/signal-score';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { computeThesisHealth, evaluateThesisClaim } from '@/engine/thesis-evaluator';
import { computeTrackRecord } from '@/engine/track-record';
import { slugify } from '@/lib/format';
import { stripHtml } from '@/lib/html';
import type {
  Author,
  Call,
  Company,
  EngineStore,
  Pitch,
  ThesisClaim,
  TrackRecord,
  Verdict,
} from '@/lib/types';

export interface EnrichedStore extends EngineStore {
  calls: Call[];
  records: Map<string, TrackRecord>;
  setups: Setup[];
  events: FeedEvent[];
  companyById: Map<string, Company>;
}

const LARGE_CAP_USD_M = 5000;
/** A year of filings and reports, so a reader can see what the past year would have brought. */
export const FILING_DAYS = 365;
const THESIS_CLAIM_IDS = new Set(VERIFIED_THESIS_CLAIMS.map((c) => c.id));

function applyProfile(raw: Company): Company {
  const profile = COMPANY_PROFILES.get(raw.ticker);
  const company = profile
    ? {
        ...raw,
        name: profile.name,
        sector: profile.sector,
        sectorSlug: slugify(profile.sector),
        industry: profile.industry,
        country: profile.country,
        countrySlug: slugify(profile.country),
        countryCode: COUNTRY_CODES[profile.country] ?? raw.countryCode,
        description: profile.description,
      }
    : raw;
  // Without a market cap, a global giant would be compared with US small caps.
  const large = raw.marketCapUsdM > 1 ? raw.marketCapUsdM >= LARGE_CAP_USD_M : !!profile?.largeCap;
  return withholdImplausibleFundamentals({ ...company, benchmarkTicker: large ? 'SPY' : 'IWM' });
}

const METRIC_LABELS: Record<string, { label: string; unit: '%' | 'x' }> = {
  revenue_growth_yoy_pct: { label: 'Revenue growth', unit: '%' },
  operating_margin_pct: { label: 'Operating margin', unit: '%' },
  gross_margin_pct: { label: 'Gross margin', unit: '%' },
  net_debt_ebitda: { label: 'Net debt to EBITDA', unit: 'x' },
  shares_change_yoy_pct: { label: 'Share count change', unit: '%' },
};

const STANDARD_STATEMENTS: Record<string, Record<'long' | 'short', string>> = {
  revenue_growth_yoy_pct: {
    long: 'Revenue is growing at least 3% a year',
    short: 'Revenue growth stays at or below 10% a year',
  },
  operating_margin_pct: {
    long: 'Operating margin is at least 8%',
    short: 'Operating margin stays at or below 10%',
  },
  shares_change_yoy_pct: {
    long: 'Share count grows no more than 2.5% a year',
    short: 'Share count keeps rising (dilution)',
  },
};

function describeEvidence(claim: ThesisClaim): string {
  const metric = METRIC_LABELS[claim.metricKey ?? ''];
  if (!metric || claim.latestObservedValue === null || claim.targetValue === null) return claim.latestEvidenceSummary ?? '';
  const limit = claim.operator?.startsWith('>') ? 'at least' : 'no more than';
  return `${metric.label} is ${claim.latestObservedValue}${metric.unit}; the check needs ${limit} ${claim.targetValue}${metric.unit}.`;
}

/** The filing a metric can actually come from: a quarterly or annual report, never an 8-K. */
function periodicFiling(company: Company): { url: string; date: string | null } | null {
  const filing = company.secHighlights.find((h) => /\b(10-[QK]|[24]0-F)\b/.test(h.filingType));
  if (filing) return { url: filing.url, date: filing.filedAt };
  if (!company.cik) return null;
  // Companies from outside the US file under other form names, so the list is not narrowed for them.
  const type = company.countryCode === 'US' ? '10-Q' : '';
  return {
    url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${company.cik}&type=${type}&dateb=&owner=include&count=10`,
    date: null,
  };
}

function regradeClaim(claim: ThesisClaim, company: Company | undefined, isShort: boolean): ThesisClaim | null {
  const origin = claim.origin ?? (THESIS_CLAIM_IDS.has(claim.id) ? 'thesis' : 'standard');
  const base: ThesisClaim = { ...claim, origin };
  if (!company || !claim.metricKey) return base;
  // Lenders and REITs do not report these in a way the standard thresholds can judge.
  if (origin === 'standard' && isFinancialCompany(company) && claim.metricKey !== 'shares_change_yoy_pct') return null;

  const statement =
    origin === 'standard'
      ? (STANDARD_STATEMENTS[claim.metricKey]?.[isShort ? 'short' : 'long'] ?? claim.statement)
      : claim.statement;
  const fromCompany: Record<string, number | null | undefined> = {
    revenue_growth_yoy_pct: company.revenueGrowthYoyPct,
    operating_margin_pct: company.operatingMarginPct,
    net_debt_ebitda: company.netDebtEbitda,
    gross_margin_pct: company.grossMarginPct,
    shares_change_yoy_pct: company.sharesChangeYoyPct,
  };
  const current = fromCompany[claim.metricKey];
  // Undefined means this snapshot never read the figure, so the engine's own reading stands.
  const observed = current === undefined ? claim.latestObservedValue : current;
  const stale = STALE_FUNDAMENTALS[company.ticker] !== undefined;
  if (observed === null || observed === undefined || stale) {
    return {
      ...base,
      statement,
      status: 'unresolved',
      latestObservedValue: null,
      latestEvidenceSummary: 'No reliable figure in the latest SEC data yet.',
      latestFilingUrl: null,
      latestFilingDate: null,
    };
  }
  const filing = periodicFiling(company);
  const graded = evaluateThesisClaim(base, { [claim.metricKey]: observed }, filing?.url ?? null, filing?.date ?? null);
  return {
    ...graded,
    statement,
    latestFilingUrl: filing?.url ?? null,
    latestFilingDate: filing?.date ?? null,
    latestEvidenceSummary: describeEvidence(graded),
    updatedAt: claim.updatedAt,
  };
}

function classify(pitch: Pitch, company: Company | undefined, rawName: string): Pitch {
  const override = EDITORIAL_OVERRIDES[pitch.id];
  const direction = override?.direction ?? null;
  if (override) {
    return {
      ...pitch,
      classification: {
        kind: override.kind,
        direction,
        basis: override.kind === 'call' ? 'stated' : null,
        reason: override.reason ?? null,
        note: override.note,
      },
      stance: direction ?? 'watch',
    };
  }
  const feed = PUBLIC_RESEARCH_FEEDS.find((f) => f.authorId === pitch.authorId);
  const input = {
    title: pitch.title,
    excerpt: pitch.supportingQuote,
    ticker: pitch.companyTicker,
    feedStance: feed?.defaultStance ?? pitch.stance,
    requiresExplicitCue: COMMENTARY_FIRST_AUTHOR_IDS.has(pitch.authorId),
  };
  let result = classifyPost({ ...input, companyName: rawName });
  if (result.reason === 'subject_unverified' && company && company.name !== rawName) {
    result = classifyPost({ ...input, companyName: company.name });
  }
  return {
    ...pitch,
    companyName: company?.name ?? pitch.companyName,
    stance: result.direction ?? 'watch',
    classification: {
      kind: result.kind,
      direction: result.direction,
      basis: result.basis,
      reason: result.reason,
    },
  };
}

function toVerdict(company: Company): Verdict {
  const s = company.signal;
  if (s?.direction === 'mixed') return 'Contrarian Debate';
  if (s?.direction === 'short') return 'Short Signal';
  if (s?.score !== null && s?.score !== undefined) {
    if (s.score >= 70) return 'Strong Conviction';
    if (s.score >= 60) return 'High Conviction';
  }
  return 'Watchlist';
}

/**
 * Turns the raw engine snapshot into what the site is allowed to publish: classified posts, a
 * deduplicated call ledger with verified entries, regraded checks and transparent scores.
 * Pure and deterministic, so the site, the emails and the API can never disagree.
 */
export function enrichStore(raw: EngineStore): EnrichedStore {
  const asOf = raw.lastUpdatedAt;
  const dailyPrices: EngineStore['dailyPrices'] = {};
  for (const [ticker, bars] of Object.entries(raw.dailyPrices)) {
    dailyPrices[ticker] = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  }

  const rawNames = new Map(raw.companies.map((c) => [c.id, c.name]));
  const profiled = new Map(raw.companies.map((c) => [c.id, applyProfile(withReported(c, raw.reported?.[c.ticker]))]));

  let pitches = raw.pitches
    .map((p) => ({
      ...p,
      status: REVIEWED_POSTS[p.id] ?? p.status,
      supportingQuote: stripHtml(p.supportingQuote),
      summary: stripHtml(p.summary),
    }))
    .map((p) => classify(p, profiled.get(p.companyId), rawNames.get(p.companyId) ?? p.companyName));
  const pitchById = new Map(pitches.map((p) => [p.id, p]));

  const claims = raw.claims
    .map((c) => regradeClaim(c, profiled.get(c.companyId), pitchById.get(c.pitchId)?.stance === 'short'))
    .filter((c): c is ThesisClaim => c !== null && pitchById.get(c.pitchId)?.classification?.kind === 'call');
  const claimsByPitch = new Map<string, ThesisClaim[]>();
  for (const c of claims) claimsByPitch.set(c.pitchId, [...(claimsByPitch.get(c.pitchId) ?? []), c]);
  pitches = pitches.map((p) => ({ ...p, thesisHealth: computeThesisHealth(claimsByPitch.get(p.id) ?? []) }));

  const calls = buildCalls(pitches, profiled, dailyPrices);
  const callByPitch = new Map(calls.flatMap((c) => c.pitchIds.map((id) => [id, c] as const)));
  pitches = pitches.map((p) => {
    const call = callByPitch.get(p.id);
    return {
      ...p,
      callId: call?.id ?? null,
      entryTradeDate: call?.entryDate ?? null,
      priceAtPitch: call?.entryPrice ?? 0,
      returnSincePitchPct: call?.returnPct ?? 0,
      sp500ReturnPct: call?.benchmarkPct ?? 0,
      alphaPct: call?.alphaPct ?? 0,
      benchmarkTicker: call?.benchmarkTicker ?? p.benchmarkTicker,
    };
  });

  const published = pitches.filter((p) => p.status === 'published');
  const records = new Map(raw.authors.map((a) => [a.id, computeTrackRecord(a.id, calls, published)]));

  const callsByCompany = new Map<string, Call[]>();
  for (const c of calls) callsByCompany.set(c.companyId, [...(callsByCompany.get(c.companyId) ?? []), c]);
  const postsByCompany = new Map<string, Pitch[]>();
  for (const p of published) postsByCompany.set(p.companyId, [...(postsByCompany.get(p.companyId) ?? []), p]);

  const companies = [...profiled.values()].map((company): Company => {
    const mine = callsByCompany.get(company.id) ?? [];
    const posts = postsByCompany.get(company.id) ?? [];
    const lead = mine[mine.length - 1];
    const leadClaims = lead ? (claimsByPitch.get(lead.pitchIds[0]) ?? []) : [];
    const signal = computeSignal({ company, calls: mine, claims: leadClaims, records, asOf });
    const alphas = mine.filter((c) => c.status === 'scored').map((c) => c.alphaPct!);
    const pillar = (key: string) => signal.pillars.find((p) => p.key === key)?.score ?? 0;
    const next: Company = {
      ...company,
      signal,
      convictionScore: signal.score ?? 0,
      consensusScore: pillar('agreement'),
      authorAlphaScore: pillar('callers'),
      qualityScore: pillar('fundamentals'),
      valuationScore: pillar('entry'),
      pitchCount: posts.length,
      longCount: mine.filter((c) => c.direction === 'long').length,
      shortCount: mine.filter((c) => c.direction === 'short').length,
      avgAlphaPct: alphas.length ? Math.round((alphas.reduce((s, a) => s + a, 0) / alphas.length) * 10) / 10 : 0,
      latestPitchAt: posts.map((p) => p.publishedAt).sort().pop() ?? company.latestPitchAt,
    };
    return { ...next, verdict: toVerdict(next) };
  });
  companies.sort((a, b) => b.convictionScore - a.convictionScore || a.name.localeCompare(b.name));
  const companyById = new Map(companies.map((c) => [c.id, c]));

  const authors: Author[] = raw.authors.map((a) => {
    const r = records.get(a.id)!;
    return {
      ...a,
      pitchCount: r.scoredCalls,
      hitRatePct: r.hitRatePct ?? 0,
      avgReturnPct: r.avgReturnPct ?? 0,
      avgAlphaPct: r.avgAlphaPct ?? 0,
      bestCallTicker: r.best?.ticker ?? '',
      bestCallReturnPct: r.best?.alphaPct ?? 0,
    };
  });

  return {
    ...raw,
    companies,
    authors,
    pitches,
    claims,
    dailyPrices,
    calls,
    records,
    setups: buildSetups(calls, companyById, claimsByPitch, asOf),
    events: buildEvents(calls, companies, claims, dailyPrices, {
      historyOf: (ticker) => raw.reported?.[ticker]?.history ?? null,
      notesOf: (ticker) => dropRepeats(raw.filings?.[ticker]?.notes ?? []),
      since: new Date(Date.parse(asOf) - FILING_DAYS * 86_400_000).toISOString().slice(0, 10),
    }),
    companyById,
  };
}
