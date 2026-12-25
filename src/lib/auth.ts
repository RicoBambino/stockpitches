import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SubscriptionTier, UserEntitlement, UserRole } from '@/lib/types';

export const ANON_ENTITLEMENT: UserEntitlement = {
  authenticated: false,
  userId: null,
  email: null,
  fullName: null,
  tier: 'free',
  isPro: false,
  role: 'user',
  isAdmin: false,
  hasStripeCustomer: false,
};

/**
 * Strictly server-side authentication & subscription entitlement check.
 * Uses `supabase.auth.getUser()` (validates JWT against Supabase Auth server; never trusts getSession or localStorage).
 */
export async function getServerEntitlement(): Promise<UserEntitlement> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return ANON_ENTITLEMENT;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return ANON_ENTITLEMENT;

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, subscription_tier, subscription_status, role, stripe_customer_id')
    .eq('id', user.id)
    .maybeSingle();

  const tier: SubscriptionTier =
    profile?.subscription_tier === 'pro' && profile?.subscription_status === 'active'
      ? 'pro'
      : 'free';
  const role: UserRole = profile?.role === 'admin' ? 'admin' : 'user';

  return {
    authenticated: true,
    userId: user.id,
    email: user.email ?? null,
    fullName: profile?.full_name ?? null,
    tier,
    isPro: tier === 'pro' || role === 'admin',
    role,
    isAdmin: role === 'admin',
    hasStripeCustomer: Boolean(profile?.stripe_customer_id),
  };
}
