import { Building2, TriangleAlert } from 'lucide-react';
import { noteTitle } from '@/engine/events';
import { WARNING_KINDS, type FilingNote, type NoticeGap } from '@/engine/filing-notes';
import { formatDay } from '@/lib/format';
import styles from './CompanyNews.module.css';

const SHOWN = 6;

function Item({ note, name }: { note: FilingNote; name: string }) {
  const warning = WARNING_KINDS.has(note.kind);
  const Icon = warning ? TriangleAlert : Building2;
  return (
    <li>
      <span className={`${styles.icon} ${warning ? styles.warning : ''}`}>
        <Icon size={16} aria-hidden="true" />
        {warning && <span className="visually-hidden">Warning</span>}
      </span>
      <div>
        <strong>{noteTitle(name, note)}</strong>
        {note.says && <p>{note.says}</p>}
        <a href={note.url} target="_blank" rel="noopener" className="text-link small">
          Read the filing<span className="visually-hidden"> from {formatDay(note.filedAt)}</span>
        </a>
      </div>
      <time dateTime={note.filedAt}>{formatDay(note.filedAt)}</time>
    </li>
  );
}

/** What the company had to tell the SEC between its reports. Warnings first, then the rest by date. */
export function CompanyNews({ name, notes, gap, foreign = false }: { name: string; notes: FilingNote[]; gap: NoticeGap; foreign?: boolean }) {
  // An American release only announces the report that follows. A foreign one is often all there is until the next year.
  const list = notes.filter((n) => n.kind !== 'results' || n.says);
  const warnings = list.filter((n) => WARNING_KINDS.has(n.kind));
  const others = list.filter((n) => !WARNING_KINDS.has(n.kind));
  const sorted = [...warnings, ...others];
  return (
    <section className="card" id="news">
      <h2>What it told the SEC between reports</h2>
      {sorted.length === 0 ? (
        <p className="muted" style={{ marginBottom: 0 }}>
          {gap === 'none'
            ? `${name} does not file the notices we read. Funds report in other ways, so no news here does not mean good news.`
            : `${gap === 'part' ? 'Nothing that an owner needs to know in the filings we could open' : 'Nothing in the past year that an owner needs to know'}. ${foreign ? 'Foreign companies choose for themselves what they send, so something may be missing. ' : ''}We look for share sales, late reports, restated accounts, auditor changes, listing problems, debt trouble and changes at the top.`}
        </p>
      ) : (
        <>
          <p className="muted small">
            {warnings.length
              ? `${warnings.length} ${warnings.length === 1 ? 'warning' : 'warnings'} in the past year. A warning is a kind of filing, not a verdict: read what it says.`
              : gap === 'part'
                ? 'No warnings in the filings we could open.'
                : 'No warnings in the past year.'}{' '}
            The words are the company’s own.
            {foreign && ' Foreign companies choose for themselves what they send the SEC between their annual reports, and we leave out routine papers.'}
          </p>
          <ul className={styles.list}>
            {sorted.slice(0, SHOWN).map((n) => (
              <Item key={n.id} note={n} name={name} />
            ))}
          </ul>
          {sorted.length > SHOWN && (
            <details className={styles.more}>
              <summary>Show {sorted.length - SHOWN} more</summary>
              <ul className={styles.list}>
                {sorted.slice(SHOWN).map((n) => (
                  <Item key={n.id} note={n} name={name} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {gap === 'part' && <p className="muted small">We could not open every filing of the past year, so something may be missing.</p>}
    </section>
  );
}
