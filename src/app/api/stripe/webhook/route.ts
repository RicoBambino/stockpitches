import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secretKey || !webhookSecret || secretKey.includes('...')) {
    return NextResponse.json({ error: 'Stripe webhook not configured' }, { status: 503 });
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 });
  }

  const rawBody = await req.text();
  const stripe = new Stripe(secretKey);

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid signature';
    return NextResponse.json({ error: `Webhook verification failed: ${msg}` }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase admin client unavailable' }, { status: 503 });
  }

  // Idempotency guard via stockpitches.stripe_events
  const { error: dupError } = await supabase.from('stripe_events').insert({
    event_id: event.id,
    event_type: event.type,
  });
  if (dupError && dupError.code === '23505') {
    return NextResponse.json({ received: true, deduplicated: true });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.client_reference_id || session.metadata?.user_id;
    const email = session.customer_details?.email || session.customer_email;

    if (userId) {
      await supabase
        .from('profiles')
        .update({
          subscription_tier: 'pro',
          subscription_status: 'active',
          stripe_customer_id: String(session.customer ?? ''),
          stripe_subscription_id: String(session.subscription ?? ''),
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);
    } else if (email) {
      await supabase
        .from('profiles')
        .update({
          subscription_tier: 'pro',
          subscription_status: 'active',
          stripe_customer_id: String(session.customer ?? ''),
          stripe_subscription_id: String(session.subscription ?? ''),
          updated_at: new Date().toISOString(),
        })
        .eq('email', email);
    }
  } else if (
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.created'
  ) {
    const sub = event.data.object as Stripe.Subscription;
    const isActive = sub.status === 'active' || sub.status === 'trialing';
    await supabase
      .from('profiles')
      .update({
        subscription_tier: isActive ? 'pro' : 'free',
        subscription_status: sub.status,
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_subscription_id', sub.id);
  } else if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    await supabase
      .from('profiles')
      .update({
        subscription_tier: 'free',
        subscription_status: 'canceled',
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_subscription_id', sub.id);
  } else if (event.type === 'invoice.payment_failed') {
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
    if (customerId) {
      await supabase
        .from('profiles')
        .update({
          subscription_status: 'past_due',
          updated_at: new Date().toISOString(),
        })
        .eq('stripe_customer_id', customerId);
    }
  }

  return NextResponse.json({ received: true });
}
