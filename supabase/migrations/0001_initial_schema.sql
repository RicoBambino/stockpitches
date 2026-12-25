-- Synchronized StockPitches.com Migration (Isolated `stockpitches` schema — NEVER touches `public`)
-- Safe to run on shared Supabase projects (e.g. PMP Now).
-- Mirrors applied migrations `create_stockpitches_schema` + `v2_thesis_tracker_auth_security`.

create schema if not exists stockpitches;
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create table if not exists stockpitches.companies (
  id text primary key,
  ticker text not null,
  slug text not null unique,
  name text not null,
  exchange text not null,
  country text not null,
  country_slug text not null,
  country_code text not null,
  sector text not null,
  sector_slug text not null,
  industry text not null default '',
  cik text,
  currency text not null default 'USD',
  benchmark_ticker text not null default 'IWM',
  current_price numeric(14,4) not null default 0,
  price_change_1d_pct numeric(8,3) not null default 0,
  market_cap_usd_m numeric(14,2) not null default 0,
  pe_ratio numeric(10,2),
  ev_ebitda numeric(10,2),
  fcf_yield_pct numeric(8,2),
  revenue_growth_yoy_pct numeric(8,2),
  operating_margin_pct numeric(8,2),
  roic_pct numeric(8,2),
  net_debt_ebitda numeric(8,2),
  diluted_shares numeric(18,2),
  ttm_revenue_usd_m numeric(14,2),
  ttm_ebitda_usd_m numeric(14,2),
  ttm_fcf_usd_m numeric(14,2),
  upside_target_pct numeric(8,2),
  description text not null default '',
  conviction_score numeric(5,2) not null default 0 check (conviction_score between 0 and 100),
  consensus_score numeric(5,2) not null default 0 check (consensus_score between 0 and 100),
  author_alpha_score numeric(5,2) not null default 0 check (author_alpha_score between 0 and 100),
  quality_score numeric(5,2) not null default 0 check (quality_score between 0 and 100),
  valuation_score numeric(5,2) not null default 0 check (valuation_score between 0 and 100),
  verdict text not null default 'Watchlist' check (verdict in ('Strong Conviction', 'High Conviction', 'Watchlist', 'Contrarian Debate', 'Short Signal')),
  themes text[] not null default '{}',
  ai_summary text not null default '',
  ai_bull_case jsonb not null default '[]'::jsonb,
  ai_bear_case jsonb not null default '[]'::jsonb,
  ai_catalysts jsonb not null default '[]'::jsonb,
  ai_risks jsonb not null default '[]'::jsonb,
  sec_highlights jsonb not null default '[]'::jsonb,
  sparkline jsonb not null default '[]'::jsonb,
  pitch_count integer not null default 0,
  long_count integer not null default 0,
  short_count integer not null default 0,
  avg_alpha_pct numeric(8,2) not null default 0,
  latest_pitch_at timestamptz,
  xbrl_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists stockpitches.authors (
  id text primary key,
  slug text not null unique,
  name text not null,
  firm text not null default '',
  author_type text not null default 'Newsletter' check (author_type in ('Fund Letter', 'Newsletter', 'Independent Analyst', 'Activist 13D', 'Autonomous AI')),
  website_url text not null default '',
  rss_url text,
  twitter_handle text,
  bio text not null default '',
  focus_styles text[] not null default '{}',
  pitch_count integer not null default 0,
  hit_rate_pct numeric(5,2) not null default 0,
  avg_return_pct numeric(8,2) not null default 0,
  avg_alpha_pct numeric(8,2) not null default 0,
  best_call_ticker text,
  best_call_return_pct numeric(8,2),
  verified boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists stockpitches.pitches (
  id text primary key,
  slug text unique,
  status text not null default 'pending_review' check (status in ('pending_review', 'published', 'rejected', 'archived')),
  company_id text not null references stockpitches.companies(id) on delete cascade,
  company_ticker text not null,
  company_name text not null,
  author_id text not null references stockpitches.authors(id) on delete cascade,
  author_slug text not null,
  author_name text not null,
  author_firm text not null,
  title text not null,
  canonical_url text not null unique,
  source_name text not null,
  source_type text not null default 'Write-up' check (source_type in ('Fund Letter', 'Write-up', 'Interview', 'SEC 13D', 'AI Synthesis')),
  stance text not null default 'long' check (stance in ('long', 'short', 'watch')),
  investment_style text not null default 'Small & Mid-Cap Gems',
  published_at timestamptz not null,
  supporting_quote text not null default '',
  entry_trade_date date,
  entry_price_open numeric(14,4),
  price_at_pitch numeric(14,4),
  target_price numeric(14,4),
  benchmark_ticker text not null default 'IWM',
  benchmark_entry_open numeric(14,4),
  sp500_at_pitch numeric(10,2),
  return_since_pitch_pct numeric(8,2) not null default 0,
  sp500_return_pct numeric(8,2) not null default 0,
  alpha_pct numeric(8,2) not null default 0,
  thesis_health text not null default 'pending_filings' check (thesis_health in ('intact', 'under_pressure', 'broken', 'played_out', 'pending_filings')),
  summary text not null,
  bull_points jsonb not null default '[]'::jsonb,
  bear_points jsonb not null default '[]'::jsonb,
  catalysts jsonb not null default '[]'::jsonb,
  is_paywalled_source boolean not null default false,
  is_ai_generated boolean not null default false,
  quality_rating numeric(4,2) not null default 8.0 check (quality_rating between 0 and 10),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists stockpitches.daily_prices (
  ticker text not null,
  trade_date date not null,
  open numeric(14,4) not null,
  high numeric(14,4) not null,
  low numeric(14,4) not null,
  close numeric(14,4) not null,
  adj_close numeric(14,4) not null,
  volume bigint not null default 0,
  source text not null default 'licensed',
  primary key (ticker, trade_date)
);

create table if not exists stockpitches.thesis_claims (
  id uuid primary key default gen_random_uuid(),
  pitch_id text not null references stockpitches.pitches(id) on delete cascade,
  company_id text not null references stockpitches.companies(id) on delete cascade,
  claim_order smallint not null default 1,
  claim_type text not null check (claim_type in ('xbrl_metric', 'leverage_guardrail', 'dilution_guardrail', 'filing_catalyst', 'insider_alignment', 'valuation_re_rating')),
  statement text not null,
  metric_key text,
  operator text check (operator in ('>=', '<=', '>', '<', 'event')),
  target_value numeric(14,4),
  deadline_date date,
  status text not null default 'unresolved' check (status in ('on_track', 'watch', 'broken', 'achieved', 'unresolved')),
  latest_observed_value numeric(14,4),
  latest_evidence_summary text,
  latest_filing_url text,
  latest_filing_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists stockpitches.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  subscription_tier text not null default 'free' check (subscription_tier in ('free', 'pro')),
  subscription_status text not null default 'inactive',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  monthly_dossier_views integer not null default 0,
  dossier_views_reset_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Column-level restriction prevents authenticated users from self-upgrading `subscription_tier` or `role`
revoke update on stockpitches.profiles from authenticated;
grant update (full_name) on stockpitches.profiles to authenticated;
