import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseAdminClient, createSupabasePublicClient } from '@/lib/supabase/server';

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
    const admin = createSupabaseAdminClient();
    const pub = createSupabasePublicClient();

    if (admin) {
      const { error } = await admin.from('newsletter_subscribers').upsert(
        { email, frequency: parsed.data.frequency, confirmed: true },
        { onConflict: 'email' }
      );
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else if (pub) {
      // Uses the RLS-protected public INSERT policy on stockpitches.newsletter_subscribers
      const { error } = await pub.from('newsletter_subscribers').insert({
        email,
        frequency: parsed.data.frequency,
        confirmed: true,
      });
      // Ignore duplicate email unique violation (23505) gracefully
      if (error && error.code !== '23505') {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      ok: true,
      message: 'Subscribed! Watch your inbox Sunday morning for the Top 5 Stock Pitches.',
    });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
