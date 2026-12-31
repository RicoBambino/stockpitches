import Link from 'next/link';
import { formatCurrency, formatDay, withReferralUtm } from '@/lib/format';
import type { AuthorNote } from '@/lib/author-desk';
import type { Call, CallTarget, ThesisClaim } from '@/lib/types';
import { Side } from '@/components/ui';
import styles from './AuthorSaid.module.css';

export const CLAIM_LABELS: Record<ThesisClaim['status'], { label: string; tone: string }> = {
  on_track: { label: 'Holds', tone: 'up' },
  achieved: { label: 'Came true', tone: 'up' },
  watch: { label: 'Near miss', tone: styles.close },
  broken: { label: 'Does not hold', tone: 'down' },
  unresolved: { label: 'Waiting', tone: 'muted' },
};

/** Some claims have no date and nothing in the filings to hold them against. */
export const claimLabel = (c: ThesisClaim) =>
  c.status === 'unresolved' && !c.deadlineDate && c.latestObservedValue === null ? 'Not testable' : CLAIM_LABELS[c.status].label;

const range = (t: CallTarget) =>
  t.high > t.low ? `${formatCurrency(t.low)} to ${formatCurrency(t.high)}` : formatCurrency(t.low);

const NAMES: Record<CallTarget['kind'], string> = { target: 'Target', best_case: 'Best case', downside: 'Bad case' };

/** Where the price is between the bad case and the target. Drawn only when we know our entry. */
function TargetTrack({ call, main }: { call: Call; main: CallTarget }) {
  if (call.entryPrice === null || call.lastPrice === null) return null;
  const downside = call.targets.find((t) => t.kind === 'downside');
  const points = [main.low, main.high, call.entryPrice, call.lastPrice, ...(downside ? [downside.low] : [])];
  const from = Math.min(...points);
  const span = Math.max(...points) - from || 1;
  // Kept off the very ends so the round marks are never cut.
  const at = (v: number) => 3 + ((v - from) / span) * 94;
  const start = at(call.entryPrice);
  const end = at(main.low);
  return (
    <div className={styles.track} aria-hidden="true">
      <span className={styles.reach} style={{ left: `${Math.min(start, end)}%`, width: `${Math.abs(end - start)}%` }} />
      <span className={styles.entry} style={{ left: `${start}%` }} />
      <span className={styles.now} style={{ left: `${at(call.lastPrice)}%` }} />
    </div>
  );
}

function Targets({ call }: { call: Call }) {
  if (!call.targets.length) return null;
  const main = call.targets.find((t) => t.kind === 'target') ?? call.targets[0];
  const away = call.lastPrice === null ? null : Math.round((main.low / call.lastPrice - 1) * 100);
  return (
    <>
      <TargetTrack call={call} main={main} />
      <ul className={styles.prices}>
        {call.entryPrice !== null && (
          <li>
            <span className={`${styles.key} ${styles.keyEntry}`} aria-hidden="true" />
            In at {formatCurrency(call.entryPrice)}
          </li>
        )}
        {call.lastPrice !== null && (
          <li>
            <span className={`${styles.key} ${styles.keyNow}`} aria-hidden="true" />
            Now {formatCurrency(call.lastPrice)}
          </li>
        )}
        {call.targets.map((t) => (
          <li key={t.kind}>
            {t === main && call.entryPrice !== null && (
              <span className={`${styles.key} ${styles.keyTarget}`} aria-hidden="true" />
            )}
            {NAMES[t.kind]} <strong>{range(t)}</strong>
            {t.by && <span className="muted"> by {formatDay(t.by)}</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">
        {main.quote && <>“{main.quote}.” </>}
        {main.whose && `That is ${main.whose}’s view, a guest of the author. `}
        {main.isDerived && 'We worked the price out from that percentage and our entry. '}
        {main.reachedOn
          ? `The stock got there on ${formatDay(main.reachedOn)}.`
          : away !== null && main.kind === 'target'
            ? `That is ${Math.abs(away)}% ${away >= 0 ? 'above' : 'below'} the price now.`
            : ''}
      </p>
    </>
  );
}

/** What the author said, in the author's words, beside what the company has filed since. */
export function SaidByAuthor({
  call,
  claims,
  notes = [],
  showWho = true,
  full = true,
}: {
  call: Call;
  claims: ThesisClaim[];
  /** The author's own verdicts, shown beside ours and never instead of them. */
  notes?: AuthorNote[];
  showWho?: boolean;
  full?: boolean;
}) {
  if (!call.targets.length && !claims.length && !call.exits.length) return null;
  return (
    <div className={styles.block}>
      {showWho && (
        <p className={styles.who}>
          <Side direction={call.direction} /> <Link href={`/authors/${call.authorSlug}`}>{call.authorFirm}</Link>
          <span className="muted small">{formatDay(call.publishedAt)}</span>
        </p>
      )}
      <Targets call={call} />
      {(claims.length > 0 || call.exits.length > 0) && (
        <ul className={styles.list}>
          {claims.map((c) => {
            const own = notes.find((n) => n.kind === 'claim' && n.claimId === c.id);
            return (
              <li key={c.id}>
                <strong className={CLAIM_LABELS[c.status].tone}>{claimLabel(c)}</strong>
                <div>
                  {c.statement}
                  <p className={styles.quote}>“{c.quote}”</p>
                  {c.latestEvidenceSummary && (
                    <p className="small">
                      {c.latestEvidenceSummary}{' '}
                      {full && c.latestFilingUrl && (
                        <a href={c.latestFilingUrl} target="_blank" rel="noopener" className="text-link">
                          {c.latestFilingDate ? `Filing from ${formatDay(c.latestFilingDate)}` : 'See the filings'}
                        </a>
                      )}
                    </p>
                  )}
                  {own && (
                    <p className="small">
                      {call.authorFirm} says this {own.verdict === 'right' ? 'came true' : 'did not come true'},{' '}
                      {formatDay(own.toldOn)}.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
          {call.exits.map((x) => (
            <li key={x.says}>
              <strong className="muted">Way out</strong>
              <div>
                {x.says}
                <p className={styles.quote}>“{x.quote}”</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="small">
        <a href={withReferralUtm(call.sourceUrl)} target="_blank" rel="noopener" className="text-link">
          Read it in the post
        </a>
      </p>
    </div>
  );
}
