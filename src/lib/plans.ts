/**
 * The only place prices and limits are written down. Checkout charges exactly these amounts,
 * so the pricing page can never disagree with the bill.
 */
export type BillingInterval = 'month' | 'year';
export type PlanId = 'pro' | 'founding';

export const PRICES_USD: Record<PlanId, Partial<Record<BillingInterval, number>>> = {
  pro: { month: 12, year: 99 },
  founding: { year: 59 },
};

export const PLAN_NAMES: Record<PlanId, string> = {
  pro: 'StockPitches Pro',
  founding: 'StockPitches Pro (founding member)',
};

/** Enforced at checkout by counting founding subscriptions, not just promised. */
export const FOUNDING_SEATS = 100;
export const TRIAL_DAYS = 14;
export const REFUND_DAYS = 30;

export const FREE_LIMITS = {
  /** Full dossiers a visitor can open in 30 days. */
  dossiers: 3,
  setupRows: 1,
  positions: 5,
  theses: 1,
  priceAlerts: 3,
  calls: 3,
  screens: 1,
  notes: 10,
  cases: 1,
  /** Free readers see changes this many days late. */
  signalDelayDays: 7,
} as const;

export const PRO_LIMITS = { positions: 200, theses: 200, priceAlerts: 200, calls: 500, screens: 20, notes: 500, cases: 100, apiKeys: 5 } as const;

/** The lists a plan puts a ceiling on. Each is a field of the saved portfolio. */
export const LIMITED_LISTS = ['positions', 'theses', 'priceAlerts', 'calls', 'screens', 'notes', 'cases'] as const;
export type LimitedList = (typeof LIMITED_LISTS)[number];
export type ListLimits = Record<LimitedList, number>;

export const annualMonthly = (plan: PlanId) => (PRICES_USD[plan].year ?? 0) / 12;

export const annualSavingPct = () =>
  Math.round((1 - PRICES_USD.pro.year! / (PRICES_USD.pro.month! * 12)) * 100);

/** Stripe keeps retrying a failed card for a while; cutting access on day one punishes honest customers. */
export const isPaidStatus = (status: string | null | undefined) =>
  status === 'active' || status === 'trialing' || status === 'past_due';
