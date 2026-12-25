import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabasePublicClient } from '@/lib/supabase/server';
import { sendNewsletterVerificationEmail } from '@/lib/email';

const SubscribeSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  frequency: z.enum(['daily', 'weekly']).default('weekly'),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid email address' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const token = crypto.randomBytes(24).toString('hex');
    const pub = createSupabasePublicClient();

    if (pub) {
      const { error } = await pub.from('newsletter_subscribers').insert({
        email,
        frequency: parsed.data.frequency,
        confirmed: false,
        verification_token: token,
      });
      if (error && error.code !== '23505') {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    const emailRes = await sendNewsletterVerificationEmail(email, token);
    return NextResponse.json({
      ok: true,
      pendingConfirmation: true,
      message: emailRes.sent
        ? 'Check your inbox to confirm your Weekly Thesis Check subscription.'
        : 'Saved! Email verification will be sent once RESEND_API_KEY is enabled.',
    });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
