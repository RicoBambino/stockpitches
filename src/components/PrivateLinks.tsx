'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, Link2 } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { UpgradeNote } from '@/components/ui';
import styles from './PrivateLinks.module.css';

/** The reader's calendar and inbox in the apps they already use. */
export function PrivateLinks() {
  const { portfolio, switchLinks, authenticated, entitlement, isPro, ready } = usePro();
  const [copied, setCopied] = useState<'ics' | 'xml' | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  if (!ready) return null;

  const change = async (on: boolean) => {
    setState('busy');
    setCopied(null);
    setState((await switchLinks(on)) ? 'idle' : 'failed');
  };
  const failed = 'That did not work, so nothing has changed. Please try again.';

  const { userId } = entitlement;
  const key = portfolio.feedKey;
  const address = (kind: 'ics' | 'xml') => `${window.location.origin}/api/mine/${userId}.${key}.${kind}`;
  const copy = async (kind: 'ics' | 'xml') => {
    try {
      await navigator.clipboard.writeText(address(kind));
      setCopied(kind);
    } catch {
      window.prompt('Copy this address', address(kind));
    }
  };

  let body: React.ReactNode;
  if (!isPro) {
    body = <UpgradeNote>Pro puts your dates in your own calendar app and your inbox in a feed reader.</UpgradeNote>;
  } else if (!authenticated || !userId) {
    body = (
      <p className="muted">
        <Link href="/login" className="text-link">
          Sign in
        </Link>{' '}
        first, so the links know which list is yours.
      </p>
    );
  } else if (!key) {
    body = (
      <>
        <button type="button" className="btn btn-primary" disabled={state === 'busy'} onClick={() => change(true)}>
          Make my links
        </button>
        <p className="muted small" role="status">
          {state === 'failed' && failed}
        </p>
      </>
    );
  } else {
    body = (
      <>
        <ul className={styles.links}>
          <li>
            <div>
              <strong>Calendar</strong>
              <p>Report dates for your stocks and the days you asked to look again. It follows your portfolio.</p>
            </div>
            <div>
              <a href={address('ics').replace(/^https?:/, 'webcal:')} className="btn btn-primary btn-sm">
                <CalendarPlus size={15} aria-hidden="true" /> Subscribe
              </a>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy('ics')}>
                <Link2 size={15} aria-hidden="true" /> {copied === 'ics' ? 'Copied' : 'Copy link'}
              </button>
            </div>
          </li>
          <li>
            <div>
              <strong>Inbox feed</strong>
              <p>Everything in your inbox, for any RSS reader.</p>
            </div>
            <div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy('xml')}>
                <Link2 size={15} aria-hidden="true" /> {copied === 'xml' ? 'Copied' : 'Copy link'}
              </button>
            </div>
          </li>
        </ul>
        <p className="muted small" role="status">
          {state === 'failed'
            ? failed
            : 'Anyone with these links can see your stocks and read the notes you asked to look at again, so keep them to yourself.'}{' '}
          <button
            type="button"
            className={styles.quiet}
            disabled={state === 'busy'}
            onClick={() => change(true)}
          >
            Replace them
          </button>{' '}
          <button type="button" className={styles.quiet} disabled={state === 'busy'} onClick={() => change(false)}>
            Switch them off
          </button>
        </p>
      </>
    );
  }
  return (
    <section id="apps">
      <div className="section-head">
        <h2>In your own apps</h2>
        <p>Keep your dates and your inbox where you already look.</p>
      </div>
      {body}
    </section>
  );
}
