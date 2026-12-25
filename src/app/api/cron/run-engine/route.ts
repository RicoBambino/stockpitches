import { NextResponse } from 'next/server';
import { runAutonomousEngine } from '@/engine/run-pipeline';

/**
 * FAIL-CLOSED cron protection:
 * Rejects all requests unless CRON_SECRET is set and matches `Authorization: Bearer <CRON_SECRET>`.
 */
function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || secret.startsWith('replace-with')) {
    return false;
  }
  return req.headers.get('authorization') === `Bearer ${secret}`;
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized cron request' }, { status: 401 });
  }
  const run = await runAutonomousEngine('cron');
  return NextResponse.json({ ok: run.status === 'completed', run });
}

export async function POST(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized cron request' }, { status: 401 });
  }
  const run = await runAutonomousEngine('manual');
  return NextResponse.json({ ok: run.status === 'completed', run });
}
