import type { Metadata } from 'next';
import Link from 'next/link';
import { MIN_SESSIONS_TO_SCORE } from '@/engine/calls';
import { THIN_PCT } from '@/engine/dividend';
import { GROUP_DAYS } from '@/engine/insider-groups';
import { INSIDER_WINDOW_DAYS, MIN_COVERAGE_PCT } from '@/engine/signal-score';
import { COST_PCT_PER_SIDE } from '@/engine/simulator';
import { MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { SITE_URL } from '@/lib/format';
import { TextPage } from '@/components/TextPage';

export const metadata: Metadata = {
  title: 'How scoring works',
  description:
    'What counts as a call, how returns are measured against the index, how SEC checks are graded, and what we leave out.',
  alternates: { canonical: `${SITE_URL}/methodology` },
};

export default function MethodologyPage() {
  return (
    <TextPage
      title="How scoring works"
      intro="The rules are the same for every author, and we would rather leave a call out than guess."
    >
      <h2>What counts as a call</h2>
      <p>
        A post becomes a call when it takes a side on one stock. Link roundups, interviews, portfolio reviews and neutral
        commentary are listed on the stock’s page but never scored. If the author says long, short, buying or selling, we
        use their words. If a write-up makes a clear case without naming a side, we read it from the text and say so next to
        the call.
      </p>
      <p>
        Each author gets one call per stock and side. Later posts about it count as follow-ups, so nobody earns credit twice
        for the same idea.
      </p>
      <p>
        A post goes live by itself only when its headline or an explicit ticker names the company. Otherwise a person checks it
        first.
      </p>

      <h2>Entry price and return</h2>
      <p>
        The clock starts at the opening price on the first trading day after the post. That is the earliest price a reader
        could reasonably have paid. Prices are adjusted for splits and dividends. For a short, a falling stock is a gain.
      </p>
      <p>
        Every return is compared with an index fund over the same days: IWM for companies worth less than $5 billion, SPY for
        larger ones. “Versus index” is the difference in percentage points. For a short, it is how far the stock fell behind
        the index.
      </p>
      <p>
        A call is scored once it has {MIN_SESSIONS_TO_SCORE} trading days behind it. If we have no price for the day after
        the post, we show the call without a score. Calls you write down yourself, under My
        calls, follow the same rules.
      </p>

      <h2>Author records</h2>
      <p>
        An author is ranked after {MIN_CALLS_TO_RANK} scored calls. The rank uses the average result against the index, pulled
        toward zero when there are few calls, and a single result counts for no more than 60 points either way. Next to each
        hit rate we show the range the true rate probably sits in, using a 95% Wilson interval. With four or five calls that
        range is wide, and it should be.
      </p>
      <p id="older">
        Records reach back to January 2024 where a publication lists its older posts in public. We read those headlines, and the line
        under them, and noted which side each one took. We did that before looking up any price. Interviews, guests, roundups and posts
        with no clear side were left out, and so were publications that ask automated readers to stay away. When a company was bought or
        has left the market we often have no price, so that call is listed without a result. Many takeovers were good for the author and
        many delistings were bad, so a record can be a little better or worse than it looks.
      </p>

      <h2>What the author said</h2>
      <p>
        We read each post for the author’s own price target, the claims that will turn out true or false, and when they plan to
        sell. We keep a claim only with the exact words it comes from, and we show those words next to it. Paid posts are read
        only as far as anyone can open them.
      </p>
      <p>
        Where a company’s filings can settle a claim, we grade it. If the date is still ahead, it waits. If filings cannot
        settle it, we say so. A target counts as reached on the first day the stock trades there after our entry, with prices
        adjusted for dividends and splits. When an author gives only a percentage, we work out the price from our entry.
      </p>

      <h2>SEC checks</h2>
      <p>
        Next to the author’s claims we run a few checks of our own, such as revenue growth or operating margin, against the
        company’s latest filings. We choose these checks, and we never present them as the author’s claims.
      </p>
      <ul>
        <li>
          <strong>Checks pass:</strong> the filings meet the numbers.
        </li>
        <li>
          <strong>Mixed checks:</strong> some pass, and some miss.
        </li>
        <li>
          <strong>Checks fail:</strong> one of the author’s own claims fails, or at least two checks do.
        </li>
        <li>
          <strong>Awaiting filings:</strong> nothing to grade yet.
        </li>
      </ul>
      <p>
        If two figures in a filing cannot both be right, we withhold them and say why on the stock’s page. We also withhold a
        P/E when the profit behind it did not come from running the business, such as the sale of a building.
      </p>

      <h2>Warnings in filings</h2>
      <p>
        Companies have to report some events within days, such as a change of auditor, figures that can no longer be relied on, a
        missed listing rule or a late report. We read these notices for every stock we follow, and we link the filing each time.
        A notice says that something happened. It does not say how bad it is.
      </p>

      <h2>Insiders across the market</h2>
      <p>
        Every day the SEC lists the trades that executives, directors and large shareholders report. We read every open-market
        purchase in a US-listed company. Three or more executives or directors within {GROUP_DAYS} days count as a group. Purchases
        under a fixed plan, offerings where everybody paid the same price, and trades reported more than {GROUP_DAYS} days late do
        not count. Some filers type a price that cannot be right, and we leave those out.
      </p>

      <h2 id="dividends">Is the dividend covered</h2>
      <p>
        We compare the dividends a company paid over its latest twelve months with the free cash flow of the same months. Banks,
        insurers and utilities are measured by net profit, and property companies by operating cash flow, because free cash flow
        misleads there. Above 100% the dividend is not covered. Above {THIN_PCT}% there is little to spare. One poor year can be
        paid from savings, so this is a reason to look and not a forecast of a cut.
      </p>

      <h2>Owners and annual reports</h2>
      <p>
        Anyone who holds more than 5% of a company has to file, and we show the latest filing of each. Index funds are listed but
        cause no alert. For annual reports we compare the risk section with the one from the year before, paragraph by paragraph.
        We show wording that is new, gone or changed. New wording can be a lawyer being careful, so read it in the filing.
      </p>

      <h2>Companies from abroad</h2>
      <p>
        They report to the SEC on other forms, often twice a year and in their own currency. We show their figures in that currency
        and do not mix them with a share price in dollars. Some countries let them report insider trades at home, so an empty
        list there does not mean that nobody traded.
      </p>

      <h2>Checking a newsletter</h2>
      <p>
        <Link href="/check" className="text-link">
          Our newsletter check
        </Link>{' '}
        reads the posts a site offers to everyone and counts the ones that name one US stock and take a side, or are a write-up of a
        single stock. Only the first post on a stock counts. A program does this without anyone looking over it, so the results stay
        off our scoreboard. If a site asks programs to stay away, we do.
      </p>

      <h2>Stocks nobody has pitched</h2>
      <p>
        You can look up almost any stock on a US exchange. If no author we follow has written about it, the page comes from its SEC
        filings alone, and it says so. We do not follow its price, and there is no signal, because there is no call to weigh.
      </p>

      <h2>The signal</h2>
      <p>
        The signal runs from 0 to 100, with 50 as neutral. It measures how much separate evidence lines up behind a call: how
        many independent authors agree (25%), their records (20%), the SEC checks (25%), insider trades in the last{' '}
        {INSIDER_WINDOW_DAYS} days (15%) and today’s price compared with the entry (15%). For a short, a high signal supports
        the short.
      </p>
      <p>
        Missing parts are left out and pull the total toward 50. If less than {MIN_COVERAGE_PCT}% of the weight has evidence,
        we show no number. The signal is not a forecast, and it does not reward a stock for having already gone up.
      </p>

      <h2>Our own record</h2>
      <p>
        Once a week we save every setup as it stands and score it the way we score authors, from the next opening price. Each
        list gets a code built on the one before, so an old list cannot be changed quietly.{' '}
        <Link href="/setups/record" className="text-link">
          See how our screens have done
        </Link>
        .
      </p>

      <h2>The simulator</h2>
      <p>
        It puts the same amount into each matching call and compares it with the same dollars in the S&amp;P 500 on the same
        days. It charges {COST_PCT_PER_SIDE}% each way and leaves out taxes and the cost of borrowing shares to short. These
        are hypothetical results. Nobody traded them.
      </p>

      <h2>What we would have told you</h2>
      <p>
        <Link href="/replay" className="text-link">
          This page
        </Link>{' '}
        goes back over the past year of filings, insider trades and calls with today’s rules, using the date each one became public.
        It then measures the stock against the index from the first close after that date. The site is newer than most of those
        alerts, so nobody received them at the time.
      </p>

      <h2>Your own results</h2>
      <p>
        For each holding we put the same dollars into the S&amp;P 500 on the day you bought. Both sides include dividends. We
        use the price you paid if you enter it, and that day’s close if you do not. If you bought before our prices begin,
        both sides start on the first day we have. Taxes, fees and shares you have already sold are left out.
      </p>

      <h2>What this cannot tell you</h2>
      <p>
        The record is short and covers the publications we follow, which is not every publication. We link to each author’s
        original post, so read it before you act on anything here. Found a mistake? Write to{' '}
        <a href="mailto:corrections@stockpitches.com" className="text-link">
          corrections@stockpitches.com
        </a>{' '}
        and it will show up in the{' '}
        <Link href="/corrections" className="text-link">
          corrections log
        </Link>
        .
      </p>
    </TextPage>
  );
}
