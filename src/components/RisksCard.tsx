import { linkToWords, type RiskRecord } from '@/engine/risk-factors';
import { formatDay } from '@/lib/format';
import { wordDiff, type Piece } from '@/lib/word-diff';
import styles from './RisksCard.module.css';

const FIRST = 2;

const Marked = ({ pieces, as: Tag }: { pieces: Piece[]; as: 'ins' | 'del' }) =>
  pieces.map((p, i) => (
    <span key={i}>
      {i > 0 && ' '}
      {p.changed ? <Tag>{p.text}</Tag> : p.text}
    </span>
  ));

function Quote({ text, url, tone }: { text: string; url: string; tone: 'added' | 'dropped' }) {
  return (
    <li className={styles[tone]}>
      <p>{text}</p>
      <a href={linkToWords(url, text)} target="_blank" rel="noopener" className="text-link small">
        Find it in the {tone === 'added' ? 'new' : 'old'} report
      </a>
    </li>
  );
}

/** Old and new wording next to each other. We mark what changed and leave the reading to the reader. */
export function RisksCard({ name, record }: { name: string; record: RiskRecord | null | undefined }) {
  const change = record?.change;
  if (!change) return null;
  const { counts, added, dropped, reworded, newPct } = change;
  if (!counts.added && !counts.dropped && !counts.reworded) {
    return (
      <section className="card" id="risks">
        <h2>What changed in the annual report</h2>
        <p style={{ marginBottom: 0 }}>
          The risks in the report of {formatDay(change.now.filed)} read almost word for word like the year before.
        </p>
      </section>
    );
  }
  const happened = reworded.filter((r) => r.happened).length;
  return (
    <section className="card" id="risks">
      <h2>What changed in the annual report</h2>
      <p>
        Every year {name} lists what could go wrong. Most of it is copied from the year before. In the report of{' '}
        {formatDay(change.now.filed)}, <strong>{newPct}% of the wording is new</strong>.
        {happened > 0 && ` ${happened === 1 ? 'One risk' : `${happened} risks`} that used to be a possibility ${happened === 1 ? 'is' : 'are'} now described as something that happened.`}
      </p>
      <dl className="figures">
        <div>
          <dt>New</dt>
          <dd>{counts.added}</dd>
        </div>
        <div>
          <dt>No longer there</dt>
          <dd>{counts.dropped}</dd>
        </div>
        <div>
          <dt>Reworded sentences</dt>
          <dd>{counts.reworded}</dd>
        </div>
      </dl>
      {added.length > 0 && (
        <>
          <h3 className={styles.sub}>New this year</h3>
          <ul className={styles.quotes}>
            {added.slice(0, FIRST).map((t) => (
              <Quote key={t} text={t} url={change.now.url} tone="added" />
            ))}
          </ul>
          {added.length > FIRST && (
            <details className={styles.more}>
              <summary>Show {added.length - FIRST} more</summary>
              <ul className={styles.quotes}>
                {added.slice(FIRST).map((t) => (
                  <Quote key={t} text={t} url={change.now.url} tone="added" />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {reworded.length > 0 && (
        <>
          <h3 className={styles.sub}>Said differently</h3>
          <ul className={styles.pairs}>
            {reworded.map((r) => {
              const diff = wordDiff(r.was, r.now);
              return (
                <li key={r.now}>
                  {r.happened && <p className={styles.flag}>It used to say this could happen. Now it says it did.</p>}
                  <div className={styles.pair}>
                    <div>
                      <h4>{change.before.filed.slice(0, 4)}</h4>
                      <p>
                        <Marked pieces={diff.was} as="del" />
                      </p>
                    </div>
                    <div>
                      <h4>{change.now.filed.slice(0, 4)}</h4>
                      <p>
                        <Marked pieces={diff.now} as="ins" />
                      </p>
                      <a href={linkToWords(change.now.url, r.now)} target="_blank" rel="noopener" className="text-link small">
                        Find it in the new report
                      </a>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {dropped.length > 0 && (
        <details className={styles.more}>
          <summary>What is no longer there ({counts.dropped})</summary>
          <ul className={styles.quotes}>
            {dropped.map((t) => (
              <Quote key={t} text={t} url={change.before.url} tone="dropped" />
            ))}
          </ul>
        </details>
      )}
      <p className="muted small" style={{ marginBottom: 0 }}>
        We compare the text by computer and show the longest changes, shortened. New words are not always bad news. Read{' '}
        <a href={change.now.url} target="_blank" rel="noopener" className="text-link">
          the new report
        </a>{' '}
        and{' '}
        <a href={change.before.url} target="_blank" rel="noopener" className="text-link">
          the one before
        </a>
        .
      </p>
    </section>
  );
}
