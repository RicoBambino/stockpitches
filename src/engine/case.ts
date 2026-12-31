import type { Call, ThesisClaim } from '@/lib/types';

/** Failed or come true. Anything else can still go either way. */
export const isSettled = (c: Pick<ThesisClaim, 'status'>) => c.status === 'broken' || c.status === 'achieved';

/** Everything a call rests on, each statement once: first what the author said, then the checks we added. */
export function claimsOf(call: Pick<Call, 'pitchIds'>, claims: ThesisClaim[]): ThesisClaim[] {
  // Oldest post first. Every post gets its own copy of our checks, and a reader follows the one that was there on the day.
  const own = call.pitchIds.flatMap((id) => claims.filter((c) => c.pitchId === id));
  const said = own.filter((c) => c.origin === 'author');
  const seen = new Set<string>();
  const once = [...said, ...own.filter((c) => c.origin !== 'author')].filter((c) => !seen.has(c.statement) && seen.add(c.statement));
  return once.sort((a, b) => Number(a.origin !== 'author') - Number(b.origin !== 'author') || (a.origin === 'author' ? 0 : a.claimOrder - b.claimOrder));
}
