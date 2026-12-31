import { bigOwners, type BigOwner, type StakeFile } from '@/engine/owners';
import { formatDay } from '@/lib/format';
import styles from './OwnersCard.module.css';

const SHOWN = 8;
/** Leaving is news for a while. After that the holder is only a name from the past. */
const LEFT_DAYS = 365;

const kindOf = (o: BigOwner) => (o.active ? 'May push for change' : o.index ? 'Index funds' : 'Investor');
const moved = (o: BigOwner) =>
  o.before === null || Math.abs(o.pct - o.before) < 0.1 ? null : `${o.pct > o.before ? 'up' : 'down'} from ${o.before}%`;

function Row({ owner }: { owner: BigOwner }) {
  return (
    <li>
      <div>
        <strong>{owner.who}</strong>
        <span className={`${styles.kind} ${owner.active ? styles.active : ''}`}>{kindOf(owner)}</span>
        {owner.asks && <blockquote>{owner.asks}</blockquote>}
        <span className="muted small">
          As of {formatDay(owner.since)}.{' '}
          <a href={owner.url} target="_blank" rel="noopener" className="text-link">
            Read the filing<span className="visually-hidden"> of {owner.who}</span>
          </a>
        </span>
      </div>
      <p className={styles.stake}>
        <strong>{owner.pct}%</strong>
        {moved(owner) && <span>{moved(owner)}</span>}
      </p>
    </li>
  );
}

/** Everyone who has told the SEC that they own more than 5%. */
export function OwnersCard({ name, file, asOf }: { name: string; file: StakeFile | undefined; asOf: string }) {
  const all = bigOwners(file);
  const now = all.filter((o) => o.pct >= 5);
  const since = new Date(Date.parse(asOf) - LEFT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const left = all.filter((o) => o.pct < 5 && o.filed >= since && (o.before ?? 0) >= 5);
  if (!now.length && !left.length) return null;
  const active = now.filter((o) => o.active).length;
  // Someone who wants a say matters more than the size of an index fund.
  const sorted = [...now].sort((a, b) => Number(b.active) - Number(a.active) || b.pct - a.pct);
  return (
    <section className="card" id="owners">
      <h2>Who owns more than 5%</h2>
      <p className="muted small">
        Anyone who passes 5% of {name} has to tell the SEC, and say whether they want to change how it is run.
        {active > 0 && ` ${active === 1 ? 'One holder has' : `${active} holders have`} said they may.`}
      </p>
      <ul className={styles.list}>
        {sorted.slice(0, SHOWN).map((o) => (
          <Row key={o.url} owner={o} />
        ))}
      </ul>
      {left.length > 0 && (
        <>
          <h3 className={styles.sub}>Fell below 5% in the past year</h3>
          <ul className={styles.list}>
            {left.slice(0, SHOWN).map((o) => (
              <Row key={o.url} owner={o} />
            ))}
          </ul>
        </>
      )}
      <p className="muted small" style={{ marginBottom: 0 }}>
        From filings of the past two years. A holder can be missing if it last filed before that, and a stake can have changed since the date shown.
      </p>
    </section>
  );
}
