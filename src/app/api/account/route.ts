import { connection } from 'next/server';
import { API_DAILY_LIMIT, API_KEY_COLUMNS, toApiKeyRow, type ApiKeyRow } from '@/lib/api-keys';
import { getServerEntitlement } from '@/lib/auth';
import { describeMembership, getStripe, saveProfile, syncCustomer, type Membership, type MembershipProfile } from '@/lib/billing';
import { emailConfigured } from '@/lib/email/send';
import { PRO_LIMITS } from '@/lib/plans';
import { pushKeys } from '@/lib/push';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, json, signInFirst, unexpected } from '../respond';

export interface AccountView {
  email: string | null;
  isPro: boolean;
  membership: Membership;
  hasBilling: boolean;
  alerts: { instantAlerts: boolean; weeklyDigest: boolean };
  /** False while the site cannot send email, so the page does not promise any. */
  emailReady: boolean;
  /** Null while phone notifications are not set up on this site. */
  pushKey: string | null;
  keys: ApiKeyRow[];
  keyLimit: number;
  dailyRequests: number;
}

const PROFILE_COLUMNS =
  'subscription_status, plan, billing_interval, price_cents, current_period_end, trial_ends_at, cancel_at_period_end, has_payment_method, stripe_customer_id';
type ProfileRow = MembershipProfile & { stripe_customer_id: string | null };

export async function GET(req: Request) {
  await connection();
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    let me = await getServerEntitlement();
    const userId = me.userId;
    if (!userId) return signInFirst();
    const readProfile = () => db.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle<ProfileRow>();

    let profile = await readProfile();
    // Someone who signed in before profiles were kept has none yet.
    if (!profile.data && !profile.error) {
      await saveProfile(db, { id: userId, email: me.email });
      profile = await readProfile();
    }
    // Fresh from checkout, the page can get here before Stripe's message does.
    const stripe = getStripe();
    if (new URL(req.url).searchParams.has('fresh') && stripe && profile.data?.stripe_customer_id) {
      await syncCustomer(db, stripe, profile.data.stripe_customer_id).catch((err) => console.error('[account sync]', err));
      [me, profile] = [await getServerEntitlement(), await readProfile()];
    }

    const [alerts, keys, listed] = await Promise.all([
      db
        .from('alert_preferences')
        .select('instant_alerts, weekly_digest')
        .eq('user_id', userId)
        .maybeSingle<{ instant_alerts: boolean; weekly_digest: boolean }>(),
      db
        .from('api_keys')
        .select(API_KEY_COLUMNS)
        .eq('user_id', userId)
        .is('revoked_at', null)
        .order('created_at', { ascending: false }),
      db
        .from('newsletter_subscribers')
        .select('id')
        .eq('email', (me.email ?? '').toLowerCase())
        .eq('confirmed', true)
        .maybeSingle(),
    ]);
    const error = profile.error ?? alerts.error ?? keys.error ?? listed.error;
    if (error) throw new Error(error.message);

    const membership =
      me.isAdmin && me.tier !== 'pro'
        ? { name: 'StockPitches Pro', status: 'Team', tone: 'good' as const, detail: 'You are on the team, so Pro is on.', needsCard: false }
        : describeMembership(profile.data);
    const view: AccountView = {
      email: me.email,
      isPro: me.isPro,
      membership,
      hasBilling: Boolean(profile.data?.stripe_customer_id) && stripe !== null,
      alerts: {
        instantAlerts: alerts.data?.instant_alerts ?? false,
        // Signing up on the public list counts too, so the switch shows what really arrives.
        weeklyDigest: (alerts.data?.weekly_digest ?? false) || listed.data !== null,
      },
      emailReady: emailConfigured(),
      pushKey: pushKeys()?.publicKey ?? null,
      keys: keys.data!.map(toApiKeyRow),
      keyLimit: PRO_LIMITS.apiKeys,
      dailyRequests: API_DAILY_LIMIT,
    };
    return json(view);
  } catch (err) {
    return unexpected('account', err);
  }
}
