'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { annualSavingPct, PRICES_USD, PRO_LIMITS, REFUND_DAYS, TRIAL_DAYS, type BillingInterval, type PlanId } from '@/lib/plans';
import styles from './PricingCards.module.css';

const PRO_POINTS = [
  'Emails when a check fails, a price is reached, an insider buys, or someone shorts a stock you own',
  'A note before a stock you own reports, and when insiders anywhere buy together',
  'Every dossier, with the filing behind each check',
  'Setups, signals and your inbox without the delay',
  'Your own rules in the simulator, and your own mix against the index',
  `${PRO_LIMITS.positions} stocks, ${PRO_LIMITS.priceAlerts} price alerts, ${PRO_LIMITS.screens} saved screens and ${PRO_LIMITS.cases} cases to follow`,
  'Your dates in your own calendar app, spreadsheet export and API',
];

const FREE_POINTS = [
  'Every call and its result, with a receipt you can share',
  'The author scoreboard, and your own record next to it',
  'The full screener, market map, calculator and calendar',
  'Any newsletter checked, and any dividend',
  'Your results against the index, and a journal with reminders',
  'Three full dossiers a month',
  'Five stocks, three price alerts and one check of your own',
  'The weekly brief',
];

function Points({ items }: { items: string[] }) {
  return (
    <ul className={styles.points}>
      {items.map((p) => (
        <li key={p}>
          <Check size={16} aria-hidden="true" />
          {p}
        </li>
      ))}
    </ul>
  );
}

export function PricingCards() {
  const router = useRouter();
  const { isPro, authenticated, entitlement } = usePro();
  const [interval, setInterval] = useState<BillingInterval>('year');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function go(key: string, url: string, body?: object) {
    setBusy(key);
    setProblem(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      const data = await res.json();
      if (data.requiresAuth) router.push('/login?next=/pricing');
      else if (data.url) window.location.href = data.url;
      else setProblem(data.error ?? 'That did not work. Please try again.');
    } catch {
      setProblem('We could not reach the server. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  const checkout = (plan: PlanId, every: BillingInterval) =>
    authenticated ? go(plan, '/api/stripe/checkout', { plan, interval: every }) : router.push('/login?next=/pricing');

  const subscribed = isPro && entitlement.hasStripeCustomer;
  const price = PRICES_USD.pro[interval]!;

  return (
    <>
      {problem && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
      <div className={styles.cards}>
        <section className={styles.card}>
          <h2>Free</h2>
          <p className={styles.price}>$0</p>
          <p className={styles.under}>No account needed</p>
          <Points items={FREE_POINTS} />
          <Link href="/#ideas" className="btn btn-secondary">
            Start reading
          </Link>
        </section>

        <section className={`${styles.card} ${styles.pro}`}>
          <div className={styles.row}>
            <h2>Pro</h2>
            <div className={styles.toggle} role="group" aria-label="Billing">
              <button type="button" aria-pressed={interval === 'month'} onClick={() => setInterval('month')}>
                Monthly
              </button>
              <button type="button" aria-pressed={interval === 'year'} onClick={() => setInterval('year')}>
                Yearly, save {annualSavingPct()}%
              </button>
            </div>
          </div>
          <p className={styles.price}>
            ${price}
            <span>{interval === 'year' ? ' a year' : ' a month'}</span>
          </p>
          <p className={styles.under}>
            {interval === 'year' ? `$${(price / 12).toFixed(2)} a month, billed once a year` : 'Billed every month'}
          </p>
          <Points items={PRO_POINTS} />
          {subscribed ? (
            <button type="button" className="btn btn-emerald" disabled={busy !== null} onClick={() => go('portal', '/api/stripe/portal')}>
              Manage billing
            </button>
          ) : (
            <button type="button" className="btn btn-emerald" disabled={busy !== null} onClick={() => checkout('pro', interval)}>
              {busy === 'pro' ? 'One moment' : `Try it free for ${TRIAL_DAYS} days`}
            </button>
          )}
          <p className={styles.fine}>No card needed to start. Full refund within {REFUND_DAYS} days of a payment.</p>
        </section>

        <section className={styles.card}>
          <h2>Founding member</h2>
          <p className={styles.price}>
            ${PRICES_USD.founding.year}
            <span> a year</span>
          </p>
          <p className={styles.under}>
            Everything in Pro, ${PRICES_USD.pro.year! - PRICES_USD.founding.year!} less every year
          </p>
          <p className={styles.why}>
            We are early, and the record is short. Founding members get the lower price for taking that chance, and a direct
            line to say what should come next.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy !== null || subscribed}
            onClick={() => checkout('founding', 'year')}
          >
            {busy === 'founding' ? 'One moment' : 'Become a founding member'}
          </button>
          <p className={styles.fine}>Same trial and refund terms as Pro.</p>
        </section>
      </div>
    </>
  );
}
