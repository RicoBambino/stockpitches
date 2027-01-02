import { connection } from 'next/server';
import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import { MAX_DEVICES, pushKeys, sendPush, SubscriptionSchema } from '@/lib/push';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../respond';

const Endpoint = z.object({ endpoint: z.string().max(1000) });
const notYet = () => fail(503, 'Phone notifications are not switched on for this site yet.');

/** The public half of the key, which the browser needs before it can say yes. */
export async function GET() {
  await connection();
  return json({ publicKey: pushKeys()?.publicKey ?? null });
}

export async function POST(req: Request) {
  if (!pushKeys()) return notYet();
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId, isPro } = await getServerEntitlement();
    if (!userId) return signInFirst();
    if (!isPro) return fail(402, 'Phone notifications come with Pro.', { upgradeUrl: '/pricing' });
    const parsed = SubscriptionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'This browser sent an address we cannot use. Try another browser.');
    const device = { endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth };

    const { data: known, error: readError } = await db
      .from('push_subscriptions')
      .select('id, endpoint')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (readError) throw new Error(readError.message);
    const others = known.filter((k) => k.endpoint !== device.endpoint);
    if (others.length >= MAX_DEVICES) {
      await db
        .from('push_subscriptions')
        .delete()
        .in(
          'id',
          others.slice(0, others.length - MAX_DEVICES + 1).map((k) => k.id)
        );
    }
    // A shared computer belongs to whoever switched it on last.
    const { error } = await db
      .from('push_subscriptions')
      .upsert({ user_id: userId, ...device, created_at: new Date().toISOString() }, { onConflict: 'endpoint' });
    if (error) throw new Error(error.message);
    const outcome = await sendPush(device, {
      title: 'Notifications are on',
      body: 'You hear from us when something changes on your stocks.',
      url: '/portfolio/inbox',
      tag: 'welcome',
    });
    return json({ on: true, tested: outcome === 'sent' });
  } catch (err) {
    return unexpected('push', err);
  }
}

/** Whether this browser is signed up for the reader who is asking. */
export async function PUT(req: Request) {
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const parsed = Endpoint.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not tell which device this is.');
    const { data, error } = await db
      .from('push_subscriptions')
      .select('id')
      .eq('user_id', userId)
      .eq('endpoint', parsed.data.endpoint)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return json({ on: data !== null });
  } catch (err) {
    return unexpected('push', err);
  }
}

export async function DELETE(req: Request) {
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const parsed = Endpoint.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not tell which device to switch off.');
    const { error } = await db.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', parsed.data.endpoint);
    if (error) throw new Error(error.message);
    return json({ on: false });
  } catch (err) {
    return unexpected('push', err);
  }
}
