import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { addLock, firstBroken, isLockDue, lockRows } from '@/engine/locks';
import { LOCKS_PATH, readLocks } from '@/lib/locks';
import { getLiveStore, getSetups } from '@/lib/repository';

/** Saves this week's screens when a week has passed. Runs after the engine and never edits an older lock. */
const locks = readLocks();
const now = new Date().toISOString();
const broken = firstBroken(locks);
if (broken !== null) throw new Error(`Lock ${broken} does not match its code. Restore data/locks.json from history.`);

if (!isLockDue(locks.at(-1), now)) {
  console.log(`Lock ${locks.at(-1)!.no} is from ${locks.at(-1)!.lockedAt.slice(0, 10)}. The next one is not due yet.`);
} else {
  const store = getLiveStore();
  const byTicker = new Map(store.companies.map((c) => [c.ticker, c]));
  const rows = lockRows(getSetups(), (ticker) => ({
    index: byTicker.get(ticker)?.benchmarkTicker ?? 'SPY',
    close: store.dailyPrices[ticker]?.at(-1)?.close ?? null,
  }));
  if (!rows.length) throw new Error('No screen has a stock in it, so there is nothing to lock.');
  const next = addLock(locks, rows, now, randomBytes(16).toString('hex'));
  fs.writeFileSync(`${LOCKS_PATH}.tmp`, `[\n${next.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
  fs.renameSync(`${LOCKS_PATH}.tmp`, LOCKS_PATH);
  console.log(`Lock ${next.at(-1)!.no}: ${rows.length} picks saved with code ${next.at(-1)!.code}.`);
}
