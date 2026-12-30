import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import { saveProfile } from '@/lib/billing';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { stopWeekly } from '../../newsletter/stop-weekly';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../../respond';

const AlertsSchema = z.object({ instantAlerts: z.boolean(), weeklyDigest: z.boolean() }).partial();

export async function PUT(req: Request) {
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId, email, isPro } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const parsed = AlertsSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'We could not read that choice, so nothing changed.');
    const { instantAlerts, weeklyDigest } = parsed.data;
    if (instantAlerts && !isPro) {
      return fail(402, 'Alerts about your own stocks come with Pro.', { upgradeUrl: '/pricing' });
    }
    // Emails go to the address on the profile, so there has to be one.
    await saveProfile(db, { id: userId, email });
    const { data, error } = await db
      .from('alert_preferences')
      .upsert({
        user_id: userId,
        ...(instantAlerts === undefined ? {} : { instant_alerts: instantAlerts }),
        ...(weeklyDigest === undefined ? {} : { weekly_digest: weeklyDigest }),
      })
      .select('instant_alerts, weekly_digest')
      .single<{ instant_alerts: boolean; weekly_digest: boolean }>();
    if (error) throw new Error(error.message);
    if (weeklyDigest === false && email) await stopWeekly(db, email.toLowerCase());
    return json({ instantAlerts: data.instant_alerts, weeklyDigest: data.weekly_digest });
  } catch (err) {
    return unexpected('alert settings', err);
  }
}
