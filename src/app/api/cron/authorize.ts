import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

const digest = (value: string) => crypto.createHash('sha256').update(value).digest();

/** Fails closed: without a real secret in the environment, nobody can start a job. */
export function isAuthorizedCron(req: Request): boolean {
  // Read first: a handler that answers without looking at the request is rendered once, at build time.
  const sent = req.headers.get('authorization') ?? '';
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || secret.startsWith('replace-with')) return false;
  return crypto.timingSafeEqual(digest(sent), digest(`Bearer ${secret}`));
}

export const unauthorizedCron = () => NextResponse.json({ error: 'Unauthorized cron request' }, { status: 401 });
