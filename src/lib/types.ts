export type Stance = 'long' | 'short' | 'watch';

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

export type SubscriptionTier = 'free' | 'pro' | 'institutional';

export interface SecHighlight {
  filingType: string;
  filedAt: string;
  headline: string;
  metric?: string;
  url: string;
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
  currentPrice: number;
  priceChange1dPct: number;
  marketCapUsdM: number;
  peRatio: number | null;
  evEbitda: number | null;
  fcfYieldPct: number | null;
  revenueGrowthYoyPct: number | null;
  operatingMarginPct: number | null;
  roicPct: number | null;
  netDebtEbitda: number | null;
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
  sparkline: number[];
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
  priceAtPitch: number;
  targetPrice: number | null;
  sp500AtPitch: number;
  returnSincePitchPct: number;
  sp500ReturnPct: number;
  alphaPct: number;
  summary: string;
  bullPoints: string[];
  bearPoints: string[];
  catalysts: string[];
  isPaywalledSource: boolean;
  isAiGenerated: boolean;
  qualityRating: number;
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
}

export interface EngineStore {
  companies: Company[];
  authors: Author[];
  pitches: Pitch[];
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

export interface WatchlistEntry {
  ticker: string;
  addedAt: string;
  alertOnNewPitch: boolean;
  minConvictionAlert: number | null;
  notes: string;
}
