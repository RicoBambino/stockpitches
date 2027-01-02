# StockPitches.com

StockPitches collects public stock pitches, records the price at the next market open, compares the result with the index, and checks the case against the SEC filings that follow. Readers can look up any call for free. Subscribers get it applied to the stocks they own.

- [Competition, positioning and business model](docs/STRATEGY.md)
- How scoring works: `/methodology` on the site, `src/engine/` in the code

## What is on the site

| Page | Free | Pro |
| --- | --- | --- |
| `/` every call and its result | all | all |
| `/authors` scoreboard and records | all | all |
| `/shorts`, `/insiders`, `/brief` | all | all |
| `/stocks/[ticker]` dossier | summary, plus 3 full dossiers a month | all |
| `/stocks/[ticker]` for a stock nobody pitched | its filings, warnings and reports | all |
| `/check` how the public picks of any newsletter did | all | all |
| `/dividends` whether each dividend is covered | all | all |
| `/replay` a year of past alerts for any stocks | all | all |
| `/map` every stock by result, price or signal | all | all |
| `/valuation` what a price assumes about growth | all | all |
| `/timing` how calls age, and what waiting costs | all | all |
| `/authors/compare` up to three authors | all | all |
| `/review/[year]` the year's calls, with a share card | all | all |
| `/calls/[id]` receipt and share card for one call | all | all |
| `/start` add your stocks, see what we found | all | all |
| `/screener` | every match, 1 saved screen | 20 saved screens, CSV |
| `/compare` up to four stocks | all | all |
| `/calendar` expected reports and milestones | all | also a link that keeps a calendar app up to date |
| `/setups` six screens | top result of each | full lists |
| `/setups/record` how those screens turned out | after four weeks | from the first day |
| `/authors/desk` where authors reply, report a sale and judge their claims | all | all |
| `/signals` | failed checks, insider buying and big moves are 7 days late | no delay |
| `/simulator` | four ready-made tests | any rules |
| `/portfolio` holdings and followed authors | 5 stocks | 200, and read from a broker |
| `/portfolio/inbox` | changes to a call are 7 days late | no delay, and by email |
| `/portfolio/alerts` prices, own checks, saved screens, followed cases | 3, 1, 1 and 1 | 200, 200, 20 and 100, and by email |
| `/portfolio/month` what a month brought, and what the stock did after | all | also by email |
| `/portfolio/checkup` | what stands out | also the past year of the mix |
| `/portfolio/results` against the S&P 500, from the day you bought | all | all |
| `/portfolio/journal` notes that come back for review | 10 notes | 500, and reminders by email |
| `/portfolio/calls` the reader's own record | 3 calls | 500 |
| `/account` | plan and email settings | also notifications, CSV export and API keys |
| `/feed.xml`, and one for each author and stock | all | also a private feed of the inbox |

Prices, limits and trial length are in [`src/lib/plans.ts`](src/lib/plans.ts). Nothing else needs changing when you edit them.

## Run it

```bash
npm install
npm run dev
```

The site works without any keys, using the data in `data/engine-store.json`. Sign-in, payments and email switch on when their keys are present.

On your machine and on preview deployments, a bar at the top lets you **view the site as a subscriber**. It never appears on the live site.

```bash
npm run lint
npm test
npm run build
```

## How data gets in

`npm run engine:run` reads the feeds, prices and filings, and rewrites `data/engine-store.json`. A GitHub Action does this every six hours and commits the file to `main`, which redeploys the site. Set `ENGINE_STORE_PATH` to write somewhere else while testing.

The same action keeps the other files in `data/` up to date:

| Command | Writes | What it is |
| --- | --- | --- |
| `npm run engine:wider` | `wider.json`, `listed.json` | filings of large companies nobody has pitched, and the list of US stocks |
| `npm run engine:market` | `insider-buys.json` | two months of insider purchases in every US-listed company |
| `npm run engine:deeper` | `owners.json`, `risks.json` | holders above 5%, and what changed in the risks of the annual report |
| `npm run engine:lock` | `locks.json` | each week's screens, chained by a code so that an old list cannot be changed quietly |
| `npm run engine:older` | `older.json` | prices for the older calls in `older-posts.json`, which was read by hand |

`filings.json` is a first reading of the filings behind the calls, used until the engine writes its own. A stock outside all of these is read from the SEC when someone opens its page.

Everything a reader sees is computed from that file when the site loads it:

| File in `src/engine/` | Decides |
| --- | --- |
| `call-classifier.ts` | whether a post is a call, and on which side |
| `calls.ts` | entry price, return and result against the index |
| `track-record.ts` | author averages, ranges and rank |
| `thesis-evaluator.ts` | what the filings say, and whether each check passes |
| `plausibility.ts` | which figures are withheld |
| `financial-history.ts`, `reported.ts` | the figures for past quarters and years. `data/reported.json` is a first reading, used until the engine writes its own |
| `author-words.ts`, `read-post.ts` | what an author claimed, with the quote, and whether it came true |
| `filing-notes.ts`, `results-report.ts` | warnings in filings, and what each report said |
| `foreign-notes.ts` | the same for companies from abroad, from their 6-K |
| `market-scan.ts`, `insider-groups.ts` | insider purchases across the market, and when several belong together |
| `dividend.ts`, `owners.ts`, `risk-factors.ts` | whether a dividend is covered, who owns a lot, and which risks are new |
| `before-results.ts`, `case.ts` | the note before a report, and the claims of a case someone follows |
| `newsletter.ts`, `feed-xml.ts`, `robots-txt.ts` | the calls in the posts of any newsletter |
| `older.ts`, `locks.ts` | older calls, and the record of our own screens |
| `valuation-base.ts` | the starting point of the price calculator |
| `aging.ts`, `year-review.ts` | how calls do over time, and the year's results |
| `calendar.ts` | when a company should report next, and when a call reaches a milestone |
| `signal-score.ts`, `setups.ts`, `events.ts`, `simulator.ts` | the signal, screens, feed and simulator |

What a reader sees about their own stocks (inbox, email, notifications, weekly email and `/replay`) comes from one place, `src/lib/inbox.ts`, so they always agree. Price alerts use the daily close.

A post goes live by itself only when the headline or an explicit ticker names the company. The rest wait for you:

```bash
npm run review
```

It lists what is waiting and prints the lines to add to `src/data/editorial-overrides.ts`. That file also holds corrections made by hand. Add an entry to `/corrections` when you change it.

## Going live with payments

Copy `.env.example` to `.env.local` for local work, and add the same names in Vercel under Settings, Environment Variables.

1. **Price data.** Without a key the engine uses Yahoo, whose terms do not allow commercial use. Get a licensed feed before charging anyone. Tiingo and EODHD are supported: add `TIINGO_API_KEY` or `EODHD_API_KEY` in two places: as a repository secret on GitHub, where the prices of every call are fetched, and in Vercel, because `/check` fetches prices when a visitor asks for them. Until Vercel has a key, `/check` stays closed on the live site and says so. It works in previews and locally. A check has no limit per visitor, only three at once, and each answer is kept for a day.
2. **Vercel.** Move the project to a Pro plan. The free plan is for non-commercial use.
3. **Supabase.** Run the three files in `supabase/migrations/` in the SQL editor, in order. They are safe to run twice and create no tables outside the `stockpitches` schema. Expose that schema under Settings, API, and add your domain to the redirect URLs under Authentication. A project of its own is best: if you share one with another app, both apps share the sign-in emails and the list of users, so keep the other app's Site URL, and delete a reader's rows in `stockpitches` and not their login.
4. **Stripe.** Add the secret key and a webhook to `https://stockpitches.com/api/stripe/webhook` with these events: `checkout.session.completed`, `customer.updated`, `invoice.paid`, `invoice.payment_failed`, and `customer.subscription.` followed by `created`, `updated`, `deleted`, `paused`, `resumed` and `trial_will_end`. No products or prices need creating. In the customer portal settings, allow cancelling and updating the card. The site sends the trial reminder itself, so leave Stripe's own one off.
5. **Resend.** Verify the sending domain, then add the key and a postal address. The weekly email does not go out without an address, because the law requires one.
6. **Secrets.** Set `CRON_SECRET` and `METER_COOKIE_SECRET` to long random strings, then redeploy, because some pages are built with these settings.
7. **Notifications.** Run `npx web-push generate-vapid-keys` and add the pair in Vercel. They go out once a day. For every update, also add the secret `CRON_SECRET` and the variable `SITE_URL` on GitHub.
8. **Brokers.** Make a SnapTrade account and add its two keys and `BROKER_SECRET_KEY`. Five connections are free. After that SnapTrade charges a monthly fee and a price per reader, so check that against your price first.
9. **Reading new posts.** Optional. With `ANTHROPIC_API_KEY` as a secret and `POST_READER_MODEL` as a variable on GitHub, new posts are read for what the author claims. Without them, only the claims already in the code are graded.
10. **Search engines.** Set `NEXT_PUBLIC_ALLOW_INDEXING=true` when you are ready to be found.
