import type { AdminDb } from '@/lib/billing';
import { isPaidStatus } from '@/lib/plans';
import { EMPTY_PORTFOLIO, PortfolioSchema, type Portfolio } from '@/lib/portfolio';

/** Small enough for ids in an address line, and for one email batch. */
export const PAGE = 100;

export interface Reader {
  userId: string;
  email: string;
  isPro: boolean;
  portfolio: Portfolio;
}

interface ProfileRow {
  id: string;
  email: string;
  subscription_tier: string;
  subscription_status: string;
  role: string;
}

export const must = <T>({ data, error }: { data: T | null; error: { message: string } | null }): T => {
  if (error || data === null) throw new Error(error?.message ?? 'No data');
  return data;
};

/** Accounts matching these ids or email addresses, with their plan and saved portfolio. */
export async function loadReaders(db: AdminDb, by: 'id' | 'email', values: string[]): Promise<Reader[]> {
  if (!values.length) return [];
  const profiles = must(
    await db
      .from('profiles')
      .select('id, email, subscription_tier, subscription_status, role')
      .in(by, values)
      .returns<ProfileRow[]>()
  );
  if (!profiles.length) return [];
  const saved = must(
    await db
      .from('user_portfolios')
      .select('user_id, doc')
      .in(
        'user_id',
        profiles.map((p) => p.id)
      )
      .returns<{ user_id: string; doc: unknown }[]>()
  );
  const docs = new Map(saved.map((s) => [s.user_id, s.doc]));
  return profiles.map((p) => ({
    userId: p.id,
    email: p.email,
    isPro: p.role === 'admin' || (p.subscription_tier === 'pro' && isPaidStatus(p.subscription_status)),
    portfolio: PortfolioSchema.safeParse(docs.get(p.id)).data ?? EMPTY_PORTFOLIO,
  }));
}

interface Preference {
  user_id: string;
  unsubscribe_token: string;
  instant_alerts_since: string | null;
  last_digest_on: string | null;
}

/** Everyone who switched this email on, a page at a time. */
export async function* optedIn(
  db: AdminDb,
  setting: 'instant_alerts' | 'weekly_digest'
): AsyncGenerator<(Reader & { preference: Preference })[]> {
  let after = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const rows = must(
      await db
        .from('alert_preferences')
        .select('user_id, unsubscribe_token, instant_alerts_since, last_digest_on')
        .eq(setting, true)
        .gt('user_id', after)
        .order('user_id')
        .limit(PAGE)
        .returns<Preference[]>()
    );
    if (!rows.length) return;
    const readers = new Map((await loadReaders(db, 'id', rows.map((r) => r.user_id))).map((r) => [r.userId, r]));
    yield rows.flatMap((preference) => {
      const reader = readers.get(preference.user_id);
      return reader?.email ? [{ ...reader, preference }] : [];
    });
    if (rows.length < PAGE) return;
    after = rows[rows.length - 1].user_id;
  }
}
