import type { AuthorWords } from '@/data/author-words';
import type { FilingNotes } from '@/engine/filing-notes';
import type { Reported } from '@/engine/reported';

export type Stance = 'long' | 'short' | 'watch';

export type PitchStatus = 'pending_review' | 'published' | 'rejected' | 'archived';

export type ThesisHealth =
  | 'intact'
  | 'under_pressure'
  | 'broken'
  | 'played_out'
  | 'pending_filings';

export type ClaimType =
  | 'xbrl_metric'
  | 'leverage_guardrail'
  | 'dilution_guardrail'
  | 'filing_catalyst'
  | 'insider_alignment'
  | 'valuation_re_rating';

export type ClaimStatus =
  | 'on_track'
  | 'watch'
  | 'broken'
  | 'achieved'
  | 'unresolved';

export type Verdict =
  | 'Strong Conviction'
  | 'High Conviction'
  | 'Watchlist'
  | 'Contrarian Debate'
  | 'Short Signal';

export type AuthorType =
  | 'Fund Letter'
  | 'Newsletter'
  | 'Independent Analyst'
  | 'Activist 13D'
  | 'Autonomous AI';

export type SourceType =
  | 'Fund Letter'
  | 'Write-up'
  | 'Interview'
  | 'SEC 13D'
  | 'AI Synthesis';

/** A directional call's side. Unlike `Stance`, there is no neutral: neutral posts are coverage. */
export type CallDirection = 'long' | 'short';

/** Whether the author states the position, or it is inferred from a single-stock write-up. */
export type CallBasis = 'stated' | 'inferred';

/** Why a harvested post is kept as coverage and left off every track record. */
export type CoverageReason =
  | 'roundup'
  | 'neutral'
  | 'not_research'
  | 'interview'
  | 'guest'
  | 'subject_unverified'
  | 'closed_position'
  | 'direction_unclear'
  | 'update_only';

export type SubscriptionTier = 'free' | 'pro';
export type UserRole = 'user' | 'admin';

export interface SecHighlight {
  filingType: string;
  filedAt: string;
  headline: string;
  metric?: string;
  url: string;
}

export interface DailyBar {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
  source?: string;
}

export interface ThesisClaim {
  id: string;
  pitchId: string;
  companyId: string;
  claimOrder: number;
  claimType: ClaimType;
  statement: string;
  metricKey: string | null;
  operator: '>=' | '<=' | '>' | '<' | 'event' | null;
  targetValue: number | null;
  deadlineDate: string | null;
  status: ClaimStatus;
  latestObservedValue: number | null;
  latestEvidenceSummary: string | null;
  latestFilingUrl: string | null;
  latestFilingDate: string | null;
  updatedAt: string;
  /**
   * `author`: said by the author, with the quote. `thesis`: chosen by StockPitches for this specific
   * pitch. `standard`: the same guardrail applied to every company. Only the first may ever be
   * presented as something the author claimed.
   */
  origin?: 'author' | 'thesis' | 'standard';
  /** `author` claims only: the author's exact words. */
  quote?: string;
}

/** A price the author gave. Reaching it is measured from our entry, the same for everyone. */
export interface CallTarget {
  kind: 'target' | 'best_case' | 'downside';
  low: number;
  high: number;
  by: string | null;
  quote: string;
  /** Set when the view belongs to a guest, not to the author. */
  whose: string | null;
  /** We worked the price out from a percentage. */
  isDerived: boolean;
  reachedOn: string | null;
}

export interface InsiderTrade {
  id: string;
  companyId: string;
  insiderName: string;
  insiderRole: string;
  transactionDate: string; // YYYY-MM-DD
  transactionType: 'buy' | 'sell';
  shares: number;
  pricePerShare: number | null;
  valueUsd: number;
  filingUrl: string;
  accessionNumber: string;
}

export interface Company {
  id: string;
  ticker: string;
  slug: string;
  name: string;
  exchange: string;
  country: string;
  countrySlug: string;
  countryCode: string;
  sector: string;
  sectorSlug: string;
  industry: string;
  cik?: string;
  currency: string;
  benchmarkTicker: string; // IWM for <$5B small caps, SPY for >=$5B
  currentPrice: number;
  priceChange1dPct: number; // True 1-day close-to-close change
  marketCapUsdM: number;
  enterpriseValueUsdM?: number | null;
  cashUsdM?: number | null;
  totalDebtUsdM?: number | null;
  priceToBook?: number | null; // Also serves as Price/NAV for BDCs
  peRatio: number | null;
  evEbitda: number | null;
  fcfYieldPct: number | null;
  revenueGrowthYoyPct: number | null;
  operatingMarginPct: number | null;
  grossMarginPct?: number | null;
  /** The latest share count against the same report a year earlier. */
  sharesChangeYoyPct?: number | null;
  roicPct: number | null;
  netDebtEbitda: number | null;
  dilutedShares: number | null;
  /** The currency of its reports when that is not the US dollar. The amounts below are then left out, the ratios are not. */
  reportsIn?: string;
  ttmRevenueUsdM: number | null;
  ttmEbitdaUsdM: number | null;
  ttmFcfUsdM: number | null;
  upsideTargetPct: number | null;
  description: string;
  convictionScore: number;
  consensusScore: number;
  authorAlphaScore: number;
  qualityScore: number;
  valuationScore: number;
  verdict: Verdict;
  themes: string[];
  aiSummary: string;
  aiBullCase: string[];
  aiBearCase: string[];
  aiCatalysts: string[];
  aiRisks: string[];
  secHighlights: SecHighlight[];
  /** Recent quarterly and annual reports, newest first. Used to estimate when the next one is due. */
  reports?: { form: string; filedAt: string }[];
  insiderTrades?: InsiderTrade[];
  insiderTradeCount?: number;
  sparkline: number[]; // Real daily adjClose points
  pitchCount: number;
  longCount: number;
  shortCount: number;
  avgAlphaPct: number;
  latestPitchAt: string;
  updatedAt: string;
  /** Plain-language reasons why some reported fundamentals are withheld. */
  dataNotes?: string[];
  signal?: SignalBreakdown;
}

export interface SignalPillar {
  key: 'agreement' | 'callers' | 'fundamentals' | 'insiders' | 'entry';
  label: string;
  weight: number;
  /** 0–100, or null when there is not enough evidence to judge this pillar. */
  score: number | null;
  detail: string;
}

export interface SignalBreakdown {
  /** 0–100, or null when too little evidence exists to publish a number. */
  score: number | null;
  /** Share of total pillar weight backed by evidence, 0–100. */
  coveragePct: number;
  direction: CallDirection | 'mixed' | null;
  pillars: SignalPillar[];
}

export type HorizonKey = '1M' | '3M' | '6M' | '1Y';

export interface HorizonReturn {
  returnPct: number;
  benchmarkPct: number;
  alphaPct: number;
}

export type CallStatus = 'scored' | 'too_new' | 'entry_unverified';

/** One author's directional call on one company. Repeat posts are follow-ups, not new calls. */
export interface Call {
  id: string;
  companyId: string;
  companySlug: string;
  companyName: string;
  ticker: string;
  sector: string;
  sectorSlug: string;
  authorId: string;
  authorSlug: string;
  authorFirm: string;
  direction: CallDirection;
  basis: CallBasis;
  headline: string;
  sourceUrl: string;
  isPaywalledSource: boolean;
  publishedAt: string;
  followUpCount: number;
  pitchIds: string[];
  status: CallStatus;
  entryDate: string | null;
  entryPrice: number | null;
  lastDate: string | null;
  lastPrice: number | null;
  sessionsOpen: number;
  benchmarkTicker: string;
  /** Signed for the call's direction: a short that falls 20% returns +20%. */
  returnPct: number | null;
  benchmarkPct: number | null;
  /** Out- or under-performance versus the benchmark, in the direction of the call. */
  alphaPct: number | null;
  bestPct: number | null;
  worstPct: number | null;
  horizons: Partial<Record<HorizonKey, HorizonReturn>>;
  /** Raw price move since entry, unsigned by direction. Negative means it is cheaper now. */
  priceVsEntryPct: number | null;
  /** The low end of the author's own target. Null without one, or when it is only a best case. */
  targetPrice: number | null;
  targets: CallTarget[];
  /** How the author said they would get out, in our words, each with the quote. */
  exits: { says: string; quote: string }[];
  health: ThesisHealth;
  /** Result of a call whose first day lies before our own prices, measured in a separate step. No chart exists for it. */
  early?: { entryDate: string; lastDate: string; returnPct: number; alphaPct: number; benchmark: string } | null;
}

export type SampleTier = 'insufficient' | 'emerging' | 'established';

export interface TrackRecord {
  authorId: string;
  scoredCalls: number;
  openCalls: number;
  unscoredCalls: number;
  coveragePosts: number;
  hitRatePct: number | null;
  /** 95% Wilson interval for the hit rate. */
  hitRateLowPct: number | null;
  hitRateHighPct: number | null;
  avgAlphaPct: number | null;
  medianAlphaPct: number | null;
  avgReturnPct: number | null;
  /** Average alpha pulled toward zero by sample size; this is what the scoreboard ranks on. */
  skillScore: number | null;
  avgAlpha3MPct: number | null;
  best: { ticker: string; slug: string; alphaPct: number } | null;
  worst: { ticker: string; slug: string; alphaPct: number } | null;
  tier: SampleTier;
}

export interface Author {
  id: string;
  slug: string;
  name: string;
  firm: string;
  authorType: AuthorType;
  websiteUrl: string;
  rssUrl?: string;
  twitterHandle?: string;
  bio: string;
  focusStyles: string[];
  pitchCount: number;
  hitRatePct: number;
  avgReturnPct: number;
  avgAlphaPct: number;
  bestCallTicker: string;
  bestCallReturnPct: number;
  verified: boolean;
}

export interface Pitch {
  id: string;
  slug: string;
  status: PitchStatus;
  companyId: string;
  companyTicker: string;
  companyName: string;
  authorId: string;
  authorSlug: string;
  authorName: string;
  authorFirm: string;
  title: string;
  canonicalUrl: string;
  sourceName: string;
  sourceType: SourceType;
  stance: Stance;
  investmentStyle: string;
  publishedAt: string;
  supportingQuote: string;
  entryTradeDate: string | null;
  priceAtPitch: number; // Next trading day's split-adjusted open
  targetPrice: number | null;
  benchmarkTicker: string;
  sp500AtPitch: number; // Benchmark next-day open
  returnSincePitchPct: number;
  sp500ReturnPct: number;
  alphaPct: number;
  thesisHealth: ThesisHealth;
  summary: string;
  bullPoints: string[];
  bearPoints: string[];
  catalysts: string[];
  isPaywalledSource: boolean;
  isAiGenerated: boolean;
  qualityRating: number;
  claims?: ThesisClaim[];
  /** Set by the enrichment layer; absent on raw engine records. */
  classification?: {
    kind: 'call' | 'coverage';
    direction: CallDirection | null;
    basis: CallBasis | null;
    reason: CoverageReason | null;
    note?: string;
  };
  callId?: string | null;
}

export interface EngineRun {
  id: string;
  triggerSource: 'cron' | 'manual' | 'github-actions' | 'seed';
  startedAt: string;
  completedAt: string;
  status: 'completed' | 'partial' | 'failed';
  sourcesScanned: number;
  pitchesDiscovered: number;
  pitchesInserted: number;
  pricesUpdated: number;
  scoresRecomputed: number;
  durationMs: number;
  logSummary: string;
  details?: string[];
  errorMessage?: string;
}

export interface EngineStore {
  companies: Company[];
  authors: Author[];
  pitches: Pitch[];
  claims: ThesisClaim[];
  dailyPrices: Record<string, DailyBar[]>;
  /** What the filings say, by ticker. Company ratios are always worked out from this. */
  reported?: Reported;
  /** What each company told the SEC between its reports, by ticker. */
  filings?: Record<string, FilingNotes>;
  /** Targets and claims read from new posts, by pitch id. The ones we read by hand win over these. */
  words?: Record<string, AuthorWords>;
  engineRuns: EngineRun[];
  lastUpdatedAt: string;
}

export interface ScreenerFilters {
  q?: string;
  country?: string;
  sector?: string;
  theme?: string;
  stance?: 'all' | 'long' | 'short' | 'debate';
  sort?: 'conviction' | 'pitches' | 'alpha' | 'latest' | 'az';
}

export interface UserEntitlement {
  authenticated: boolean;
  userId: string | null;
  email: string | null;
  fullName: string | null;
  tier: SubscriptionTier;
  isPro: boolean;
  role: UserRole;
  isAdmin: boolean;
  hasStripeCustomer: boolean;
  /** Preview deployments only: the visitor may switch on the subscriber view. */
  canPreview?: boolean;
  viewingAsPro?: boolean;
}
