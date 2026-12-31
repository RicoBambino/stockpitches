import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';
import { TextPage } from '@/components/TextPage';

export const metadata: Metadata = {
  title: 'Privacy',
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy" intro="In effect from December 31, 2026.">
      <h2>If you do not sign in</h2>
      <p>
        Your portfolio, alerts, calls, notes and followed authors are stored in your browser, and so is your choice of light
        or dark. To fill your inbox, your browser sends us the tickers, authors, checks, prices and screens you watch, and
        the dates and prices of your notes. To score your own calls it sends the ticker, side and dates. The checkup needs
        the proportions of your mix, and your results also need the price you paid and the day you bought. We answer and keep
        none of it. We are never sent how many shares you own or what your notes say. One cookie remembers which full
        dossiers you opened this month.
      </p>
      <h2>If you sign up for the weekly brief</h2>
      <p>
        We store your email address, and a scrambled form of your internet address that only lets us spot someone signing up
        strangers. You get nothing until you open the link we send you.
      </p>
      <h2>If you sign in</h2>
      <p>
        We store your email address, your portfolio (tickers, and shares, cost and purchase dates if you enter them), your
        notes, checks, price alerts, saved screens and own calls, which inbox items you have read, the authors you follow,
        your email settings, and how often your API keys are used. A cookie keeps you signed in. Stripe handles payments. We
        store the status of your plan and Stripe’s customer number, never your card details.
      </p>
      <p>
        If you switch on private links for your calendar app or feed reader, anyone who has a link can read what is in it. You
        can replace or switch off the links at any time, and the old ones stop working at once.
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
