import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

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

    const supabase = createSupabaseAdminClient();
    if (supabase) {
      const { error } = await supabase.from('newsletter_subscribers').upsert(
        {
          email: parsed.data.email.toLowerCase(),
          frequency: parsed.data.frequency,
          confirmed: true,
        },
        { onConflict: 'email' }
      );
      if (error) {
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
