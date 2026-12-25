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
  roicPct: number | null;
  netDebtEbitda: number | null;
  dilutedShares: number | null;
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
  insiderTrades?: InsiderTrade[];
  insiderTradeCount?: number;
  sparkline: number[]; // Real daily adjClose points
  pitchCount: number;
  longCount: number;
  shortCount: number;
  avgAlphaPct: number;
  latestPitchAt: string;
  updatedAt: string;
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
}
