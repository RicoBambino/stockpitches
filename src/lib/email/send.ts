import crypto from 'node:crypto';
import { Resend, type ErrorResponse } from 'resend';
import type { RenderedEmail } from '@/lib/email/layout';

export interface OutgoingEmail extends RenderedEmail {
  to: string;
  /** Adds the headers that mail apps use for their own unsubscribe button. */
  unsubscribeUrl?: string;
}

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'StockPitches.com <research@stockpitches.com>';

/** The most messages Resend takes in one request. */
const BATCH_SIZE = 100;
const PAUSE_MS = 600;
const RETRIES = 3;

function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key || key.startsWith('re_placeholder') || key.includes('...')) return null;
  return new Resend(key);
}

export const emailConfigured = () => getResend() !== null;

/** Marketing email must carry one by law, so the weekly email is not sent without it. */
export const postalAddress = () => process.env.COMPANY_POSTAL_ADDRESS?.trim() || null;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const toPayload = (m: OutgoingEmail) => ({
  from: FROM_EMAIL,
  to: m.to,
  subject: m.subject,
  html: m.html,
  text: m.text,
  ...(m.unsubscribeUrl
    ? {
        headers: {
          'List-Unsubscribe': `<${m.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }
    : {}),
});

const RETRYABLE = new Set<ErrorResponse['name']>([
  'rate_limit_exceeded',
  'concurrent_idempotent_requests',
  'application_error',
  'internal_server_error',
  'service_unavailable',
]);

type Result<T> = { data: T; error: null } | { data: null; error: ErrorResponse };

async function withRetry<T>(call: () => Promise<Result<T>>): Promise<Result<T>> {
  let result = await call();
  for (let i = 1; i < RETRIES && result.error && RETRYABLE.has(result.error.name); i++) {
    await wait(PAUSE_MS * 2 ** i);
    result = await call();
  }
  return result;
}

/** The key makes a repeat of the same email within a day a no-op at Resend. */
export async function sendEmail(
  message: OutgoingEmail,
  idempotencyKey: string
): Promise<{ sent: true } | { sent: false; reason: string }> {
  const resend = getResend();
  if (!resend) return { sent: false, reason: 'Email sending is not configured' };
  const { error } = await withRetry(() => resend.emails.send(toPayload(message), { idempotencyKey }));
  return error ? { sent: false, reason: error.message } : { sent: true };
}

export interface BatchResult {
  sent: number;
  failed: number;
  errors: string[];
}

/**
 * Sends in groups and reports each group as soon as it is accepted, so a later failure never makes
 * an earlier reader get the same email twice.
 */
export async function sendBatch<T>(
  items: { email: OutgoingEmail; ref: T }[],
  onSent: (refs: T[]) => Promise<void>
): Promise<BatchResult> {
  const result: BatchResult = { sent: 0, failed: 0, errors: [] };
  const resend = getResend();
  if (!resend) return { sent: 0, failed: items.length, errors: ['Email sending is not configured'] };

  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    if (start > 0) await wait(PAUSE_MS);
    const group = items.slice(start, start + BATCH_SIZE);
    const payload = group.map((g) => toPayload(g.email));
    const idempotencyKey = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    const { data, error } = await withRetry(() =>
      resend.batch.send(payload, { idempotencyKey, batchValidation: 'permissive' as const })
    );
    if (error) {
      result.failed += group.length;
      result.errors.push(error.message);
      if (error.name === 'daily_quota_exceeded' || error.name === 'monthly_quota_exceeded') {
        result.failed += items.length - start - group.length;
        break;
      }
      continue;
    }
    const rejected = new Map((data.errors ?? []).map((e) => [e.index, e.message]));
    const accepted = group.filter((_, i) => !rejected.has(i));
    result.sent += accepted.length;
    result.failed += rejected.size;
    result.errors.push(...rejected.values());
    await onSent(accepted.map((g) => g.ref));
  }
  return result;
}
