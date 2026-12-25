import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getServerEntitlement } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/format';

export async function POST() {
  const entitlement = await getServerEntitlement();
  if (!entitlement.authenticated || !entitlement.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey || secretKey.includes('...')) {
    return NextResponse.json({ error: 'Stripe is not configured' }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('stripe_customer_id')
    .eq('id', entitlement.userId)
    .maybeSingle();

  if (!profile?.stripe_customer_id) {
    return NextResponse.json(
      { error: 'No active Stripe customer record found for this account.' },
      { status: 404 }
    );
  }

  const stripe = new Stripe(secretKey);
  const portal = await stripe.billingPortal.sessions.create({
    customer: profile.stripe_customer_id,
    return_url: `${SITE_URL}/pricing`,
  });

  return NextResponse.json({ url: portal.url });
}
