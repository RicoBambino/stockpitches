import { createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { isPaidStatus } from '@/lib/plans';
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

export const VIEW_AS_COOKIE = 'sp_view_as';

/**
 * Lets the owner see the paid product before billing is connected. Never available on the
 * production deployment, whatever the cookie or the environment variable says.
 */
export function previewAccessAllowed(): boolean {
  if (process.env.VERCEL_ENV === 'production') return false;
  return (
    process.env.VERCEL_ENV === 'preview' ||
    process.env.NODE_ENV === 'development' ||
    process.env.STOCKPITCHES_PREVIEW_PRO === '1'
  );
}

export async function getServerEntitlement(): Promise<UserEntitlement> {
  const entitlement = await readEntitlement();
  if (!previewAccessAllowed()) return entitlement;
  const viewingAsPro = (await cookies()).get(VIEW_AS_COOKIE)?.value === 'pro';
  return { ...entitlement, canPreview: true, isPro: entitlement.isPro || viewingAsPro, viewingAsPro };
}

/**
 * Strictly server-side authentication & subscription entitlement check.
 * Uses `supabase.auth.getUser()` (validates JWT against Supabase Auth server; never trusts getSession or localStorage).
 */
async function readEntitlement(): Promise<UserEntitlement> {
  if (!isSupabaseConfigured()) return ANON_ENTITLEMENT;
  // Reading a session looks at the clock, which a page fetched ahead of time may not do.
  await connection();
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
    profile?.subscription_tier === 'pro' && isPaidStatus(profile?.subscription_status)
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
