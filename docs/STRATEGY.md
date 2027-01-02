# Competition, positioning and business model

Pages were read on 29 December 2026. **[V]** means the vendor's own page. **[2H]** means a review or directory, so check it before quoting it. Prices are list prices and change often.

## The short version

- **What readers pay for today:** more ideas (Yellowbrick, Buzzberg), a rating (TipRanks, Zacks), or stock picks (Seeking Alpha Alpha Picks, Motley Fool).
- **What we did not find anyone selling:** a check of *other people's published pitches* against the filings that came after, with authors scored on the result. Not finding it is not proof that it does not exist, so the site never says "first" or "only".
- **The line that is safe to use:** "We check published pitches against the filings that came after."
- **The main threat is Yellowbrick.** It has far more pitches and already extracts the conditions an author says to watch. It could add outcomes. Our lead is the track record we build every day, so keeping the engine running matters more than adding features.
- **We should not compete on volume.** We follow about 80 live calls and 340 older ones. Buzzberg lists about 228,000 ideas.

## Who else is out there

| Product | Price | Strong at | Weak at |
| --- | --- | --- | --- |
| Yellowbrick | about $30/mo or $288/yr [2H] | 35,000+ pitches, clean summaries, author pages | Shows the stock's own return, not the return against the index. Extracts conditions to watch without saying whether they held |
| Buzzberg | not public | Volume, social coverage | We found posts credited to the wrong person |
| BuySide Digest | $30, $50 or $500/mo [V] | Fund letters | No returns. A fund that sold a stock can be listed as short |
| Seeking Alpha | Premium $299/yr, Alpha Picks $499/yr [V] | Reach, quant ratings | Trustpilot complaints about cancelling and refunds |
| TipRanks | $30 or $50/mo list, $9 or $15 on promotion [V] | Analyst rankings | Covers Wall Street analysts more than independent writers |
| CEO Watcher, Quiver | $49.99/mo list, $300/yr | Insider and political trades | No link to why anyone likes the stock |
| WhaleWisdom | $90 or $150 a quarter | 13F filings | Data is up to 45 days old by design |
| Value Investors Club, SumZero | free with a 45-day delay, gated | Quality of write-ups | Closed to most readers |
| EvidInvest, TickerTrac, Helm, mythesis.ai | $5 to $50/mo | Tracking *your own* thesis | You start from an empty page |
| Simply Wall St, Stock Analysis, Finviz, Koyfin | $79 to $468/yr | Data and screens | No opinions, so no accountability |

## Where we win, and where it shows on the site

| Gap | What we built |
| --- | --- |
| Readers cannot tell whether a price already assumes the good news | `/valuation` works out the growth a price needs, and compares it with what the company last reported |
| Nobody says what being late costs | `/timing` measures buying a week, two weeks or two months after the pitch |
| Nobody shows whether the pitch held up | SEC checks on every dossier, with the filing linked |
| Returns are shown without the market | "Versus index" on every row, measured from the next open |
| Records look better than they are | Hit rates with an uncertainty range. No ranking under three scored calls |
| Losers disappear | They stay. The home page says that following everyone would have lagged the S&P 500 |
| Ideas, filings and insider trades cost three subscriptions | One dossier, one portfolio page, one price |
| Nobody grades what the author actually said | Each claim is kept with its exact words, and graded once a filing can settle it |
| Services stop at the stocks they cover | Almost any US stock works: its filings, warnings and next report |
| Nobody can say what an alert service would have been worth | `/replay` lists a year of past alerts for the reader's stocks, with what came after, good or bad |
| Nobody can check a newsletter before paying for it | `/check` reads the public posts of any newsletter and shows how each pick did against the index |
| Insider alerts cost $49.99 a month elsewhere, without context | `/insiders` covers every US-listed company, for free. Pro tells you the day a group forms |
| Annual reports are too long to compare | The new, dropped and reworded risks, side by side, each linked to the filing |
| A dividend looks safe until it is cut | `/dividends` compares what is paid with what comes in, and owners hear when it stops being covered |
| Alerts come after the results, never before | A short note when a stock you own is about to report: what it said last time and what the author expected |
| A pitch is read once and forgotten | One tap follows an author’s case, and the reader hears when a claim fails |
| A subscriber cannot see what they paid for | `/portfolio/month` lists what we caught, and what the stock did afterwards, right or wrong |
| Stock screens are never held to account | `/setups/record` saves our own lists each week and scores them in public |
| The author has no say | Authors can prove a publication is theirs, reply, and report a sale. It never changes a score |
| Trackers start empty | Connect a broker, or paste your holdings or open a broker file at `/start` and see who is long, who is short and which checks fail |
| Nothing brings you back | An inbox, price alerts, saved screens that report new matches, and a calendar of what comes next |
| Brokers show a gain without the market | `/portfolio/results` puts the same dollars into the S&P 500 on the day of each purchase |
| Readers forget why they bought | A journal that brings each note back on a chosen day and asks whether it held up |
| Readers never learn whether they are any good | "My calls" scores the reader by the same rules as the authors, and marks calls added after the fact |
| Records are hard to check or pass on | A receipt for every call, with a share card that looks the same for wins and losses |
| Cancelling is a fight | No card for the trial, 30-day refund, cancel in the billing page |

## Pricing

| Plan | Price | Why |
| --- | --- | --- |
| Free | $0 | Every call and every score. This is the marketing, and search engines can read it |
| Pro | $12/mo or $99/yr | Under Yellowbrick, Seeking Alpha and TipRanks list prices, above Stock Analysis |
| Founding | $59/yr, first 100 members | Rewards people who join while the record is short |

The old $7/mo plan is gone. At that price the card fee takes about 7% of each payment, and it sets an expectation that is hard to raise later. All prices live in `src/lib/plans.ts`. Checkout reads them from there, so there are no prices to create in Stripe.

The line between free and Pro: **facts are free, attention is paid.** Free readers can look anything up. Pro watches for them, by email and on their phone, and gives them the working behind it.

Search, the screener, comparing, the map, the calculator, the calendar, public feeds and receipts are free, because they bring people in and give them something to share. Saving more than a few alerts, screens and calls is paid, and so are email, downloads and the past year of a reader's mix.

### What to expect

- Investing newsletters convert a median of 0.84% of free readers to paid. The top tenth reach 18.7%.
- About 72% of annual app subscribers cancel in the first year, and 35% of those do it in the first month. The first week has to deliver an alert about a stock the reader owns.
- Broker connections are free for five readers. After that SnapTrade costs $100 a month plus $1 to $2 for each connected reader, which takes 8% to 17% of a $12 plan before the fixed fee. Switch it on once it wins subscribers, not before. (snaptrade.com/pricing, read 31 December 2026)
- A licensed price feed at $199/mo needs about 25 annual subscribers to pay for itself.

At the median rate, 25 subscribers takes about 3,000 engaged free readers. That is the first real goal.

## Growth that does not depend on ads

1. **Author badges.** Each author page has an embeddable badge with their live record. Writers with good records have a reason to show it, and every badge links back.
2. **The weekly brief.** Free, every Sunday, with the reader's own stocks first for members.
3. **Search.** A page for every stock, author, sector and theme, plus questions people ask, such as what happened after a short report.
4. **Publishing the misses.** Posts such as "every pitch from the spring, scored" are easy to cite because they include the losers.

Later, once there is an audience: a paid tool for authors (verified corrections and audience data, never influence over a score), and an API plan for small funds. Both need a price licence that allows redistribution.

## What must happen before charging anyone

1. **License the price data.** The engine uses Yahoo when no other key is set, and Yahoo's terms do not allow commercial use. Databento Standard ($199/mo) allows redistribution. Confirm that it covers splits, dividends and enough history. Twelve Data Venture ($499/mo, or $414 billed yearly) is the simpler and more expensive option. Tiingo and EODHD are already supported in the code but need a commercial agreement.
2. **Move Vercel to Pro.** The Hobby plan is for non-commercial use.
3. **Have a lawyer read the site.** The model relies on being a publisher: the same information for everyone, no personal advice. Portfolio alerts filter that information and do not recommend anything. Points to raise: the publisher's exclusion (*Lowe v. SEC*), automatic-renewal laws (federal, California, New York and others), and how much of an author's text may be quoted.
4. **Grow the record.** Older public posts now take some authors back to January 2024, but most records are still small. Add sources slowly and keep the review queue strict. One wrongly credited call costs more trust than ten missing ones.

## What would prove this wrong

- Free readers look at the scoreboard but few add a portfolio. Then the paid product is not the one people want.
- Alerts are rare. Reading the filings of any US stock helps, but with five stocks a reader may still wait weeks for one. Price alerts and saved screens help, because the reader picks what sets them off. Watch the share of members who get an alert in their first 14 days.
- The calendar is wrong too often. Dates are our estimates, and the page says so. Against 332 past reports from 50 companies, an estimate based on last year's date was off by 1 day at the median and within 8 days 95% of the time. With only the latest report to go on, the median was 6 days and 95% fell within 35. The site relies on the weaker method until the engine has run once with report dates stored.
- Yellowbrick adds outcomes. Then compete on the filing checks and on trust, not on returns.

## Sources

joinyellowbrick.com, docs.joinyellowbrick.com, ceowatcher.com, buzzberg.ai, subscriptions.seekingalpha.com, tipranks.com/plans, buysidedigest.com/pricing, hedgefundalpha.com, insidermonkey.com, whalewisdom.com/pricing, evidinvest.com, mythesis.ai, thesischeck.io, tickertrac.com, stockanalysis.com/pro, digitalcontentnext.org (28 July 2026), RevenueCat's 2026 benchmarks, legal.yahoo.com, databento.com, twelvedata.com/pricing-business.
