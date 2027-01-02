import crypto from 'node:crypto';
import { after } from 'next/server';
import { z } from 'zod';
import { emailConfigured, postalAddress, sendEmail } from '@/lib/email/send';
import { renderConfirmation } from '@/lib/email/templates';
import { SITE_URL } from '@/lib/format';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, json, unexpected } from '../respond';

const SubscribeSchema = z.object({ email: z.email().max(254) });

/** The same words for everyone, so nobody can use this form to find out who is subscribed. */
const ANSWER =
  'Please check your inbox. If this address is not on the list yet, a link to confirm it is on its way. It can take a few minutes.';

/** Vercel sets these headers itself, so a visitor cannot choose their own. */
function connectionHash(req: Request): string | null {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim();
  if (!ip) return null;
  return crypto.createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!).update(ip).digest('hex');
}

export async function POST(req: Request) {
  const parsed = SubscribeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'Please enter a valid email address.');

  const db = createSupabaseAdminClient();
  if (!db || !emailConfigured()) {
    return fail(503, 'The weekly brief is not open for sign-ups yet. Nothing was saved. Please try again later.');
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const { data, error } = await db
      .rpc('request_newsletter_confirmation', { p_email: email, p_ip_hash: connectionHash(req) })
      .single<{ outcome: 'send' | 'skip' | 'limited'; token: string | null }>();
    if (error) throw new Error(error.message);
    if (data.outcome === 'limited') {
      return fail(429, 'There were several sign-ups from this connection. Please try again in an hour.');
    }

    const token = data.token;
    if (token) {
      // Sent after the answer, so the response time gives nothing away either.
      after(async () => {
        const confirmUrl = `${SITE_URL}/api/newsletter/confirm?token=${encodeURIComponent(token)}`;
        const result = await sendEmail(
          { to: email, ...renderConfirmation({ confirmUrl, postalAddress: postalAddress() }) },
          `confirm-${token}`
        );
        if (result.sent) return;
        console.error('[newsletter] confirmation not sent:', result.reason);
        // Lets the reader try again at once instead of waiting out the pause.
        await db.from('newsletter_subscribers').update({ last_sent_at: null }).eq('email', email).eq('verification_token', token);
      });
    }
    return json({ ok: true, pendingConfirmation: true, message: ANSWER });
  } catch (err) {
    return unexpected('newsletter', err);
  }
}
