import { formatDay, formatSignedPct } from '@/lib/format';
import type { Call } from '@/lib/types';

/** The one-line verdict on a call. Page, share card and search results all use this wording. */
export function verdict(call: Call): string {
  if (call.status === 'entry_unverified') return 'Not scored';
  if (call.status === 'too_new') return 'Too new to score';
  const gap = Math.abs(call.alphaPct!);
  return `${gap} ${gap === 1 ? 'point' : 'points'} ${call.alphaPct! >= 0 ? 'ahead of' : 'behind'} the index`;
}

export const receiptTitle = (call: Call) =>
  `${call.authorFirm} ${call.direction === 'short' ? 'against' : 'on'} ${call.companyName} (${call.ticker})`;

export function receiptSummary(call: Call): string {
  const start = `${call.authorFirm} ${call.direction === 'short' ? 'went short on' : 'pitched'} ${call.companyName} on ${formatDay(call.publishedAt)}.`;
  if (call.status === 'entry_unverified') return `${start} It came out before our price history begins, so it is listed but not scored.`;
  if (call.status === 'too_new' || call.returnPct === null) return `${start} It gets its first score after five trading days.`;
  return `${start} The call has made ${formatSignedPct(call.returnPct)} since the next market open, ${verdict(call)}.`;
}
