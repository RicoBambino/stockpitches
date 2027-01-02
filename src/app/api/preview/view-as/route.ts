import { NextResponse } from 'next/server';
import { previewAccessAllowed, VIEW_AS_COOKIE } from '@/lib/auth';

/** Switches the subscriber view on or off. Returns 404 on production. */
export async function POST(req: Request) {
  if (!previewAccessAllowed()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { pro } = (await req.json().catch(() => ({}))) as { pro?: unknown };
  const res = NextResponse.json({ ok: true });
  res.cookies.set(VIEW_AS_COOKIE, pro === true ? 'pro' : 'free', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
