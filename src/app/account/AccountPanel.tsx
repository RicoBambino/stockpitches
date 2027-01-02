'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { AccountView } from '@/app/api/account/route';
import { usePro } from '@/context/ProContext';
import { phoneState, switchOff, switchOn, type PhoneState } from '@/lib/phone';
import { REFUND_DAYS, TRIAL_DAYS } from '@/lib/plans';
import { ApiKeys } from './ApiKeys';
import { Downloads } from './Downloads';
import styles from './account.module.css';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; view: AccountView };

const PRIVACY_EMAIL = 'privacy@stockpitches.com';
const SUPPORT_EMAIL = 'support@stockpitches.com';
const PILL = { good: 'pill-emerald', warn: 'pill-amber', plain: 'pill-neutral' };

const cameFromCheckout = () => new URLSearchParams(window.location.search).get('welcome') === '1';

function Switch(props: {
  title: string;
  children: React.ReactNode;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className={styles.switchRow}>
      <div>
        <strong id={id}>{props.title}</strong>
        <p className="small">{props.children}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={props.on}
        aria-labelledby={id}
        disabled={props.disabled}
        className={styles.switch}
        onClick={() => props.onChange(!props.on)}
      >
        <span aria-hidden="true" />
      </button>
    </div>
  );
}

function Plan({ view }: { view: AccountView }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { membership } = view;

  async function openBilling(action?: 'add_card') {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch('/api/stripe/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setProblem(data.error ?? 'We could not open the billing page. Please try again.');
    } catch {
      setProblem('We could not reach the server. Please try again.');
    }
    setBusy(false);
  }

  return (
    <section className={`card ${styles.block}`}>
      <div className={styles.planHead}>
        <h2 className="display">{membership.name}</h2>
        <span className={`pill ${PILL[membership.tone]}`}>{membership.status}</span>
      </div>
      <p className={styles.text}>{membership.detail}</p>
      <div className={styles.actions}>
        {view.hasBilling && membership.needsCard && (
          <button type="button" className="btn btn-emerald" disabled={busy} onClick={() => openBilling('add_card')}>
            {membership.status === 'Free trial' ? 'Add a card' : 'Update my card'}
          </button>
        )}
        {!view.isPro && (
          <Link href="/pricing" className="btn btn-emerald">
            {view.hasBilling ? 'See Pro' : `Try Pro free for ${TRIAL_DAYS} days`}
          </Link>
        )}
        {view.hasBilling && (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => openBilling()}>
            {busy ? 'One moment' : 'Manage billing'}
          </button>
        )}
      </div>
      {problem && (
        <p className="down small" role="alert">
          {problem}
        </p>
      )}
      {view.hasBilling && (
        <p className="muted small">
          Cancel, change your card or get invoices under Manage billing. If you change your mind within {REFUND_DAYS} days of
          a payment, write to{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-link">
            {SUPPORT_EMAIL}
          </a>{' '}
          and we refund it in full.
        </p>
      )}
    </section>
  );
}

function Emails({ view, onSaved }: { view: AccountView; onSaved: (alerts: AccountView['alerts']) => void }) {
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const { alerts, isPro } = view;

  async function change(patch: Partial<AccountView['alerts']>) {
    setSaving(true);
    setNote(null);
    onSaved({ ...alerts, ...patch });
    try {
      const res = await fetch('/api/account/alerts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNote({ bad: false, text: 'Saved.' });
    } catch (err) {
      onSaved(alerts);
      setNote({ bad: true, text: (err instanceof Error && err.message) || 'That was not saved. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`card ${styles.block}`} id="emails">
      <h2>Emails</h2>
      <Switch
        title="Alerts about your stocks"
        on={alerts.instantAlerts}
        disabled={saving || (!isPro && !alerts.instantAlerts)}
        onChange={(instantAlerts) => change({ instantAlerts })}
      >
        One email a day at most, and only when something changed on a stock you own, an author or case you follow, or a check,
        price or screen you set. Once a month you also get a look back at what we caught.{' '}
        {!isPro && (
          <Link href="/pricing" className="text-link">
            Comes with Pro
          </Link>
        )}
      </Switch>
      <Switch
        title="The weekly brief"
        on={alerts.weeklyDigest}
        disabled={saving}
        onChange={(weeklyDigest) => change({ weeklyDigest })}
      >
        {isPro ? 'Every Sunday, with your own stocks first.' : 'Every Sunday, free. With Pro your own stocks come first.'}
      </Switch>
      {!view.emailReady && (
        <p className="muted small">This site cannot send email yet. Your choice is saved and starts as soon as it can.</p>
      )}
      <p className={`small ${note?.bad ? 'down' : 'muted'} ${styles.note}`} role="status">
        {note?.text}
      </p>
    </section>
  );
}

const PHONE_HELP: Record<PhoneState, string | null> = {
  loading: null,
  off: null,
  on: null,
  blocked: 'Your browser is set to block notifications from this site. Allow them in its settings, then come back.',
  install: 'On an iPhone or iPad, add StockPitches to your home screen first. Open it from there and switch this on.',
  unsupported: 'This browser cannot show notifications. Try Chrome, Edge, Firefox or Safari.',
};

function Phone({ publicKey, isPro }: { publicKey: string; isPro: boolean }) {
  const [state, setState] = useState<PhoneState>('loading');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);

  useEffect(() => {
    let stopped = false;
    phoneState()
      .then((s) => !stopped && setState(s))
      .catch(() => !stopped && setState('unsupported'));
    return () => {
      stopped = true;
    };
  }, []);

  async function change(on: boolean) {
    setSaving(true);
    setNote(null);
    try {
      const { state: next, tested } = on ? await switchOn(publicKey) : { state: await switchOff(), tested: false };
      setState(next);
      if (next === 'on') {
        setNote({ bad: false, text: tested ? 'On. We just sent a first one so you can see it works.' : 'On. The first one comes with the next change.' });
      } else if (!on) setNote({ bad: false, text: 'Off on this device.' });
    } catch (err) {
      setNote({ bad: true, text: (err instanceof Error && err.message) || 'That did not work. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`card ${styles.block}`} id="phone">
      <h2>Notifications</h2>
      <Switch
        title="Notify me on this device"
        on={state === 'on'}
        disabled={saving || (state !== 'on' && (state !== 'off' || !isPro))}
        onChange={change}
      >
        The same alerts as the email, sooner. We check after every update, about four times a day, and send one notification
        however much changed.{' '}
        {!isPro && (
          <Link href="/pricing" className="text-link">
            Comes with Pro
          </Link>
        )}
      </Switch>
      {isPro && PHONE_HELP[state] && <p className="small">{PHONE_HELP[state]}</p>}
      <p className={`small ${note?.bad ? 'down' : 'muted'} ${styles.note}`} role="status">
        {note?.text}
      </p>
    </section>
  );
}

function CloseAccount({ email }: { email: string | null }) {
  const subject = encodeURIComponent('Please delete my account');
  const body = encodeURIComponent(`Please delete the StockPitches account for ${email ?? 'this address'}.`);
  return (
    <section className={`card ${styles.block}`}>
      <h2>Delete your account</h2>
      <p className={styles.text}>
        Write to us from {email ?? 'your account address'}. We cancel any subscription and end any connection to
        your broker. Then we delete your portfolio, alerts, screens and calls, what you wrote as an author, your email and phone
        settings and your API keys, and we write back when it is done. This cannot be undone.
      </p>
      <div className={styles.actions}>
        <a href={`mailto:${PRIVACY_EMAIL}?subject=${subject}&body=${body}`} className="btn btn-secondary">
          Ask for deletion
        </a>
      </div>
      <p className="muted small">
        If no email window opens, send a message to <span className={styles.wrap}>{PRIVACY_EMAIL}</span>.
      </p>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true">
      <p className="visually-hidden" role="status">
        Loading your account
      </p>
      {[150, 210, 180].map((height) => (
        <div key={height} className={`card ${styles.block} ${styles.placeholder}`} style={{ height }} />
      ))}
    </div>
  );
}

function Welcome({ alertsOn, hasStocks }: { alertsOn: boolean; hasStocks: boolean }) {
  return (
    <section className={styles.welcome}>
      <h2 className="display">Pro is on. Thank you for joining.</h2>
      <p>
        {alertsOn
          ? 'Email alerts are on: one a day at most, and you can switch them off below.'
          : 'Email alerts are off. You can switch them on below, and you get one a day at most.'}{' '}
        {!hasStocks && 'They need to know which stocks you own, so add those next.'}
      </p>
      {/* A full page load, because the rest of the site still thinks this reader is on the free plan. */}
      <a href="/portfolio" className="btn btn-emerald">
        {hasStocks ? 'Open my portfolio' : 'Add my stocks'}
      </a>
    </section>
  );
}

export function AccountPanel() {
  const router = useRouter();
  const { signOut, ready, portfolio } = usePro();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [welcome, setWelcome] = useState(false);

  const refresh = useCallback(async (): Promise<AccountView | null> => {
    const fresh = cameFromCheckout();
    try {
      const res = await fetch(`/api/account${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.status === 401) {
        router.replace('/login?next=/account');
        return null;
      }
      if (!res.ok) throw new Error(data.error);
      setLoad({ state: 'ready', view: data });
      setWelcome(fresh);
      return data;
    } catch (err) {
      setLoad({
        state: 'error',
        message: (err instanceof Error && err.message) || 'We could not load your account. Please try again.',
      });
      return null;
    }
  }, [router]);

  useEffect(() => {
    let stopped = false;
    (async () => {
      // Stripe can take a few seconds to report a new trial, so look again before settling.
      for (let i = 0; i < 4 && !stopped; i++) {
        const view = await refresh();
        if (!view || view.isPro || !cameFromCheckout()) return;
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [refresh]);

  const view = load.state === 'ready' ? load.view : null;
  return (
    <>
      <header className={`page-head ${styles.head}`}>
        <h1>Your account</h1>
        {view && (
          <p>
            Signed in as <span className={styles.wrap}>{view.email}</span>.{' '}
            <button type="button" className={`text-link ${styles.signOut}`} onClick={signOut}>
              Sign out
            </button>
          </p>
        )}
      </header>

      {load.state === 'loading' && <Loading />}
      {load.state === 'error' && (
        <div className="empty" role="alert">
          <p>{load.message}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setLoad({ state: 'loading' });
              refresh();
            }}
          >
            Try again
          </button>
        </div>
      )}
      {view && (
        <>
          {welcome &&
            (view.isPro ? (
              <Welcome alertsOn={view.alerts.instantAlerts} hasStocks={!ready || portfolio.positions.length > 0} />
            ) : (
              <section className={styles.welcome} role="status">
                <h2 className="display">Setting up Pro</h2>
                <p>This usually takes a few seconds. If nothing changes after a minute, reload this page.</p>
              </section>
            ))}
          <Plan view={view} />
          <Emails
            view={view}
            onSaved={(alerts) => setLoad((now) => (now.state === 'ready' ? { ...now, view: { ...now.view, alerts } } : now))}
          />
          {view.pushKey && <Phone publicKey={view.pushKey} isPro={view.isPro} />}
          {view.isPro ? (
            <>
              <Downloads />
              <ApiKeys initial={view.keys} limit={view.keyLimit} dailyRequests={view.dailyRequests} />
            </>
          ) : (
            <section className={`card ${styles.block}`}>
              <h2>Spreadsheets and API</h2>
              <p className={styles.text}>
                Pro lets you download every call, record and signal as a spreadsheet, or read them from your own scripts.
              </p>
              {view.keys.length > 0 && (
                <p className="muted small">
                  Your {view.keys.length === 1 ? 'key is' : `${view.keys.length} keys are`} still here and will work again when
                  Pro is back.
                </p>
              )}
            </section>
          )}
          <CloseAccount email={view.email} />
        </>
      )}
    </>
  );
}
