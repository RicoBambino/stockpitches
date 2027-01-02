import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import {
  checkoutParams,
  ensureCustomer,
  FOUNDING_HOLD_MINUTES,
  FOUNDING_SOLD_OUT,
  getStripe,
  isOurs,
  listSubscriptions,
  readBillingProfile,
  resolvePrice,
  syncCustomer,
  usedTrial,
} from '@/lib/billing';
import { SITE_URL } from '@/lib/format';
import { FOUNDING_SEATS, isPaidStatus } from '@/lib/plans';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { fail, json, signInFirst } from '../../respond';

const CheckoutSchema = z.object({
  plan: z.enum(['pro', 'founding']),
  interval: z.enum(['month', 'year']).default('year'),
});

export async function POST(req: Request) {
  const stripe = getStripe();
  const db = createSupabaseAdminClient();
  if (!stripe || !db || !isSupabaseConfigured()) {
    return fail(503, 'Checkout is not open yet, so nothing was charged. Please check back soon.');
  }
  try {
    const { userId, email } = await getServerEntitlement();
    if (!userId || !email) return signInFirst();
    const parsed = CheckoutSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'Please pick a plan first.');
    const price = resolvePrice(parsed.data.plan, parsed.data.interval);

    const profile = await readBillingProfile(db, userId);
    const customerId = await ensureCustomer(db, stripe, {
      id: userId,
      email,
      customerId: profile?.stripe_customer_id ?? null,
    });

    // Stripe is asked directly, because a webhook may still be on its way.
    const subs = (await listSubscriptions(stripe, customerId)).filter(isOurs);
    if (subs.some((s) => isPaidStatus(s.status))) {
      await syncCustomer(db, stripe, customerId);
      const portal = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: `${SITE_URL}/account` });
      return json({ url: portal.url, alreadySubscribed: true });
    }

    if (price.plan === 'founding') {
      const { data: reserved, error } = await db.rpc('reserve_founding_seat', {
        p_user_id: userId,
        p_seats: FOUNDING_SEATS,
        p_minutes: FOUNDING_HOLD_MINUTES,
      });
      if (error) throw new Error(error.message);
      if (!reserved) return fail(409, FOUNDING_SOLD_OUT, { soldOut: true });
    }

    // A checkout page left open in another tab could otherwise start a second subscription.
    const open = await stripe.checkout.sessions.list({ customer: customerId, status: 'open', limit: 100 });
    await Promise.all(open.data.map((s) => stripe.checkout.sessions.expire(s.id).catch(() => null)));

    const session = await stripe.checkout.sessions.create(
      checkoutParams({
        price,
        userId,
        customerId,
        trial: !profile?.trial_used_at && !usedTrial(subs),
        siteUrl: SITE_URL,
        now: new Date(),
      })
    );
    return json({ url: session.url });
  } catch (err) {
    console.error('[checkout]', err instanceof Error ? err.message : err);
    return fail(502, 'We could not open the checkout page. Nothing was charged. Please try again in a minute.');
  }
}
