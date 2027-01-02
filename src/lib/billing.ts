import Stripe from 'stripe';
import { formatCurrency, formatDay } from '@/lib/format';
import {
  FOUNDING_SEATS,
  PLAN_NAMES,
  PRICES_USD,
  TRIAL_DAYS,
  isPaidStatus,
  type BillingInterval,
  type PlanId,
} from '@/lib/plans';
import type { createSupabaseAdminClient } from '@/lib/supabase/server';

export type AdminDb = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;

/** Marks what is ours, because one Stripe account can serve several products. */
export const STRIPE_APP_TAG = 'stockpitches';

/** Stripe refuses to expire a checkout page in less than 30 minutes; the seat is held a little longer. */
const FOUNDING_CHECKOUT_MINUTES = 31;
export const FOUNDING_HOLD_MINUTES = 35;

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || key.includes('...')) return null;
  return new Stripe(key);
}

const dollars = (usd: number) => formatCurrency(usd, 'USD', Number.isInteger(usd) ? 0 : 2);

export interface ResolvedPrice {
  plan: PlanId;
  interval: BillingInterval;
  usd: number;
}

/** Founding membership only exists as a yearly plan, whatever the billing toggle was set to. */
export function resolvePrice(plan: PlanId, interval: BillingInterval): ResolvedPrice {
  const actual = PRICES_USD[plan][interval] === undefined ? 'year' : interval;
  return { plan, interval: actual, usd: PRICES_USD[plan][actual]! };
}

export function checkoutParams(input: {
  price: ResolvedPrice;
  userId: string;
  customerId: string;
  trial: boolean;
  siteUrl: string;
  now: Date;
}): Stripe.Checkout.SessionCreateParams {
  const { price, userId, customerId, trial, siteUrl, now } = input;
  const metadata = { app: STRIPE_APP_TAG, user_id: userId, plan: price.plan, interval: price.interval };
  const amount = `${dollars(price.usd)} a ${price.interval}`;
  const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 86_400_000).toISOString();
  return {
    mode: 'subscription',
    customer: customerId,
    client_reference_id: userId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: Math.round(price.usd * 100),
          recurring: { interval: price.interval },
          product_data: { name: PLAN_NAMES[price.plan], metadata: { app: STRIPE_APP_TAG, plan: price.plan } },
        },
      },
    ],
    allow_promotion_codes: true,
    payment_method_collection: 'if_required',
    metadata,
    subscription_data: {
      metadata,
      ...(trial
        ? {
            trial_period_days: TRIAL_DAYS,
            trial_settings: { end_behavior: { missing_payment_method: 'cancel' as const } },
          }
        : {}),
    },
    custom_text: {
      submit: {
        message: trial
          ? `Free until ${formatDay(trialEnd)}. If you add a card, it is then ${amount} until you cancel. Without a card, Pro simply ends.`
          : `${amount}, renewing until you cancel. You can cancel any time from your account page.`,
      },
    },
    ...(price.plan === 'founding'
      ? { expires_at: Math.floor(now.getTime() / 1000) + FOUNDING_CHECKOUT_MINUTES * 60 }
      : {}),
    success_url: `${siteUrl}/account?welcome=1`,
    cancel_url: `${siteUrl}/pricing?checkout=canceled`,
  };
}

export const FOUNDING_SOLD_OUT = `All ${FOUNDING_SEATS} founding seats are taken. Pro is ${dollars(PRICES_USD.pro.year!)} a year and includes the same things.`;

/** The parts of a profile that Stripe decides. Written only by the server. */
export interface BillingPatch {
  subscription_tier: 'free' | 'pro';
  subscription_status: string;
  plan: PlanId | null;
  billing_interval: BillingInterval | null;
  price_cents: number | null;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  cancel_at_period_end: boolean;
  has_payment_method: boolean;
}

const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);
const idOf = (ref: string | { id: string } | null | undefined) => (typeof ref === 'string' ? ref : (ref?.id ?? null));

export const isOurs = (sub: Pick<Stripe.Subscription, 'metadata'>) => sub.metadata?.app === STRIPE_APP_TAG;

export const usedTrial = (subs: Pick<Stripe.Subscription, 'trial_start'>[]) => subs.some((s) => s.trial_start !== null);

/** A live subscription always wins over an ended one, then the newest wins. */
export function pickSubscription(subs: Stripe.Subscription[]): Stripe.Subscription | null {
  return (
    subs
      .filter(isOurs)
      .sort((a, b) => Number(isPaidStatus(b.status)) - Number(isPaidStatus(a.status)) || b.created - a.created)[0] ?? null
  );
}

export function billingPatch(sub: Stripe.Subscription): BillingPatch {
  const item = sub.items.data[0];
  const plan = sub.metadata.plan as PlanId;
  const interval = item?.price.recurring?.interval;
  const customer = typeof sub.customer === 'object' && !sub.customer.deleted ? sub.customer : null;
  return {
    subscription_tier: isPaidStatus(sub.status) ? 'pro' : 'free',
    subscription_status: sub.status,
    plan: plan in PRICES_USD ? plan : null,
    billing_interval: interval === 'month' || interval === 'year' ? (interval as BillingInterval) : null,
    price_cents: item?.price.unit_amount ?? null,
    stripe_customer_id: idOf(sub.customer)!,
    stripe_subscription_id: sub.id,
    current_period_end: iso(item?.current_period_end),
    trial_ends_at: iso(sub.trial_end),
    // The billing portal can schedule an end date instead of setting the older flag.
    cancel_at_period_end: sub.cancel_at_period_end || sub.cancel_at !== null,
    has_payment_method: Boolean(
      sub.default_payment_method || customer?.invoice_settings?.default_payment_method || customer?.default_source
    ),
  };
}

export type MembershipProfile = Pick<
  BillingPatch,
  | 'subscription_status'
  | 'plan'
  | 'billing_interval'
  | 'price_cents'
  | 'current_period_end'
  | 'trial_ends_at'
  | 'cancel_at_period_end'
  | 'has_payment_method'
>;

export interface Membership {
  name: string;
  status: string;
  tone: 'good' | 'warn' | 'plain';
  detail: string;
  /** A trial or renewal that will lapse unless a card is added. */
  needsCard: boolean;
}

/** Says in one place what a reader has, what happens next, and what it will cost. */
export function describeMembership(p: MembershipProfile | null): Membership {
  const status = p?.subscription_status;
  if (!p || !isPaidStatus(status)) {
    const lapsed = status === 'canceled' || status === 'unpaid' || status === 'incomplete_expired';
    return {
      name: 'Free',
      status: lapsed ? 'Pro ended' : 'Active',
      tone: 'plain',
      detail: lapsed
        ? 'Your Pro membership has ended. Everything you saved is still here, and you can come back at any time.'
        : 'You are on the free plan. There is nothing to pay.',
      needsCard: false,
    };
  }
  const name = PLAN_NAMES[p.plan ?? 'pro'];
  const price = p.price_cents === null ? null : dollars(p.price_cents / 100);
  const each = price ? `${price} a ${p.billing_interval ?? 'year'}` : 'the price you signed up for';
  const base = { name, needsCard: false };

  if (status === 'past_due') {
    return {
      ...base,
      status: 'Payment problem',
      tone: 'warn',
      detail: 'Your last payment did not go through. You still have Pro for now. Please update your card to keep it.',
      needsCard: true,
    };
  }
  if (status === 'trialing') {
    const end = p.trial_ends_at ? formatDay(p.trial_ends_at) : 'the end of your trial';
    if (p.cancel_at_period_end) {
      return { ...base, status: 'Free trial', tone: 'plain', detail: `Your trial runs until ${end} and then stops. You will not be charged.` };
    }
    if (!p.has_payment_method) {
      return {
        ...base,
        status: 'Free trial',
        tone: 'warn',
        detail: `Your trial ends on ${end}. There is no card on file, so you will not be charged and Pro will stop that day. To keep it at ${each}, add a card before then.`,
        needsCard: true,
      };
    }
    return { ...base, status: 'Free trial', tone: 'good', detail: `Your trial ends on ${end}. After that it is ${each} until you cancel.` };
  }
  const end = p.current_period_end ? formatDay(p.current_period_end) : null;
  if (p.cancel_at_period_end) {
    return { ...base, status: 'Canceled', tone: 'warn', detail: end ? `You keep Pro until ${end}. It will not renew.` : 'Pro will not renew.' };
  }
  return { ...base, status: 'Active', tone: 'good', detail: end ? `Renews on ${end} at ${each}.` : `You pay ${each}.` };
}

/** An ended subscription on one Stripe customer must not switch off a live one on another. */
export function shouldApply(
  current: { subscription_status: string | null; stripe_customer_id: string | null } | null,
  patch: BillingPatch
): boolean {
  if (!current?.stripe_customer_id || current.stripe_customer_id === patch.stripe_customer_id) return true;
  return isPaidStatus(patch.subscription_status) || !isPaidStatus(current.subscription_status);
}

const HANDLED_EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'customer.subscription.trial_will_end',
  'invoice.paid',
  'invoice.payment_failed',
  'customer.updated',
]);

/** Which customer an event is about, or null for events we do not act on. */
export function customerFromEvent(event: Pick<Stripe.Event, 'type' | 'data'>): string | null {
  if (!HANDLED_EVENTS.has(event.type)) return null;
  const object = event.data.object as { id?: string; mode?: string; customer?: string | { id: string } | null };
  if (event.type === 'customer.updated') return object.id ?? null;
  if (event.type === 'checkout.session.completed' && object.mode !== 'subscription') return null;
  return idOf(object.customer);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PROFILE_COLUMNS = 'id, email, subscription_status, stripe_customer_id, trial_used_at';

interface BillingProfile {
  id: string;
  email: string;
  subscription_status: string | null;
  stripe_customer_id: string | null;
  trial_used_at: string | null;
}

/** Creates the profile, or refreshes its address. Never touches the plan, the role or billing. */
export async function saveProfile(db: AdminDb, user: { id: string; email?: string | null }): Promise<void> {
  const { error } = await db
    .from('profiles')
    .upsert({ id: user.id, email: (user.email ?? '').toLowerCase() }, { onConflict: 'id' });
  if (error) throw new Error(`Could not save profile: ${error.message}`);
}

export async function readBillingProfile(db: AdminDb, userId: string): Promise<BillingProfile | null> {
  const find = () => db.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle<BillingProfile>();
  const first = await find();
  if (first.error) throw new Error(`Could not read profile: ${first.error.message}`);
  if (first.data) return first.data;

  // Signing in creates the profile. This repairs one that was missed.
  const { data } = await db.auth.admin.getUserById(userId);
  if (!data.user) return null;
  await saveProfile(db, data.user);
  return (await find()).data;
}

async function findProfile(db: AdminDb, sub: Stripe.Subscription, customerId: string) {
  const userId = sub.metadata.user_id;
  if (userId) return UUID.test(userId) ? readBillingProfile(db, userId) : null;

  const byCustomer = await db
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('stripe_customer_id', customerId)
    .maybeSingle<BillingProfile>();
  if (byCustomer.error) throw new Error(`Could not read profile: ${byCustomer.error.message}`);
  if (byCustomer.data) return byCustomer.data;

  // Last resort, for a subscription created by hand in Stripe: the address must be one that its
  // owner has proved to us, not just one that somebody typed at checkout.
  const customer = typeof sub.customer === 'object' && !sub.customer.deleted ? sub.customer : null;
  const email = customer?.email?.toLowerCase();
  if (!email) return null;
  const { data: matches } = await db.from('profiles').select(PROFILE_COLUMNS).eq('email', email).limit(2);
  if (matches?.length !== 1) return null;
  const match = matches[0] as BillingProfile;
  const { data } = await db.auth.admin.getUserById(match.id);
  const proven = data.user?.email_confirmed_at && data.user.email?.toLowerCase() === email;
  return proven ? match : null;
}

export interface SyncResult {
  userId: string;
  email: string;
  patch: BillingPatch;
}

export async function listSubscriptions(stripe: Stripe, customerId: string): Promise<Stripe.Subscription[]> {
  const { data } = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 100,
    expand: ['data.customer'],
  });
  return data;
}

/**
 * Alerts are what most people join for, so they start with the membership. A row means the reader
 * has been at the switches before, and that choice stands.
 */
async function startAlerts(db: AdminDb, userId: string): Promise<void> {
  const { error } = await db
    .from('alert_preferences')
    .upsert({ user_id: userId, instant_alerts: true }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (error) throw new Error(`Could not switch alerts on: ${error.message}`);
}

/**
 * Copies the current truth from Stripe onto the profile. Events only say that something changed, so
 * late, repeated or out-of-order ones all end in the same place.
 */
export async function syncCustomer(db: AdminDb, stripe: Stripe, customerId: string): Promise<SyncResult | null> {
  const readAt = new Date().toISOString();
  const subs = (await listSubscriptions(stripe, customerId)).filter(isOurs);
  const sub = pickSubscription(subs);
  if (!sub) return null;

  const profile = await findProfile(db, sub, customerId);
  if (!profile) return null;
  const patch = billingPatch(sub);
  if (!shouldApply(profile, patch)) return null;

  const { error } = await db
    .from('profiles')
    .update({
      ...patch,
      ...(usedTrial(subs) && !profile.trial_used_at ? { trial_used_at: readAt } : {}),
      subscription_synced_at: readAt,
      updated_at: readAt,
    })
    .eq('id', profile.id)
    .or(`subscription_synced_at.is.null,subscription_synced_at.lte."${readAt}"`);
  if (error) throw new Error(`Could not save subscription: ${error.message}`);
  if (isPaidStatus(patch.subscription_status)) await startAlerts(db, profile.id);
  return { userId: profile.id, email: profile.email, patch };
}

/** Finds or creates the one Stripe customer for an account, and saves it before any money moves. */
export async function ensureCustomer(
  db: AdminDb,
  stripe: Stripe,
  account: { id: string; email: string; customerId: string | null }
): Promise<string> {
  if (account.customerId) {
    try {
      const existing = await stripe.customers.retrieve(account.customerId);
      if (!existing.deleted) return existing.id;
    } catch (err) {
      // For example a customer made with test keys before going live.
      if (!(err instanceof Stripe.errors.StripeInvalidRequestError) || err.code !== 'resource_missing') throw err;
    }
  }
  const customer = await stripe.customers.create(
    { email: account.email, metadata: { app: STRIPE_APP_TAG, user_id: account.id } },
    { idempotencyKey: `${STRIPE_APP_TAG}-customer-${account.id}-${account.customerId ?? 'first'}` }
  );
  const { error } = await db.from('profiles').update({ stripe_customer_id: customer.id }).eq('id', account.id);
  if (error) throw new Error(`Could not save Stripe customer: ${error.message}`);
  return customer.id;
}
