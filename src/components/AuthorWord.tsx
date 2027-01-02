import type { AuthorNote } from '@/lib/author-desk';
import { formatDay } from '@/lib/format';
import type { CallDirection } from '@/lib/types';
import styles from './AuthorWord.module.css';

/** What the author added to a call themselves. Always apart from our own findings, and always dated. */
export function AuthorWord({ notes, direction, firm }: { notes: AuthorNote[]; direction: CallDirection; firm: string }) {
  const exit = notes.find((n) => n.kind === 'exit');
  const reply = notes.find((n) => n.kind === 'reply');
  if (!exit && !reply) return null;
  return (
    <div className={styles.word}>
      {exit && (
        <div>
          <p>
            <strong>
              {firm} {direction === 'short' ? 'closed the short' : 'sold'} on {formatDay(exit.soldOn!)}
            </strong>
          </p>
          {exit.body && <p className={styles.body}>{exit.body}</p>}
          <p className="muted small">
            They told us on {formatDay(exit.toldOn)}. We take their word for it, and the score keeps running.
          </p>
        </div>
      )}
      {reply && (
        <figure>
          <blockquote className={styles.body}>{reply.body}</blockquote>
          <figcaption className="muted small">
            {firm}, {formatDay(reply.toldOn)}
          </figcaption>
        </figure>
      )}
    </div>
  );
}
