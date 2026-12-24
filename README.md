# StockPitches.com

Autonomous stock pitch intelligence, fundamental verification, author alpha tracking, and 4-pillar Conviction Rankings — built for `stockpitches.com`.

## What's Inside

- **Programmatic SEO Architecture:** Dedicated server-rendered pages with dynamic `<title>`, `<meta>`, canonical URLs, JSON-LD structured data, `/sitemap.xml`, and `/robots.txt` for every:
  - Stock Dossier (`/stocks/[ticker]`)
  - Author / Fund Track Record (`/authors/[slug]`)
  - Sector Collection (`/sectors/[slug]`)
  - Market / Country Collection (`/countries/[slug]`)
  - Investment Theme (`/themes/[slug]`)
- **Self-Running Autonomous Research Engine (`src/engine/`):**
  - Polls curated public RSS/Substack investing feeds (`src/engine/ingestors/rss-ingestor.ts`)
  - Refreshes live Yahoo Finance quotes & verifies SEC EDGAR filings (`src/engine/ingestors/market-and-sec.ts`)
  - Synthesizes multi-pitch Bull vs. Bear dossiers (`src/engine/synthesizer.ts`, OpenAI optional with zero-cost deterministic fallback)
  - Computes transparent **0–100 StockPitches Conviction Scores** (`src/engine/scorer.ts`): Pitch Consensus (30%) + Author Alpha (25%) + Fundamental Quality (25%) + Valuation Asymmetry (20%)
  - Scheduled automatically every 6 hours via `vercel.json` (`/api/cron/run-engine`) and `.github/workflows/autonomous-engine.yml`
- **Monetization Ready (Stripe + Supabase):**
  - **Free ($0):** Full searchable database, programmatic SEO pages, Top 5 Best Stocks preview, 3 full AI dossiers/month, weekly email digest
  - **Pro ($29/mo or $249/yr + $149/yr Founding Member offer):** Full Best Stocks leaderboard, unlimited AI Bull/Bear dossiers, author alpha tracking, watchlists & alerts, CSV exports
  - **Institutional ($99/mo or $899/yr):** JSON REST API (`/api/v1/pitches`), bulk exports, custom feed onboarding

## Quick Start

```bash
npm install
npm run engine:run   # Run the autonomous research & scoring pipeline locally
npm run dev          # Start the Next.js development server on http://localhost:3000
```

## Production Launch Checklist (`stockpitches.com`)

1. **Supabase:** Create a project, run `supabase/migrations/0001_initial_schema.sql`, and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. **Stripe:** Create monthly/annual prices for Pro, Founding Member, and Institutional, point a webhook to `https://stockpitches.com/api/stripe/webhook`, and configure the `STRIPE_*` environment variables.
3. **Vercel + Domain:** Import `RicoBambino/stockpitches` into Vercel, attach `stockpitches.com` in Project Settings → Domains, and set `NEXT_PUBLIC_SITE_URL=https://stockpitches.com` and `CRON_SECRET`.
4. **Autonomous Engine:** Vercel Cron (`vercel.json`) and GitHub Actions (`.github/workflows/autonomous-engine.yml`) will refresh pitches, quotes, SEC filings, and Conviction Scores every 6 hours automatically.
