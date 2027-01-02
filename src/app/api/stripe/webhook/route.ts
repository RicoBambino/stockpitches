import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { customerFromEvent, getStripe, syncCustomer, type AdminDb, type SyncResult } from '@/lib/billing';
import { postalAddress, sendEmail } from '@/lib/email/send';
import { renderTrialEnding } from '@/lib/email/templates';
import { formatCurrency, formatDay } from '@/lib/format';
import { isPaidStatus } from '@/lib/plans';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

async function remindOfTrialEnd(eventId: string, { email, patch }: SyncResult) {
  // Someone who already canceled knows, and has nothing left to decide.
  if (!email || !patch.trial_ends_at || patch.cancel_at_period_end || !isPaidStatus(patch.subscription_status)) return;
  const usd = (patch.price_cents ?? 0) / 100;
  const message = renderTrialEnding({
    endsOn: formatDay(patch.trial_ends_at),
    hasCard: patch.has_payment_method,
    price: `${formatCurrency(usd, 'USD', Number.isInteger(usd) ? 0 : 2)} a ${patch.billing_interval ?? 'year'}`,
    postalAddress: postalAddress(),
  });
  const result = await sendEmail({ to: email, ...message }, `trial-ending-${eventId}`);
  if (!result.sent) console.error('[stripe webhook] trial reminder not sent:', result.reason);
}

async function handle(event: Stripe.Event, db: AdminDb, stripe: Stripe): Promise<boolean> {
  const customerId = customerFromEvent(event);
  if (!customerId) return false;
  const synced = await syncCustomer(db, stripe, customerId);
  if (synced && event.type === 'customer.subscription.trial_will_end') await remindOfTrialEnd(event.id, synced);
  return synced !== null;
}

export async function POST(req: Request) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const db = createSupabaseAdminClient();
  if (!stripe || !webhookSecret || !db) {
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 });
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  try {
    const { data: seen, error } = await db
      .from('stripe_events')
      .select('completed_at, attempts')
      .eq('event_id', event.id)
      .maybeSingle<{ completed_at: string | null; attempts: number }>();
    if (error) throw new Error(error.message);
    if (seen?.completed_at) return NextResponse.json({ received: true, deduplicated: true });

    const row = { event_id: event.id, event_type: event.type, attempts: (seen?.attempts ?? 0) + 1 };
    try {
      const applied = await handle(event, db, stripe);
      // Marked as done only now. If anything above failed, Stripe's next retry runs it again.
      const done = await db
        .from('stripe_events')
        .upsert({ ...row, completed_at: new Date().toISOString(), last_error: null });
      if (done.error) throw new Error(done.error.message);
      return NextResponse.json({ received: true, applied });
    } catch (err) {
      await db.from('stripe_events').upsert({ ...row, last_error: String(err instanceof Error ? err.message : err).slice(0, 500) });
      throw err;
    }
  } catch (err) {
    console.error(`[stripe webhook] ${event.type} ${event.id}:`, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Not processed, please retry' }, { status: 500 });
  }
}
