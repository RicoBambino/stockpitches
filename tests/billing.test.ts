import type Stripe from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authorOut, callOut, callRow, companyOut, eventOut, setupOut } from '@/app/api/v1/serialize';
import { isAuthorizedCron } from '@/app/api/cron/authorize';
import { freeLimitError } from '@/app/api/portfolio/limits';
import { GET as signInCallback } from '@/app/auth/callback/route';
import { safeNext } from '@/app/login/safe-next';
import type { FeedEvent } from '@/engine/events';
import { API_DAILY_LIMIT, canCreateKey, generateApiKey, hashApiKey, readBearerKey, toCsv } from '@/lib/api-keys';
import {
  billingPatch,
  checkoutParams,
  customerFromEvent,
  describeMembership,
  pickSubscription,
  resolvePrice,
  shouldApply,
  syncCustomer,
  usedTrial,
  type AdminDb,
} from '@/lib/billing';
import { PRICES_USD, PRO_LIMITS, TRIAL_DAYS } from '@/lib/plans';
import { getAllAuthors, getAllCompanies, getCalls, getEvents, getSetups, getTrackRecord } from '@/lib/repository';

const session = vi.hoisted(() => ({ exchange: vi.fn(), saved: [] as { row: unknown; options: unknown }[], saveFails: false }));
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession: session.exchange } }),
  createSupabaseAdminClient: () => ({
    from: () => ({
      upsert: async (row: unknown, options: unknown) => {
        session.saved.push({ row, options });
        return { error: session.saveFails ? { message: 'down' } : null };
      },
    }),
  }),
}));

const USER = '00000000-0000-4000-8000-00000000000a';

function subscription(over: Record<string, unknown> = {}): Stripe.Subscription {
  return {
    id: 'sub_1',
    status: 'active',
    created: 100,
    customer: 'cus_1',
    metadata: { app: 'stockpitches', plan: 'pro', user_id: USER },
    trial_start: null,
    trial_end: null,
    cancel_at: null,
    cancel_at_period_end: false,
    default_payment_method: null,
    items: { data: [{ current_period_end: 1_800_000_000, price: { unit_amount: 9900, recurring: { interval: 'year' } } }] },
    ...over,
  } as unknown as Stripe.Subscription;
}

describe('checkout', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const params = (trial: boolean, plan: 'pro' | 'founding' = 'pro') =>
    checkoutParams({ price: resolvePrice(plan, 'month'), userId: USER, customerId: 'cus_1', trial, siteUrl: 'https://x.test', now });

  it('charges what the pricing page says', () => {
    expect(params(true).line_items![0].price_data).toMatchObject({
      unit_amount: PRICES_USD.pro.month! * 100,
      recurring: { interval: 'month' },
    });
    expect(resolvePrice('founding', 'month')).toEqual({ plan: 'founding', interval: 'year', usd: PRICES_USD.founding.year });
  });

  it('starts a trial without a card, and ends it without a charge', () => {
    const p = params(true);
    expect(p.payment_method_collection).toBe('if_required');
    expect(p.subscription_data).toMatchObject({
      trial_period_days: TRIAL_DAYS,
      trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
    });
    expect(p.success_url).toBe('https://x.test/account?welcome=1');
  });

  it('gives no second trial and lets a founding page expire', () => {
    expect(params(false).subscription_data).not.toHaveProperty('trial_period_days');
    expect(params(true, 'founding').expires_at).toBe(now.getTime() / 1000 + 31 * 60);
    expect(usedTrial([{ trial_start: null }, { trial_start: 5 }])).toBe(true);
    expect(usedTrial([{ trial_start: null }])).toBe(false);
  });
});

describe('subscription state', () => {
  it('gives Pro for exactly the paying states', () => {
    const tier = (status: string) => billingPatch(subscription({ status })).subscription_tier;
    expect(['active', 'trialing', 'past_due'].map(tier)).toEqual(['pro', 'pro', 'pro']);
    expect(['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'].map(tier)).toEqual(Array(5).fill('free'));
  });

  it('reads price, dates, card and a planned end', () => {
    expect(billingPatch(subscription({ cancel_at: 5, trial_end: 1_800_000_000 }))).toMatchObject({
      plan: 'pro',
      billing_interval: 'year',
      price_cents: 9900,
      current_period_end: '2027-01-15T08:00:00.000Z',
      trial_ends_at: '2027-01-15T08:00:00.000Z',
      cancel_at_period_end: true,
      has_payment_method: false,
    });
    const customer = { id: 'cus_1', invoice_settings: { default_payment_method: 'pm_1' } };
    expect(billingPatch(subscription({ customer }))).toMatchObject({ has_payment_method: true, stripe_customer_id: 'cus_1' });
  });

  it('prefers a live subscription and ignores other products', () => {
    const ended = subscription({ id: 'new', status: 'canceled', created: 300 });
    const other = subscription({ id: 'other', metadata: { app: 'something-else' }, created: 900 });
    expect(pickSubscription([ended, other, subscription()])?.id).toBe('sub_1');
    expect(pickSubscription([other])).toBeNull();
  });

  it('never lets an ended subscription on another customer switch off a live one', () => {
    const live = { subscription_status: 'active', stripe_customer_id: 'cus_live' };
    expect(shouldApply(live, billingPatch(subscription({ status: 'canceled' })))).toBe(false);
    expect(shouldApply(live, billingPatch(subscription()))).toBe(true);
    expect(shouldApply({ ...live, stripe_customer_id: 'cus_1' }, billingPatch(subscription({ status: 'canceled' })))).toBe(true);
  });

  it('knows which customer an event is about', () => {
    const event = (type: string, object: unknown) => customerFromEvent({ type, data: { object } } as unknown as Stripe.Event);
    expect(event('customer.subscription.deleted', { customer: 'cus_1' })).toBe('cus_1');
    expect(event('invoice.payment_failed', { customer: { id: 'cus_2' } })).toBe('cus_2');
    expect(event('customer.updated', { id: 'cus_3' })).toBe('cus_3');
    expect(event('checkout.session.completed', { mode: 'payment', customer: 'cus_1' })).toBeNull();
    expect(event('charge.refunded', { customer: 'cus_1' })).toBeNull();
  });
});

describe('syncing a customer', () => {
  interface Write {
    table: string;
    row: Record<string, unknown>;
    options?: unknown;
  }

  async function sync(sub: Stripe.Subscription) {
    const writes: Write[] = [];
    const profile = { id: USER, email: 'a@x.co', subscription_status: null, stripe_customer_id: 'cus_1', trial_used_at: null };
    const db = {
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile, error: null }) }) }),
        update: (row: Write['row']) => ({
          eq: () => ({
            or: async () => {
              writes.push({ table, row });
              return { error: null };
            },
          }),
        }),
        upsert: async (row: Write['row'], options: unknown) => {
          writes.push({ table, row, options });
          return { error: null };
        },
      }),
    } as unknown as AdminDb;
    const stripe = { subscriptions: { list: async () => ({ data: [sub] }) } } as unknown as Stripe;
    await syncCustomer(db, stripe, 'cus_1');
    return writes;
  }

  it.each(['trialing', 'active'])('switches alerts on when a membership is %s, without overwriting a choice', async (status) => {
    const alerts = (await sync(subscription({ status }))).filter((w) => w.table === 'alert_preferences');
    // Only the alert switch is named, so the weekly brief stays as it was.
    expect(alerts).toEqual([
      {
        table: 'alert_preferences',
        row: { user_id: USER, instant_alerts: true },
        options: { onConflict: 'user_id', ignoreDuplicates: true },
      },
    ]);
  });

  it('leaves alerts alone when a membership ends', async () => {
    expect((await sync(subscription({ status: 'canceled' }))).map((w) => w.table)).toEqual(['profiles']);
  });
});

describe('what the account page says', () => {
  const profile = {
    subscription_status: 'trialing',
    plan: 'pro' as const,
    billing_interval: 'year' as const,
    price_cents: 9900,
    current_period_end: '2027-01-13T12:00:00Z',
    trial_ends_at: '2027-01-13T12:00:00Z',
    cancel_at_period_end: false,
    has_payment_method: false,
  };

  it('names the date, the price and what happens without a card', () => {
    const m = describeMembership(profile);
    expect(m.detail).toContain('Jan 13, 2027');
    expect(m.detail).toContain('$99 a year');
    expect(m.detail).toContain('you will not be charged');
    expect(m.needsCard).toBe(true);
    expect(describeMembership({ ...profile, has_payment_method: true }).needsCard).toBe(false);
  });

  it('covers free, canceled, failed payment and ended', () => {
    expect(describeMembership(null).name).toBe('Free');
    expect(describeMembership({ ...profile, subscription_status: 'active', cancel_at_period_end: true }).status).toBe('Canceled');
    expect(describeMembership({ ...profile, subscription_status: 'past_due' }).needsCard).toBe(true);
    expect(describeMembership({ ...profile, subscription_status: 'canceled' }).status).toBe('Pro ended');
  });
});

describe('free limits', () => {
  const sizes = (positions: number, theses = 0) =>
    ({ positions: Array(positions).fill({}), theses: Array(theses).fill({}), priceAlerts: [], calls: [], screens: [], notes: [], cases: [] }) as unknown as Parameters<typeof freeLimitError>[0];

  it('stops adding past the limit but never takes anything away', () => {
    expect(freeLimitError(sizes(5, 1), sizes(0))).toBeNull();
    expect(freeLimitError(sizes(6), sizes(5))).toMatch(/5 stocks/);
    expect(freeLimitError(sizes(1, 2), sizes(1, 1))).toMatch(/1 check of your own/);
    // Someone whose Pro ended keeps the 40 they had and can still edit them.
    expect(freeLimitError(sizes(40, 9), sizes(40, 9))).toBeNull();
    expect(freeLimitError(sizes(41, 9), sizes(40, 9))).not.toBeNull();
  });
});

describe('API keys', () => {
  it('stores only a hash and a short start of the key', () => {
    const { key, prefix, hash } = generateApiKey();
    expect(key).toMatch(/^sp_live_[A-Za-z0-9_-]{32}$/);
    expect(hash).toBe(hashApiKey(key));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(prefix).toHaveLength(12);
    expect(generateApiKey().key).not.toBe(key);
    expect(hashApiKey('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('reads only well-formed keys', () => {
    const { key } = generateApiKey();
    expect(readBearerKey(`Bearer ${key}`)).toBe(key);
    for (const bad of [null, '', key, 'Bearer nope', `Bearer ${key} x`, `Basic ${key}`]) expect(readBearerKey(bad)).toBeNull();
  });

  it('holds up to the promised number', () => {
    expect(canCreateKey(PRO_LIMITS.apiKeys - 1)).toBe(true);
    expect(canCreateKey(PRO_LIMITS.apiKeys)).toBe(false);
    expect(API_DAILY_LIMIT).toBeGreaterThan(0);
  });
});

describe('spreadsheets', () => {
  it('turns formulas into text and leaves numbers alone', () => {
    const rows = [{ a: '=HYPERLINK("http://evil")', b: -2.5, c: '+1', d: ' @SUM(A1)', e: '\t=1', f: '-', g: 'plain, "quoted"\nline' }];
    expect(toCsv(rows)).toBe(
      'a,b,c,d,e,f,g\r\n"\'=HYPERLINK(""http://evil"")",-2.5,"\'+1","\' @SUM(A1)","\'\t=1","\'-","plain, ""quoted""\nline"\r\n'
    );
  });

  it('flattens nested values, joins lists and keeps columns that only some rows have', () => {
    expect(toCsv([{ a: { b: 1 }, l: ['x', 'y'] }, { a: { b: null }, z: true }])).toBe('a.b,l,z\r\n1,x; y,\r\n,,true\r\n');
  });

  it('gives every call the same plain columns', () => {
    const [header] = toCsv(getCalls().map(callOut).map(callRow)).split('\r\n');
    expect(header.split(',')).toEqual(expect.arrayContaining(['ticker', 'alphaPct', 'return1MPct', 'alpha1YPct']));
    expect(header).not.toContain('horizons');
  });
});

describe('what the API gives away', () => {
  const answers = {
    calls: () => getCalls().map(callOut),
    events: () => getEvents().map(eventOut),
    setups: () => getSetups().map(setupOut),
    companies: () => getAllCompanies({}).map(companyOut),
    authors: () => getAllAuthors().map((a) => authorOut(a, getTrackRecord(a.id))),
  };
  /** Returns are percentages. Anything that is a price, or from which one can be worked out, stays in. */
  const PRICE_FIELD = /price(?!Change1dPct$)|sparkline|marketCap|enterpriseValue|peRatio|evEbitda|priceToBook|fcfYield|upsideTarget|dilutedShares|series|bars/i;

  it.each(Object.entries(answers))('%s carry no prices', (_, load) => {
    const rows = load();
    expect(rows.length).toBeGreaterThan(0);
    const names = new Set<string>();
    JSON.stringify(rows, (key, value) => {
      names.add(key);
      return value;
    });
    expect([...names].filter((n) => PRICE_FIELD.test(n))).toEqual([]);
  });

  it('rewrites target events, which quote prices in words', () => {
    const event = {
      id: 'target:1',
      type: 'target_reached',
      date: '2026-12-01',
      ticker: 'LKQ',
      companyName: 'LKQ',
      companySlug: 'lkq',
      title: 'LKQ reached the $42 target',
      detail: 'Entry was $30.10.',
      tone: 'positive',
      sourceUrl: null,
    } as FeedEvent;
    expect(JSON.stringify(eventOut(event))).not.toContain('$');
  });
});

describe('scheduled jobs', () => {
  const request = (authorization?: string) => new Request('http://x/', { headers: authorization ? { authorization } : {} });
  afterEach(() => vi.unstubAllEnvs());

  it('runs only for the right secret, and never without one', () => {
    vi.stubEnv('CRON_SECRET', 'a-long-enough-secret');
    expect(isAuthorizedCron(request('Bearer a-long-enough-secret'))).toBe(true);
    expect(isAuthorizedCron(request('Bearer wrong'))).toBe(false);
    expect(isAuthorizedCron(request())).toBe(false);
    for (const weak of ['', 'short', 'replace-with-a-real-secret']) {
      vi.stubEnv('CRON_SECRET', weak);
      expect(isAuthorizedCron(request(`Bearer ${weak}`))).toBe(false);
    }
  });
});

describe('signing in', () => {
  const land = async (query: string) =>
    (await signInCallback(new Request(`https://x.test/auth/callback${query}`))).headers.get('location');
  beforeEach(() => {
    session.saved.length = 0;
    session.saveFails = false;
    session.exchange.mockReset().mockResolvedValue({ data: { user: { id: USER, email: 'Ann@X.co' } }, error: null });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('goes only to pages of this site', () => {
    expect(safeNext('/pricing')).toBe('/pricing');
    expect(safeNext('/account?welcome=1#emails')).toBe('/account?welcome=1#emails');
    const bad = [null, '', 'https://evil.co', '//evil.co', '/\\evil.co', '/\t/evil.co', '/.//evil.co', 'javascript:alert(1)', '/login', '/api/x'];
    for (const next of bad) expect(safeNext(next)).toBe('/portfolio');
  });

  it('saves the profile, touching nothing but the address, and moves on', async () => {
    expect(await land('?code=1&next=/pricing')).toBe('https://x.test/pricing');
    expect(await land('?code=1&next=//evil.co')).toBe('https://x.test/portfolio');
    expect(session.saved[0]).toEqual({ row: { id: USER, email: 'ann@x.co' }, options: { onConflict: 'id' } });
  });

  it('still signs in when the profile could not be saved', async () => {
    session.saveFails = true;
    expect(await land('?code=1&next=/pricing')).toBe('https://x.test/pricing');
  });

  it('explains a link that did not work and keeps the way back', async () => {
    session.exchange.mockResolvedValue({ data: { user: null }, error: { message: 'expired' } });
    expect(await land('?code=1&next=/pricing')).toBe('https://x.test/login?error=1&next=%2Fpricing');
    expect(await land('?error=access_denied')).toBe('https://x.test/login?error=1&next=%2Fportfolio');
    expect(session.saved).toEqual([]);
  });
});
