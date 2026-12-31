import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';
import { TextPage } from '@/components/TextPage';

export const metadata: Metadata = {
  title: 'Privacy',
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy" intro="In effect from December 30, 2026.">
      <h2>If you do not sign in</h2>
      <p>
        Your portfolio, alerts, calls and followed authors are stored in your browser. To fill your inbox, your browser
        sends us the tickers, authors, checks, prices and screens you watch. To score your own calls it sends the ticker,
        side and dates, and for the checkup the proportions of your mix. We answer and keep none of it. Share counts, costs
        and notes are never part of that. One cookie remembers which full dossiers you opened this month.
      </p>
      <h2>If you sign up for the weekly brief</h2>
      <p>
        We store your email address, and a scrambled form of your internet address that only lets us spot someone signing up
        strangers. You get nothing until you open the link we send you.
      </p>
      <h2>If you sign in</h2>
      <p>
        We store your email address, your portfolio (tickers, and shares and cost if you enter them), your checks, price
        alerts, saved screens and own calls, which inbox items you have read, the authors you follow, your email settings, and how often your API keys are used. A cookie keeps you signed in. Stripe handles payments. We store the status of your plan and Stripe’s customer
        number, never your card details.
      </p>
      <h2>What we use it for</h2>
      <p>
        To sign you in, show your portfolio on other devices, send the emails you asked for, and manage your plan. We do not
        sell or rent your data, and we do not show it to authors or advertisers.
      </p>
      <h2>Who else handles it</h2>
      <p>Supabase stores accounts, Stripe takes payments, Resend sends email, and Vercel hosts the site and keeps short-lived technical logs of visits.</p>
      <h2>Leaving</h2>
      <p>
        The weekly brief and every alert have a link to unsubscribe. To delete your account and everything in it, write
        to{' '}
        <a href="mailto:privacy@stockpitches.com" className="text-link">
          privacy@stockpitches.com
        </a>
        .
      </p>
    </TextPage>
  );
}
