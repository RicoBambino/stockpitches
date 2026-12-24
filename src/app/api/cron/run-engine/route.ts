import { NextResponse } from 'next/server';
import { runAutonomousEngine } from '@/engine/run-pipeline';

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  // Allow local/dev triggers when CRON_SECRET is unset or placeholder
  if (!secret || secret.startsWith('replace-with')) return true;
  const authHeader = req.headers.get('authorization');
  return authHeader === `Bearer ${secret}`;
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
