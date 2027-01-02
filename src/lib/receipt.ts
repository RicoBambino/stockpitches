import { formatDay, formatSignedPct } from '@/lib/format';
import type { Call } from '@/lib/types';

/** The one-line verdict on a call. Page, share card and search results all use this wording. */
export function verdict(call: Call): string {
  const alpha = call.early?.alphaPct ?? call.alphaPct;
  if (call.status === 'too_new') return 'Too new to score';
  if (alpha === null) return 'Not scored';
  const gap = Math.abs(alpha);
  return `${gap} ${gap === 1 ? 'point' : 'points'} ${alpha >= 0 ? 'ahead of' : 'behind'} the index`;
}

export const receiptTitle = (call: Call) =>
  `${call.authorFirm} ${call.direction === 'short' ? 'against' : 'on'} ${call.companyName} (${call.ticker})`;

export function receiptSummary(call: Call): string {
  const start = `${call.authorFirm} ${call.direction === 'short' ? 'went short on' : 'pitched'} ${call.companyName} on ${formatDay(call.publishedAt)}.`;
  if (call.early) return `${start} The call has made ${formatSignedPct(call.early.returnPct)} since the next market open, ${verdict(call)}.`;
  if (call.status === 'entry_unverified') return `${start} It came out before our price history begins, so it is listed but not scored.`;
  if (call.status === 'too_new' || call.returnPct === null) return `${start} It gets its first score after five trading days.`;
  return `${start} The call has made ${formatSignedPct(call.returnPct)} since the next market open, ${verdict(call)}.`;
}
