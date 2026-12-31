import { isSealed, SEALED_DAYS } from '@/engine/locks';
import { getLocks } from '@/lib/locks';
import { getLiveStore } from '@/lib/repository';

/** Everything a reader needs to work out the codes again. A sealed week shows its code and nothing else. */
export async function GET() {
  const now = getLiveStore().lastUpdatedAt;
  return Response.json({
    how: 'code = SHA-256, in hex, of the JSON text [no, lockedAt, salt, rows, previous] without spaces, where each row is [setup, ticker, side, index, close]',
    openAfterDays: SEALED_DAYS,
    locks: getLocks().map((l) =>
      isSealed(l, now)
        ? { no: l.no, lockedAt: l.lockedAt, sealed: true, picks: l.rows.length, previous: l.previous, code: l.code }
        : { ...l, sealed: false }
    ),
  });
}
