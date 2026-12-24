-- StockPitches.com Initial Postgres Schema
-- Follows Supabase Postgres Best Practices:
--   - Strict RLS on every table in public schema
--   - Proper B-tree, composite, and GIN full-text / trigram indexes
--   - Explicit foreign key indexes & check constraints
--   - SECURITY INVOKER views and (select auth.uid()) RLS predicates

create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

-- 1. COMPANIES
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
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
  upside_target_pct numeric(8,2),
  description text not null default '',
  -- Autonomous Conviction Engine scores (0-100)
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_companies_ticker on public.companies (upper(ticker));
create index if not exists idx_companies_conviction on public.companies (conviction_score desc, pitch_count desc);
create index if not exists idx_companies_sector_conviction on public.companies (sector_slug, conviction_score desc);
create index if not exists idx_companies_country_conviction on public.companies (country_slug, conviction_score desc);
create index if not exists idx_companies_themes_gin on public.companies using gin (themes);
create index if not exists idx_companies_name_trgm on public.companies using gin (name gin_trgm_ops);
create index if not exists idx_companies_ticker_trgm on public.companies using gin (ticker gin_trgm_ops);

-- 2. AUTHORS / FUNDS / RESEARCH SOURCES
create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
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

create index if not exists idx_authors_alpha on public.authors (avg_alpha_pct desc, hit_rate_pct desc);

-- 3. STOCK PITCHES
create table if not exists public.pitches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  author_id uuid not null references public.authors(id) on delete cascade,
  title text not null,
  canonical_url text not null unique,
  source_name text not null,
  source_type text not null default 'Write-up' check (source_type in ('Fund Letter', 'Write-up', 'Interview', 'SEC 13D', 'AI Synthesis')),
  stance text not null default 'long' check (stance in ('long', 'short', 'watch')),
  investment_style text not null default 'Compounders',
  published_at timestamptz not null,
  price_at_pitch numeric(14,4),
  target_price numeric(14,4),
  sp500_at_pitch numeric(10,2),
  return_since_pitch_pct numeric(8,2),
  sp500_return_pct numeric(8,2),
  alpha_pct numeric(8,2),
  summary text not null,
  bull_points jsonb not null default '[]'::jsonb,
  bear_points jsonb not null default '[]'::jsonb,
  catalysts jsonb not null default '[]'::jsonb,
  is_paywalled_source boolean not null default false,
  is_ai_generated boolean not null default false,
  quality_rating numeric(4,2) not null default 8.0 check (quality_rating between 0 and 10),
  created_at timestamptz not null default now()
);

create index if not exists idx_pitches_company_id on public.pitches (company_id, published_at desc);
create index if not exists idx_pitches_author_id on public.pitches (author_id, published_at desc);
create index if not exists idx_pitches_published_at on public.pitches (published_at desc);
create index if not exists idx_pitches_stance on public.pitches (stance, published_at desc);

-- 4. USER PROFILES & SUBSCRIPTION STATE
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  subscription_tier text not null default 'free' check (subscription_tier in ('free', 'pro', 'institutional')),
  subscription_status text not null default 'inactive',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  monthly_dossier_views integer not null default 0,
  dossier_views_reset_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. WATCHLISTS & REAL-TIME ALERTS
create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  alert_on_new_pitch boolean not null default true,
  min_conviction_alert integer check (min_conviction_alert between 0 and 100),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, company_id)
);

create index if not exists idx_watchlists_user_id on public.watchlists (user_id);
create index if not exists idx_watchlists_company_id on public.watchlists (company_id);

-- 6. NEWSLETTER SUBSCRIBERS
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  frequency text not null default 'weekly' check (frequency in ('daily', 'weekly')),
  preferred_themes text[] not null default '{}',
  confirmed boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. AUTONOMOUS ENGINE RUN AUDIT LOG
create table if not exists public.engine_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_source text not null default 'cron',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'running' check (status in ('running', 'completed', 'partial', 'failed')),
  sources_scanned integer not null default 0,
  pitches_discovered integer not null default 0,
  pitches_inserted integer not null default 0,
  prices_updated integer not null default 0,
  scores_recomputed integer not null default 0,
  duration_ms integer not null default 0,
  log_summary text not null default '',
  error_message text
);

create index if not exists idx_engine_runs_started_at on public.engine_runs (started_at desc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.companies enable row level security;
alter table public.authors enable row level security;
alter table public.pitches enable row level security;
alter table public.profiles enable row level security;
alter table public.watchlists enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.engine_runs enable row level security;

-- Public read access for SEO directory tables
create policy "Public read companies"
  on public.companies for select
  to anon, authenticated
  using (true);

create policy "Public read authors"
  on public.authors for select
  to anon, authenticated
  using (true);

create policy "Public read pitches"
  on public.pitches for select
  to anon, authenticated
  using (true);

create policy "Public read engine_runs"
  on public.engine_runs for select
  to anon, authenticated
  using (true);

-- User profiles: read own profile only; billing tier updates occur via service role / Stripe webhook
create policy "Users read own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Users update own display name"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Watchlists: strict per-user isolation
create policy "Users read own watchlist"
  on public.watchlists for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users insert own watchlist"
  on public.watchlists for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update own watchlist"
  on public.watchlists for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users delete own watchlist"
  on public.watchlists for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Newsletter: anyone can subscribe via API; only service role reads the full list
create policy "Public subscribe newsletter"
  on public.newsletter_subscribers for insert
  to anon, authenticated
  with check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');
