'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownRight, Bell, Check, ClipboardCheck, FileWarning, Filter, NotebookPen } from 'lucide-react';
import { useInbox } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { formatDay } from '@/lib/format';
import { alertPath, type AlertItem } from '@/lib/inbox';
import { EVENT_ICONS } from '@/components/EventFeed';
import { UpgradeNote } from '@/components/ui';
import styles from './InboxList.module.css';

const PAGE = 40;

const KINDS: { value: AlertItem['kind'] | 'all'; label: string }[] = [
  { value: 'all', label: 'Everything' },
  { value: 'stock', label: 'Your stocks' },
  { value: 'author', label: 'Authors you follow' },
  { value: 'case', label: 'Cases you follow' },
  { value: 'check', label: 'Your checks' },
  { value: 'price', label: 'Your prices' },
  { value: 'screen', label: 'Your screens' },
  { value: 'note', label: 'Your journal' },
  { value: 'market', label: 'Insiders buying together' },
];

function iconFor(item: AlertItem) {
  if (item.kind === 'price') return Bell;
  if (item.kind === 'screen') return Filter;
  if (item.kind === 'note') return NotebookPen;
  if (item.kind === 'case' && !item.type) return ClipboardCheck;
  if (!item.type) return FileWarning;
  return item.type === 'big_move' && item.tone === 'negative' ? ArrowDownRight : EVENT_ICONS[item.type];
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** Undated items describe how things stand now, so they come before the timeline. */
function groupName(item: AlertItem): string {
  if (!item.date) return 'Right now';
  if (item.date >= daysAgo(0)) return 'Today';
  if (item.date >= daysAgo(1)) return 'Yesterday';
  if (item.date >= daysAgo(7)) return 'Last 7 days';
  if (item.date >= daysAgo(30)) return 'Last 30 days';
  return 'Older';
}

export function InboxList() {
  const { status, items, hidden, unread, isRead, markRead } = useInbox();
  const { isPro, portfolio, setRead } = usePro();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [kind, setKind] = useState<AlertItem['kind'] | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const [undo, setUndo] = useState<{ read: string[]; count: number } | null>(null);

  if (status === 'loading') return <div className="card muted">Opening your inbox</div>;
  if (status === 'error') {
    return <div className="empty">We could not load your inbox. Your list is safe. Reload the page to try again.</div>;
  }
  if (status === 'empty') {
    return (
      <div className="empty">
        <p style={{ marginTop: 0 }}>Nothing to watch yet. Add the stocks you own and this fills up by itself.</p>
        <Link href="/start" className="btn btn-primary">
          Add my stocks
        </Link>
      </div>
    );
  }

  const kinds = KINDS.filter((k) => k.value === 'all' || items.some((i) => i.kind === k.value));
  const sorted = [...items].sort((a, b) => (b.date ?? '9999').localeCompare(a.date ?? '9999'));
  const list = sorted.filter((i) => (kind === 'all' || i.kind === kind) && (!onlyUnread || !isRead(i)));
  const groups = new Map<string, AlertItem[]>();
  for (const item of list.slice(0, shown)) {
    const name = groupName(item);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }

  return (
    <div className={styles.inbox}>
      <div className={styles.controls}>
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>
            All
          </button>
          <button type="button" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
            Unread {unread > 0 && unread}
          </button>
        </div>
        {kinds.length > 2 && (
          <select
            className="select-control"
            aria-label="Kind of change"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as AlertItem['kind'] | 'all');
              setShown(PAGE);
            }}
          >
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!unread}
          onClick={() => {
            setUndo({ read: portfolio.read, count: unread });
            markRead(items.map((i) => i.key));
          }}
        >
          <Check size={15} aria-hidden="true" /> Mark all as read
        </button>
        <span role="status" className="muted small">
          {undo && !unread && (
            <>
              Marked {undo.count} as read.{' '}
              <button
                type="button"
                className={styles.undo}
                onClick={() => {
                  setRead(undo.read);
                  setUndo(null);
                }}
              >
                Undo
              </button>
            </>
          )}
        </span>
      </div>

      {!isPro && (
        <UpgradeNote>
          {hidden > 0
            ? `${hidden} newer ${hidden === 1 ? 'change' : 'changes'} on your list. Pro shows ${hidden === 1 ? 'it the day it happens' : 'them the day they happen'} and emails you.`
            : 'Pro shows changes the day they happen and emails you.'}
        </UpgradeNote>
      )}

      {list.length === 0 ? (
        <p className="empty">{onlyUnread ? 'You are all caught up.' : 'Nothing has changed in the last 60 days.'}</p>
      ) : (
        [...groups].map(([name, group]) => (
          <section key={name}>
            <h2 className={styles.day}>{name}</h2>
            <ul className={styles.list}>
              {group.map((item) => {
                const Icon = iconFor(item);
                const read = isRead(item);
                return (
                  <li key={item.key} className={read ? styles.read : ''}>
                    <span className={`${styles.icon} ${styles[item.tone]}`}>
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <div>
                      <Link
                        href={item.kind === 'screen' ? '/portfolio/alerts#screens' : alertPath(item)}
                        prefetch={false}
                        className={styles.title}
                        onClick={() => !read && markRead([item.key])}
                      >
                        {!read && <span className="visually-hidden">Unread: </span>}
                        {item.title}
                      </Link>
                      <p>{item.detail}</p>
                    </div>
                    <div className={styles.end}>
                      {item.date && <time dateTime={item.date}>{formatDay(item.date).replace(/, \d{4}$/, '')}</time>}
                      {!read && (
                        <button type="button" onClick={() => markRead([item.key])} aria-label={`Mark as read: ${item.title}`}>
                          <span aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {shown < list.length && (
        <button type="button" className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>
          Show older
        </button>
      )}
    </div>
  );
}
