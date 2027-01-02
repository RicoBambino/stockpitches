import { connection } from 'next/server';
import { getServerEntitlement } from '@/lib/auth';
import type { AdminDb } from '@/lib/billing';
import {
  BrokerError,
  brokerKeys,
  forgetUser,
  loginPage,
  readHoldings,
  registerUser,
  seal,
  unseal,
  type ServiceUser,
} from '@/lib/broker';
import { SITE_URL } from '@/lib/format';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../respond';

export const maxDuration = 60;

type Keys = NonNullable<ReturnType<typeof brokerKeys>>;
interface LinkRow {
  service_user_id: string;
  service_secret: string;
  last_synced_at: string | null;
}

async function open(): Promise<{ keys: Keys; db: AdminDb; userId: string; isPro: boolean } | { stop: Response }> {
  const keys = brokerKeys();
  if (!keys) return { stop: fail(503, 'Broker connections are not switched on for this site yet.') };
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return { stop: accountsOffline() };
  const { userId, isPro } = await getServerEntitlement();
  return userId ? { keys, db, userId, isPro } : { stop: signInFirst() };
}

const proOnly = () => fail(402, 'Connecting a broker comes with Pro.', { upgradeUrl: '/pricing' });

async function linkOf(db: AdminDb, userId: string): Promise<LinkRow | null> {
  const { data, error } = await db
    .from('broker_links')
    .select('service_user_id, service_secret, last_synced_at')
    .eq('user_id', userId)
    .maybeSingle<LinkRow>();
  if (error) throw new Error(error.message);
  return data;
}

/** Trouble at the broker service is theirs to fix, and worth a different sentence than trouble with us. */
function trouble(err: unknown) {
  if (err instanceof BrokerError || (err instanceof Error && err.name === 'TimeoutError')) {
    console.error('[broker]', err.message);
    return fail(502, 'The broker service did not answer as it should. Please try again in a few minutes.');
  }
  return unexpected('broker', err);
}

export async function GET() {
  await connection();
  try {
    const session = await open();
    if ('stop' in session) return session.stop;
    const link = await linkOf(session.db, session.userId);
    return json({ linked: link !== null, isPro: session.isPro, lastRead: link?.last_synced_at ?? null });
  } catch (err) {
    return trouble(err);
  }
}

/** Sends the reader to the page where they sign in to their broker. */
export async function POST() {
  try {
    const session = await open();
    if ('stop' in session) return session.stop;
    const { keys, db, userId, isPro } = session;
    if (!isPro) return proOnly();
    const link = await linkOf(db, userId);
    let user: ServiceUser;
    if (link) user = { id: link.service_user_id, secret: unseal(link.service_secret, userId, keys.lock) };
    else {
      user = await registerUser(keys);
      const { error } = await db
        .from('broker_links')
        .insert({ user_id: userId, service_user_id: user.id, service_secret: seal(user.secret, userId, keys.lock) });
      if (error) {
        // Pressed twice, or the database is down. Either way the name we just made up is of no use.
        await forgetUser(keys, user.id).catch(() => {});
        if (error.code === '23505') return fail(409, 'We are already on it. Please try again in a moment.');
        throw new Error(error.message);
      }
    }
    return json({ url: await loginPage(keys, user, `${SITE_URL}/portfolio?broker=back`) });
  } catch (err) {
    return trouble(err);
  }
}

/** Reads what the reader holds. It is shown to them first, and nothing is saved until they say so. */
export async function PUT() {
  try {
    const session = await open();
    if ('stop' in session) return session.stop;
    const { keys, db, userId, isPro } = session;
    if (!isPro) return proOnly();
    const link = await linkOf(db, userId);
    if (!link) return fail(404, 'Connect your broker first.');
    const reading = await readHoldings(keys, {
      id: link.service_user_id,
      secret: unseal(link.service_secret, userId, keys.lock),
    });
    if (reading.accounts > 0 && !reading.waiting) {
      const { error } = await db.from('broker_links').update({ last_synced_at: new Date().toISOString() }).eq('user_id', userId);
      if (error) throw new Error(error.message);
    }
    return json(reading);
  } catch (err) {
    return trouble(err);
  }
}

/** Open to everyone, so that a reader who left Pro can still cut the connection. */
export async function DELETE() {
  try {
    const session = await open();
    if ('stop' in session) return session.stop;
    const { keys, db, userId } = session;
    const link = await linkOf(db, userId);
    if (link) {
      await forgetUser(keys, link.service_user_id);
      const { error } = await db.from('broker_links').delete().eq('user_id', userId);
      if (error) throw new Error(error.message);
    }
    return json({ linked: false });
  } catch (err) {
    return trouble(err);
  }
}
