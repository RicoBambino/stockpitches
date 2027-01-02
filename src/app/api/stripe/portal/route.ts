import { getServerEntitlement } from '@/lib/auth';
import { getStripe } from '@/lib/billing';
import { SITE_URL } from '@/lib/format';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fail, json, signInFirst } from '../../respond';

export async function POST(req: Request) {
  const stripe = getStripe();
  const supabase = await createSupabaseServerClient();
  if (!stripe || !supabase) return fail(503, 'Billing is not connected on this site yet.');
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const { action } = (await req.json().catch(() => null)) ?? {};

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('stripe_customer_id')
      .eq('id', userId)
      .maybeSingle<{ stripe_customer_id: string | null }>();
    if (error) throw new Error(error.message);
    if (!profile?.stripe_customer_id) {
      return fail(404, 'There is no billing history on this account yet.');
    }

    const returnUrl = `${SITE_URL}/account`;
    const portal = await stripe.billingPortal.sessions.create({
      customer: profile.stripe_customer_id,
      return_url: returnUrl,
      ...(action === 'add_card'
        ? {
            flow_data: {
              type: 'payment_method_update' as const,
              after_completion: { type: 'redirect' as const, redirect: { return_url: returnUrl } },
            },
          }
        : {}),
    });
    return json({ url: portal.url });
  } catch (err) {
    console.error('[billing portal]', err instanceof Error ? err.message : err);
    return fail(502, 'We could not open the billing page. Please try again in a minute.');
  }
}
