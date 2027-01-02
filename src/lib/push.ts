import { sendNotification } from 'web-push';
import { z } from 'zod';
import { clip } from '@/lib/email/layout';
import type { AdminDb } from '@/lib/billing';
import { dueAlerts, forgetOldDeliveries, recordDelivered } from '@/lib/due-alerts';
import { SITE_URL } from '@/lib/format';
import { alertPath, type AlertItem } from '@/lib/inbox';
import { loadReaders, must, PAGE } from '@/lib/readers';

/** Null until both halves of the key are set, which keeps every trace of notifications off the site. */
export function pushKeys(): { publicKey: string; privateKey: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/**
 * The address comes from the visitor's browser and our server posts to it, so only the services that
 * browsers really use are accepted. Anything else could point our server at a private machine.
 */
const SERVICES = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function isPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    const plain = url.protocol === 'https:' && !url.port && !url.username && !url.password;
    return plain && SERVICES.some((s) => s.test(url.hostname));
  } catch {
    return false;
  }
}

const KEY = /^[\w-]+={0,2}$/;
export const SubscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushService),
  keys: z.object({ p256dh: z.string().max(200).regex(KEY), auth: z.string().max(100).regex(KEY) }),
});

/** Old phones that never said goodbye should not pile up. */
export const MAX_DEVICES = 10;

export interface PushMessage {
  title: string;
  body: string;
  /** A path on our own site. The phone refuses to open anything else. */
  url: string;
  tag: string;
}

/** One notification a run, however much changed: a phone that buzzes ten times gets switched off. */
export function pushMessage(alerts: AlertItem[]): PushMessage {
  const [first] = alerts;
  if (alerts.length === 1) {
    return { title: clip(first.title, 90), body: clip(first.detail, 160), url: alertPath(first), tag: first.key.slice(0, 100) };
  }
  const tickers = [...new Set(alerts.map((a) => a.ticker))];
  const more = tickers.length - 3;
  return {
    title: `${alerts.length} updates: ${tickers.slice(0, 3).join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
    body: clip(alerts.map((a) => a.title).join('. '), 160),
    url: '/portfolio/inbox',
    tag: 'updates',
  };
}

export interface Device {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export type SendPush = (
  device: Pick<Device, 'endpoint' | 'p256dh' | 'auth'>,
  message: PushMessage
) => Promise<'sent' | 'gone' | 'failed'>;

export const sendPush: SendPush = async (device, message) => {
  const keys = pushKeys();
  if (!keys) return 'failed';
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      { vapidDetails: { subject: SITE_URL, ...keys }, TTL: 86_400, timeout: 10_000 }
    );
    return 'sent';
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    // The browser took back its permission or was removed.
    if (status === 404 || status === 410) return 'gone';
    console.error('[push]', status ?? (err instanceof Error ? err.message : err));
    return 'failed';
  }
};

const AT_ONCE = 10;

/** Sends what is new to every subscriber's phones. Runs after each update of the data. */
export async function runPush(db: AdminDb, now: Date, send: SendPush = sendPush) {
  const total = { checked: 0, notified: 0, failed: 0, removed: 0 };
  // Starts somewhere else each time, so that a run cut short does not always miss the same readers.
  const start: string = crypto.randomUUID();
  let after = start;
  let isAround = false;
  for (;;) {
    const owners = must(
      await db
        .from('push_subscriptions')
        .select('user_id')
        .gt('user_id', after)
        .order('user_id')
        .limit(PAGE * MAX_DEVICES)
        .returns<{ user_id: string }[]>()
    );
    const ids = [...new Set(owners.map((o) => o.user_id))].filter((id) => !isAround || id <= start).slice(0, PAGE);
    if (!ids.length) {
      if (isAround) break;
      isAround = true;
      after = '00000000-0000-0000-0000-000000000000';
      continue;
    }
    after = ids[ids.length - 1];
    const devices = must(
      await db
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth, created_at')
        .in('user_id', ids)
        .returns<Device[]>()
    );
    const readers = (await loadReaders(db, 'id', ids)).filter((r) => r.isPro);
    total.checked += readers.length;
    for (let i = 0; i < readers.length; i += AT_ONCE) {
      await Promise.all(
        readers.slice(i, i + AT_ONCE).map(async (reader) => {
          const mine = devices.filter((d) => d.user_id === reader.userId);
          const since = mine.map((d) => d.created_at).sort()[0] ?? null;
          const alerts = await dueAlerts(db, 'push_deliveries', reader, since, now);
          if (!alerts.length) return;
          const outcomes = await Promise.all(mine.map(async (d) => ({ id: d.id, outcome: await send(d, pushMessage(alerts)) })));
          const gone = outcomes.filter((o) => o.outcome === 'gone').map((o) => o.id);
          if (gone.length) await db.from('push_subscriptions').delete().in('id', gone);
          total.removed += gone.length;
          if (outcomes.some((o) => o.outcome === 'sent')) {
            await recordDelivered(db, 'push_deliveries', [{ userId: reader.userId, keys: alerts.map((a) => a.key) }]);
            total.notified += 1;
          } else if (outcomes.some((o) => o.outcome === 'failed')) {
            total.failed += 1;
          }
        })
      );
    }
  }
  await forgetOldDeliveries(db, 'push_deliveries', now);
  return total;
}
