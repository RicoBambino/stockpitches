import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import { SITE_URL } from '@/lib/format';

const CheckoutSchema = z.object({
  plan: z.enum(['pro', 'founding']),
  interval: z.enum(['month', 'year']).default('year'),
});

function resolvePriceId(plan: 'pro' | 'founding', interval: 'month' | 'year') {
  if (plan === 'founding') return process.env.STRIPE_PRICE_FOUNDING_ANNUAL;
  return interval === 'year'
    ? process.env.STRIPE_PRICE_PRO_ANNUAL
    : process.env.STRIPE_PRICE_PRO_MONTHLY;
}

export async function POST(req: Request) {
  try {
    // Must be signed in so Stripe checkout binds strictly to auth.users.id
    const entitlement = await getServerEntitlement();
    if (!entitlement.authenticated || !entitlement.userId || !entitlement.email) {
      return NextResponse.json(
        { error: 'Sign in required before subscribing.', requiresAuth: true },
        { status: 401 }
      );
    }

    const body = await req.json();
    const parsed = CheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid checkout request' }, { status: 400 });
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    const priceId = resolvePriceId(parsed.data.plan, parsed.data.interval);

    if (!secretKey || secretKey.includes('...') || !priceId || priceId.includes('...')) {
      return NextResponse.json(
        {
          error:
            'Stripe billing is not yet configured on this server. Add STRIPE_SECRET_KEY and STRIPE_PRICE_* environment variables to enable live checkout.',
        },
        { status: 503 }
      );
    }

    const stripe = new Stripe(secretKey);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      client_reference_id: entitlement.userId,
      customer_email: entitlement.email,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      metadata: {
        user_id: entitlement.userId,
        plan: parsed.data.plan,
        interval: parsed.data.interval,
      },
      subscription_data: {
        metadata: {
          user_id: entitlement.userId,
          plan: parsed.data.plan,
        },
      },
      success_url: `${SITE_URL}/best-stocks?checkout=success`,
      cancel_url: `${SITE_URL}/pricing?checkout=canceled`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Checkout error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
