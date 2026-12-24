import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { z } from 'zod';
import { SITE_URL } from '@/lib/format';

const CheckoutSchema = z.object({
  plan: z.enum(['pro', 'founding', 'institutional']),
  interval: z.enum(['month', 'year']).default('year'),
  email: z.string().email().optional(),
});

function resolvePriceId(plan: 'pro' | 'founding' | 'institutional', interval: 'month' | 'year') {
  if (plan === 'founding') return process.env.STRIPE_PRICE_FOUNDING_ANNUAL;
  if (plan === 'institutional') {
    return interval === 'year'
      ? process.env.STRIPE_PRICE_INSTITUTIONAL_ANNUAL
      : process.env.STRIPE_PRICE_INSTITUTIONAL_MONTHLY;
  }
  return interval === 'year'
    ? process.env.STRIPE_PRICE_PRO_ANNUAL
    : process.env.STRIPE_PRICE_PRO_MONTHLY;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid checkout request' }, { status: 400 });
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    const priceId = resolvePriceId(parsed.data.plan, parsed.data.interval);

    if (!secretKey || secretKey.includes('...') || !priceId || priceId.includes('...')) {
      return NextResponse.json({
        demoMode: true,
        message: 'Stripe keys not configured — preview mode unlocked.',
      });
    }

    const stripe = new Stripe(secretKey);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: parsed.data.email,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      metadata: {
        plan: parsed.data.plan,
        interval: parsed.data.interval,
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
