'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CopyButton } from '@/app/account/CopyButton';
import {
  EDITOR_EMAIL,
  NOTE_LIMIT,
  type AuthorNote,
  type DeskCall,
  type DeskPublication,
  type NoteKind,
  type Verdict,
} from '@/lib/author-desk';
import { formatDay } from '@/lib/format';
import styles from './desk.module.css';

const TROUBLE = 'We could not reach the server. Please try again.';

async function send<T>(url: string, method: string, body?: unknown): Promise<{ status: number; data: T & { error?: string } }> {
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, data: await res.json() };
}

/** Runs one request at a time and keeps the sentence to show about it. */
function useRequest() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  async function run(work: () => Promise<string | null>) {
    setBusy(true);
    setNote(null);
    try {
      const done = await work();
      if (done) setNote({ bad: false, text: done });
    } catch (err) {
      setNote({ bad: true, text: (err instanceof Error && err.message) || TROUBLE });
    }
    setBusy(false);
  }
  const status = (
    <p className={`small ${note?.bad ? 'down' : 'muted'}`} role="status">
      {note?.text}
    </p>
  );
  return { busy, run, status };
}

const ok = <T,>({ status, data }: { status: number; data: T & { error?: string } }): T => {
  if (status >= 400) throw new Error(data.error);
  return data;
};

type OnChange = (list: DeskPublication[]) => void;

function Proof({ pub, onChange }: { pub: DeskPublication; onChange: OnChange }) {
  const { busy, run, status } = useRequest();
  const desk = (method: string) => send<{ publications: DeskPublication[] }>('/api/authors/desk', method, { slug: pub.slug });
  return (
    <section className={`card ${styles.panel}`}>
      <h2>Show us that {pub.firm} is yours</h2>
      <ol className={styles.steps}>
        <li>
          <span>Copy this code.</span>
          <div className={styles.code}>
            <code>{pub.code}</code>
            <CopyButton text={pub.code} label="Copy" className="btn btn-secondary btn-sm" />
          </div>
        </li>
        <li>
          Paste it into your publication’s short description, or into any public post on {pub.feedHost}. A comment does not count.
        </li>
        <li>Press the button. Once we have seen the code you can take it out again.</li>
      </ol>
      <div className={styles.actions}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              onChange(ok(await desk('PUT')).publications);
              return null;
            })
          }
        >
          {busy ? 'Looking' : 'I added it'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() =>
            run(async () => {
              onChange(ok(await desk('DELETE')).publications);
              return null;
            })
          }
        >
          Not mine after all
        </button>
      </div>
      {status}
      <p className="muted small">
        Cannot add it? Write to{' '}
        <a href={`mailto:${EDITOR_EMAIL}`} className="text-link">
          {EDITOR_EMAIL}
        </a>{' '}
        from your publication’s address.
      </p>
    </section>
  );
}

interface NoteProps {
  call: DeskCall;
  notes: AuthorNote[];
  onSaved: (note: AuthorNote | { gone: true; callId: string; kind: NoteKind; claimId: string }) => void;
}

/** A finished page shows its old self once after a change. We take that look, so the author does not have to. */
const freshen = (callId: string) => void fetch(`/calls/${callId}`).catch(() => {});

const save = async (note: Omit<AuthorNote, 'toldOn'>): Promise<AuthorNote> => {
  const { toldOn } = ok(await send<{ toldOn: string }>('/api/authors/notes', 'PUT', note));
  freshen(note.callId);
  return { ...note, toldOn };
};
const remove = async (callId: string, kind: NoteKind, claimId = '') => {
  ok(await send('/api/authors/notes', 'DELETE', { callId, kind, claimId }));
  freshen(callId);
  return { gone: true as const, callId, kind, claimId };
};

/** An author should hear it from us, not find out from a reader. */
const Hidden = ({ note }: { note?: AuthorNote }) =>
  note?.hidden ? (
    <p className="small" role="note">
      We took this off your page, so readers do not see it. Write to{' '}
      <a href={`mailto:${EDITOR_EMAIL}`} className="text-link">
        {EDITOR_EMAIL}
      </a>{' '}
      if you think that is wrong.
    </p>
  ) : null;

function Reply({ call, notes, onSaved }: NoteProps) {
  const saved = notes.find((n) => n.kind === 'reply');
  const [text, setText] = useState(saved?.body ?? '');
  const { busy, run, status } = useRequest();
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          onSaved(await save({ callId: call.id, kind: 'reply', claimId: '', body: text.trim(), verdict: null, soldOn: null }));
          return 'Saved. Readers see it on the receipt.';
        });
      }}
    >
      <label className="field">
        Your reply
        <textarea
          className="input-control"
          rows={3}
          maxLength={NOTE_LIMIT}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What changed since, what you got wrong, or what readers miss"
        />
      </label>
      <Hidden note={saved} />
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || saved?.hidden || !text.trim() || text.trim() === saved?.body}>
          Save reply
        </button>
        {saved && !saved.hidden && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() =>
              run(async () => {
                onSaved(await remove(call.id, 'reply'));
                setText('');
                return 'Removed.';
              })
            }
          >
            Remove
          </button>
        )}
      </div>
      {status}
    </form>
  );
}

function Exit({ call, notes, onSaved }: NoteProps) {
  const saved = notes.find((n) => n.kind === 'exit');
  const [day, setDay] = useState(saved?.soldOn ?? '');
  const { busy, run, status } = useRequest();
  const verb = call.direction === 'short' ? 'closed the short' : 'sold';
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          onSaved(await save({ callId: call.id, kind: 'exit', claimId: '', body: '', verdict: null, soldOn: day }));
          return 'Saved, with today as the day you told us.';
        });
      }}
    >
      <label className={`field ${styles.day}`}>
        The day you {verb}
        <input
          type="date"
          className="input-control"
          required
          min={call.publishedAt.slice(0, 10)}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </label>
      <Hidden note={saved} />
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || saved?.hidden || !day || day === saved?.soldOn}>
          Save the day
        </button>
        {saved && !saved.hidden && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() =>
              run(async () => {
                onSaved(await remove(call.id, 'exit'));
                setDay('');
                return 'Removed.';
              })
            }
          >
            Still in it
          </button>
        )}
      </div>
      {status}
    </form>
  );
}

const VERDICTS: [Verdict | '', string][] = [
  ['right', 'Came true'],
  ['wrong', 'Did not'],
  ['', 'Too early'],
];

function ClaimVerdict({ call, claim, notes, onSaved }: NoteProps & { claim: DeskCall['claims'][number] }) {
  const saved = notes.find((n) => n.kind === 'claim' && n.claimId === claim.id);
  const { busy, run, status } = useRequest();
  return (
    <fieldset className={styles.verdict} disabled={busy || saved?.hidden}>
      <legend>{claim.statement}</legend>
      <Hidden note={saved} />
      <div>
        {VERDICTS.map(([value, label]) => (
          <label key={label}>
            <input
              type="radio"
              name={claim.id}
              checked={(saved?.verdict ?? '') === value}
              onChange={() =>
                run(async () => {
                  onSaved(
                    value
                      ? await save({ callId: call.id, kind: 'claim', claimId: claim.id, body: '', verdict: value, soldOn: null })
                      : await remove(call.id, 'claim', claim.id)
                  );
                  return 'Saved.';
                })
              }
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {status}
    </fieldset>
  );
}

function Calls({ pub, onChange }: { pub: DeskPublication; onChange: (notes: (saved: DeskPublication['notes']) => DeskPublication['notes']) => void }) {
  // Two notes can be on their way at once, so each answer is merged into what is there when it lands.
  const onSaved: NoteProps['onSaved'] = (note) =>
    onChange((saved) => {
      const others = saved.filter((n) => !(n.callId === note.callId && n.kind === note.kind && n.claimId === note.claimId));
      return 'gone' in note ? others : [...others, note];
    });
  return (
    <section className={`card ${styles.panel}`}>
      <div className={styles.owned}>
        <h2>{pub.firm}</h2>
        <span className="pill pill-emerald">Confirmed</span>
        <a href={`/authors/${pub.slug}`} className="text-link small">
          See your page
        </a>
      </div>
      {pub.calls.length === 0 && <p>None of your posts count as a call yet. When one does, it appears here.</p>}
      <ul className={styles.calls}>
        {pub.calls.map((call) => {
          const notes = pub.notes.filter((n) => n.callId === call.id);
          return (
            <li key={call.id}>
              <details>
                <summary>
                  <span className="ticker-badge">{call.ticker}</span>
                  <span>
                    {call.headline}
                    <span className="muted small">
                      {formatDay(call.publishedAt)}, {call.direction}
                      {notes.length > 0 && `, ${notes.length} ${notes.length === 1 ? 'note' : 'notes'} from you`}
                    </span>
                  </span>
                </summary>
                <div className={styles.open}>
                  <Reply call={call} notes={notes} onSaved={onSaved} />
                  <Exit call={call} notes={notes} onSaved={onSaved} />
                  {call.claims.length > 0 && (
                    <div className={styles.claims}>
                      <strong>Did it come true?</strong>
                      {call.claims.map((claim) => (
                        <ClaimVerdict key={claim.id} claim={claim} call={call} notes={notes} onSaved={onSaved} />
                      ))}
                    </div>
                  )}
                  {/* A full page load, because a page fetched ahead of time would still miss what was just written. */}
                  <a href={`/calls/${call.id}`} className="text-link small">
                    See the receipt
                  </a>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Pick({
  authors,
  taken,
  onChange,
}: {
  authors: { slug: string; firm: string }[];
  taken: Set<string>;
  onChange: OnChange;
}) {
  const asked = typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('author') ?? '');
  const left = authors.filter((a) => !taken.has(a.slug));
  const [slug, setSlug] = useState(left.some((a) => a.slug === asked) ? asked : '');
  const { busy, run, status } = useRequest();
  return (
    <form
      className={`card ${styles.panel}`}
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          onChange(ok(await send<{ publications: DeskPublication[] }>('/api/authors/desk', 'POST', { slug })).publications);
          setSlug('');
          return null;
        });
      }}
    >
      <h2>{taken.size ? 'Add another publication' : 'Which publication is yours?'}</h2>
      <div className={styles.pick}>
        <label className="field">
          Publication
          <select className="select-control" required value={slug} onChange={(e) => setSlug(e.target.value)}>
            <option value="">Choose one</option>
            {left.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.firm}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || !slug}>
          Get my code
        </button>
      </div>
      {status}
      <p className="muted small">
        Not in the list? Write to{' '}
        <a href={`mailto:${EDITOR_EMAIL}`} className="text-link">
          {EDITOR_EMAIL}
        </a>{' '}
        and tell us where you publish.
      </p>
    </form>
  );
}

type Load =
  | { state: 'loading' }
  | { state: 'out' }
  | { state: 'error'; message: string }
  | { state: 'ready'; publications: DeskPublication[] };

export function AuthorDesk({ authors }: { authors: { slug: string; firm: string }[] }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const show = useCallback((publications: DeskPublication[]) => setLoad({ state: 'ready', publications }), []);
  const merge = (slug: string, notes: (saved: DeskPublication['notes']) => DeskPublication['notes']) =>
    setLoad((now) =>
      now.state === 'ready'
        ? { ...now, publications: now.publications.map((p) => (p.slug === slug ? { ...p, notes: notes(p.notes) } : p)) }
        : now
    );
  const refresh = useCallback(async () => {
    try {
      const { status, data } = await send<{ publications: DeskPublication[] }>('/api/authors/desk', 'GET');
      if (status === 401) return setLoad({ state: 'out' });
      if (status >= 400) throw new Error(data.error);
      show(data.publications);
    } catch (err) {
      setLoad({ state: 'error', message: (err instanceof Error && err.message) || TROUBLE });
    }
  }, [show]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the server answers
    refresh();
  }, [refresh]);

  if (load.state === 'loading') return <div className={`card ${styles.panel} ${styles.waiting}`} aria-busy="true" />;
  if (load.state === 'out') {
    const here = typeof window === 'undefined' ? '/authors/desk' : window.location.pathname + window.location.search;
    return (
      <section className={`card ${styles.panel}`}>
        <h2>Sign in to start</h2>
        <p>A free account is enough. You then show us that the publication is yours, which takes a few minutes.</p>
        <Link href={`/login?next=${encodeURIComponent(here)}`} className="btn btn-primary">
          Sign in
        </Link>
      </section>
    );
  }
  if (load.state === 'error') {
    return (
      <div className="empty" role="alert">
        <p>{load.message}</p>
        <button type="button" className="btn btn-primary" onClick={refresh}>
          Try again
        </button>
      </div>
    );
  }
  const { publications } = load;
  return (
    <div className={styles.desk}>
      {publications.map((pub) =>
        pub.verified ? (
          <Calls key={pub.slug} pub={pub} onChange={(notes) => merge(pub.slug, notes)} />
        ) : (
          <Proof key={pub.slug} pub={pub} onChange={show} />
        )
      )}
      <Pick authors={authors} taken={new Set(publications.map((p) => p.slug))} onChange={show} />
    </div>
  );
}
