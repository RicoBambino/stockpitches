import { NextResponse } from 'next/server';
import { pushKeys, runPush } from '@/lib/push';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { isAuthorizedCron, unauthorizedCron } from '../authorize';

export const maxDuration = 300;

/** Called after every update of the data, so a phone hears about it the same morning or evening. */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return unauthorizedCron();
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ ok: false, reason: 'Supabase is not configured' }, { status: 503 });
  if (!pushKeys())
    return NextResponse.json({ ok: false, reason: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not set' }, { status: 503 });
  try {
    const result = await runPush(db, new Date());
    return NextResponse.json({ ok: result.failed === 0, ...result });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    console.error('[cron push]', reason);
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
