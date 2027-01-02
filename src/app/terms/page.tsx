import type { Metadata } from 'next';
import Link from 'next/link';
import { FOUNDING_SEATS, PRICES_USD, REFUND_DAYS, TRIAL_DAYS } from '@/lib/plans';
import { SITE_URL } from '@/lib/format';
import { TextPage } from '@/components/TextPage';

export const metadata: Metadata = {
  title: 'Terms',
  alternates: { canonical: `${SITE_URL}/terms` },
};

export default function TermsPage() {
  return (
    <TextPage title="Terms" intro="In effect from December 31, 2026.">
      <h2>What we provide</h2>
      <p>
        StockPitches tracks public stock pitches, measures what happened next and compares them with SEC filings. It is
        information, not investment, legal or tax advice, and not an offer to buy or sell anything. Please read the{' '}
        <Link href="/disclaimer" className="text-link">
          disclaimer
        </Link>
        .
      </p>
      <h2>Plans and renewal</h2>
      <p>
        Pro costs ${PRICES_USD.pro.month} a month or ${PRICES_USD.pro.year} a year. The founding plan costs $
        {PRICES_USD.founding.year} a year, is open to the first {FOUNDING_SEATS} members, and keeps that price for as long as
        the subscription stays active. Tax may be added where it applies.
      </p>
      <p>
        A paid plan renews automatically at the end of each month or year, at the price you signed up for, until you cancel. We
        email you before any price change, and it never applies to a period you have already paid for.
      </p>
      <h2>Free trial</h2>
      <p>
        New members can try Pro for {TRIAL_DAYS} days without a card. If you do not add one, the trial ends and nothing is
        charged. If you do, your plan starts when the trial ends. One trial per person.
      </p>
      <h2>Cancelling and refunds</h2>
      <p>
        You can cancel at any time from your account, under Manage billing. You keep Pro until the end of the period you paid
        for. If you ask within {REFUND_DAYS} days of a payment, we refund it in full. Write to{' '}
        <a href="mailto:support@stockpitches.com" className="text-link">
          support@stockpitches.com
        </a>
        .
      </p>
      <h2>Using the data</h2>
      <p>
        Pro includes exports and an API for your own use. Please do not resell or republish the data in bulk, or share your
        API keys.
      </p>
      <h2>Other people’s work</h2>
      <p>
        We link to the original post and show only its title, date and a short excerpt. We do not bypass paywalls or republish
        articles. Copyright stays with the author, and a listing here does not mean the author endorses us.
      </p>
      <h2 id="author-removal">Authors: corrections and removal</h2>
      <p>
        If your work is listed here, you can ask us to correct it, or to remove your posts and stop following your feed. Email{' '}
        <a href="mailto:editorial@stockpitches.com" className="text-link">
          editorial@stockpitches.com
        </a>{' '}
        with the links concerned. We act on verified removal and copyright requests within 24 hours.
      </p>
      <p>
        You can also show that a publication is yours at the{' '}
        <Link href="/authors/desk" className="text-link">
          author desk
        </Link>
        . Then you can reply under your own calls, say when you sold, and say whether a claim of yours came true. What you write is
        shown as yours and never changes a score. You are responsible for it, and we may hide a reply that is unlawful, abusive or
        not about the call.
      </p>
    </TextPage>
  );
}
