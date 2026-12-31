import type { Metadata } from 'next';
import Link from 'next/link';
import { brokerKeys } from '@/lib/broker';
import { SITE_URL } from '@/lib/format';
import { FREE_LIMITS, FOUNDING_SEATS, PRICES_USD, PRO_LIMITS, REFUND_DAYS, TRIAL_DAYS } from '@/lib/plans';
import { pushKeys } from '@/lib/push';
import { getAllAuthors, getCalls, getEvents, getSetups, getTrackRecord } from '@/lib/repository';
import { MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { PricingCards } from '@/components/PricingCards';
import { ReplayInvite } from '@/components/ReplayInvite';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Pricing',
  description: `Free to read. Pro is $${PRICES_USD.pro.month} a month or $${PRICES_USD.pro.year} a year, with a ${TRIAL_DAYS}-day trial that needs no card.`,
  alternates: { canonical: `${SITE_URL}/pricing` },
};

const COMPARE: [string, string, string][] = [
  ['Every call, with its result against the index', 'Yes', 'Yes'],
  ['Author scoreboard and track records', 'Yes', 'Yes'],
  ['Short reports, and insider buying in every US-listed company', 'Yes', 'Yes'],
  ['Check any newsletter: how its public picks did', 'Yes', 'Yes'],
  ['Full dossiers: filings behind each check, signal parts, insider trades', `${FREE_LIMITS.dossiers} a month`, 'All of them'],
  ['Any US stock you own: its filings, warnings and next report', 'Yes', 'Yes'],
  ['What each report said, compared with a year earlier', 'Yes', 'Yes'],
  ['Whether a dividend is covered, who owns more than 5%, and what changed in the annual report', 'Yes', 'Yes'],
  ['A short note before a stock you own reports', 'On the stock’s page', 'Also in your inbox and by email'],
  ['A year of past alerts for your stocks', 'Yes', 'Yes'],
  ['Setups', 'Top result of each', 'Full lists'],
  ['How our own setups turned out', 'Yes, each list after four weeks', 'Yes, from the first day'],
  ['New alerts: failed checks, warnings in filings, insider buying, big moves', `${FREE_LIMITS.signalDelayDays} days late`, 'As soon as we have them'],
  ['Strategy simulator', 'Four ready-made tests', 'Any rules you like'],
  ['Results from each company’s filings, up to four years back', 'Yes', 'Yes'],
  ['What a price assumes, with your own numbers', 'Yes', 'Yes'],
  ['Market map, author comparison and year in review', 'Yes', 'Yes'],
  ['Stock screener', 'Every filter and match', 'Every filter and match, with export'],
  ['Saved screens that tell you about new matches', `${FREE_LIMITS.screens}`, `${PRO_LIMITS.screens}`],
  ['Compare up to four stocks', 'Yes', 'Yes'],
  ['Calendar of reports and milestones', 'Yes', 'Yes, and your calendar app keeps itself up to date'],
  ['Your inbox in a feed reader', 'No', 'Yes'],
  ['Portfolio', `${FREE_LIMITS.positions} stocks`, `${PRO_LIMITS.positions} stocks`],
  ...(brokerKeys() ? ([['Stocks read from your broker', 'No', 'Yes']] as [string, string, string][]) : []),
  ['Inbox', `${FREE_LIMITS.signalDelayDays} days late`, 'As soon as we have it'],
  ['Portfolio checkup', 'What stands out', 'Also against the index, and what moves together'],
  ['Your results against the index', 'Yes', 'Yes'],
  ['Journal, with a reminder to look again', `${FREE_LIMITS.notes} notes`, `${PRO_LIMITS.notes} notes, and reminders by email`],
  ['Price alerts', `${FREE_LIMITS.priceAlerts}`, `${PRO_LIMITS.priceAlerts}`],
  ['Your own checks', `${FREE_LIMITS.theses}`, `${PRO_LIMITS.theses}`],
  ['Follow an author’s case, and hear when a claim fails', `${FREE_LIMITS.cases}`, `${PRO_LIMITS.cases}`],
  ['Your own calls, scored', `${FREE_LIMITS.calls}`, `${PRO_LIMITS.calls}`],
  ['Alerts by email', 'No', 'Yes'],
  // Never promised on a site that cannot send them.
  ...(pushKeys() ? ([['Notifications on your phone and computer', 'No', 'Yes']] as [string, string, string][]) : []),
  ['A monthly look back at what we caught on your stocks', 'On the site', 'On the site and by email'],
  ['Weekly brief', 'Yes', 'Yes, with your stocks first'],
  ['Spreadsheet export and API', 'No', 'Yes'],
];

const QUESTIONS: [string, React.ReactNode][] = [
  [
    'Will this tell me what to buy?',
    'No. It shows what others have publicly recommended, how those calls turned out, and what the filings say. The decision stays with you.',
  ],
  [
    'How long is the track record?',
    `It goes back to January 2024 for the authors whose older posts are public. ${getAllAuthors().filter((a) => getTrackRecord(a.id).scoredCalls >= MIN_CALLS_TO_RANK).length} authors have enough calls to rank, and most have fewer than twenty. We show how uncertain that makes each number, and we would rather you knew before you paid.`,
  ],
  [
    'What happens when the trial ends?',
    'If you never added a card, it simply stops and you are back on the free plan. If you did, we email you about three days before the first charge.',
  ],
  [
    'How do I cancel?',
    `Open your account and choose Manage billing. It takes two clicks and nobody will try to talk you out of it. If you change your mind within ${REFUND_DAYS} days of a payment, write to us and we refund it in full.`,
  ],
  [
    'Where do the numbers come from?',
    <>
      Prices are end of day. Company figures come from SEC filings, and we link the filing.{' '}
      <Link href="/methodology" className="text-link">
        Read how scoring works
      </Link>{' '}
      or see{' '}
      <Link href="/corrections" className="text-link">
        what we have corrected
      </Link>
      .
    </>,
  ],
  ['Can an author pay for a better score?', 'No. Authors cannot pay to be listed, ranked, or removed from a losing call.'],
];

export default function PricingPage() {
  const waiting = getSetups().reduce((n, s) => n + Math.max(0, s.rows.length - FREE_LIMITS.setupRows), 0);
  return (
    <div className="container page-shell">
      <header className={`page-head ${styles.head}`}>
        <h1>Know when the story changes on a stock you own.</h1>
        <p>
          Reading is free. Pro watches for you: {getCalls().length} calls, {getEvents().length.toLocaleString('en-US')} signals and {waiting} more
          setups on the board today.
        </p>
      </header>
      <PricingCards />
      <p className={`muted small ${styles.founding}`}>
        The founding price is for the first {FOUNDING_SEATS} members and stays the same for as long as you keep the
        subscription.
      </p>

      <section className="section">
        <div className="section-head">
          <h2>What you get</h2>
        </div>
        <div className="table-card">
          <table className={`data-table ${styles.compare}`}>
            <thead>
              <tr>
                <th>
                  <span className="visually-hidden">Feature</span>
                </th>
                <th>Free</th>
                <th>Pro</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map(([feature, free, pro]) => (
                <tr key={feature}>
                  <th scope="row">{feature}</th>
                  <td className="muted">{free}</td>
                  <td>{pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ReplayInvite />

      <section className="section">
        <div className="section-head">
          <h2>Before you decide</h2>
        </div>
        <dl className={styles.questions}>
          {QUESTIONS.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
