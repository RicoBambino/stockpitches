import { NextResponse } from 'next/server';
import { safeNext } from '@/app/login/safe-next';
import { saveProfile } from '@/lib/billing';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';

/** Where the link in the sign-in email lands. */
export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const next = safeNext(searchParams.get('next'));
  const code = searchParams.get('code');
  const supabase = await createSupabaseServerClient();
  const result = code && supabase ? await supabase.auth.exchangeCodeForSession(code) : null;
  if (!result?.data.user) {
    if (result?.error) console.error('[sign-in]', result.error.message);
    return NextResponse.redirect(`${origin}/login?error=1&next=${encodeURIComponent(next)}`);
  }

  try {
    const db = createSupabaseAdminClient();
    if (db) await saveProfile(db, result.data.user);
  } catch (err) {
    // The account pages create a missing profile later, so signing in goes on.
    console.error('[sign-in]', err instanceof Error ? err.message : err);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
